import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { ApiError } from '../src/lib/errors';
import type {
  AdminMetrics,
  AdminStore,
  AdminUserRecord,
  AuditLogRecord
} from '../src/services/admin';
import type { Paginated } from '../src/services/gigs';
import type {
  AdminUserListQuery,
  AdminUserUpdateInput,
  AuditLogListQuery
} from '../src/validation/admin';
import type { FakeAuthApi } from './fakes';
import { makeAppDeps, profileFixture } from './fakes';
import type { UserRole } from '../src/middleware/auth';

function adminUserFixture(
  id: string,
  role: UserRole,
  overrides: Partial<AdminUserRecord> = {}
): AdminUserRecord {
  const now = new Date().toISOString();
  return {
    id,
    role,
    status: 'active',
    full_name: role === 'freelancer' ? 'Bob Freelancer' : 'Alice Client',
    avatar_url: null,
    is_verified: false,
    created_at: now,
    updated_at: now,
    ...overrides
  };
}

class FakeAdminStore implements AdminStore {
  readonly users = new Map<string, AdminUserRecord>();
  readonly auditLogs = new Map<string, AuditLogRecord>();
  readonly calls: Array<{ method: string; args: unknown }> = [];

  private record(method: string, args: unknown): void {
    this.calls.push({ method, args });
  }

  private paginate<T>(items: T[], query: { page: number; page_size: number }): Paginated<T> {
    const from = (query.page - 1) * query.page_size;
    return {
      items: items.slice(from, from + query.page_size),
      total: items.length,
      page: query.page,
      page_size: query.page_size
    };
  }

  async listUsers(query: AdminUserListQuery): Promise<Paginated<AdminUserRecord>> {
    this.record('listUsers', query);
    const items = [...this.users.values()]
      .filter((user) => !query.role || user.role === query.role)
      .filter((user) => !query.status || user.status === query.status)
      .filter((user) => !query.q || (user.full_name ?? '').toLowerCase().includes(query.q.toLowerCase()))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return this.paginate(items, query);
  }

  async updateUser(
    adminId: string,
    userId: string,
    input: AdminUserUpdateInput
  ): Promise<AdminUserRecord> {
    this.record('updateUser', { adminId, userId, input });
    const admin = this.users.get(adminId);
    if (!admin || admin.role !== 'admin' || admin.status !== 'active') {
      throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this resource');
    }
    const target = this.users.get(userId);
    if (!target) {
      throw new ApiError(404, 'NOT_FOUND', 'User not found');
    }
    const removesAdmin =
      (input.role !== undefined && input.role !== 'admin') ||
      (input.status !== undefined && input.status !== 'active');
    if (userId === adminId && removesAdmin) {
      throw new ApiError(403, 'FORBIDDEN', 'Admins cannot demote or deactivate themselves');
    }
    if (target.role === 'admin' && removesAdmin) {
      const anotherActiveAdmin = [...this.users.values()].some(
        (user) => user.id !== userId && user.role === 'admin' && user.status === 'active'
      );
      if (!anotherActiveAdmin) {
        throw new ApiError(409, 'LAST_ADMIN', 'Cannot remove the last active admin');
      }
    }
    const before = { role: target.role, status: target.status, is_verified: target.is_verified };
    const updated: AdminUserRecord = {
      ...target,
      role: input.role ?? target.role,
      status: input.status ?? target.status,
      is_verified: input.is_verified ?? target.is_verified,
      updated_at: new Date().toISOString()
    };
    this.users.set(userId, updated);
    const audit: AuditLogRecord = {
      id: crypto.randomUUID(),
      actor_id: adminId,
      action: 'admin.user_updated',
      entity_type: 'profiles',
      entity_id: userId,
      details: { before, after: { role: updated.role, status: updated.status, is_verified: updated.is_verified } },
      created_at: new Date().toISOString()
    };
    this.auditLogs.set(audit.id, audit);
    return updated;
  }

  async getMetrics(adminId: string): Promise<AdminMetrics> {
    this.record('getMetrics', adminId);
    const admin = this.users.get(adminId);
    if (!admin || admin.role !== 'admin' || admin.status !== 'active') {
      throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this resource');
    }
    const users = [...this.users.values()];
    return {
      users: {
        total: users.length,
        clients: users.filter((user) => user.role === 'client').length,
        freelancers: users.filter((user) => user.role === 'freelancer').length,
        admins: users.filter((user) => user.role === 'admin').length,
        suspended: users.filter((user) => user.status === 'suspended').length,
        deactivated: users.filter((user) => user.status === 'deactivated').length
      },
      gigs: { total: 2, active: 1 },
      projects: { total: 1, open: 1, in_progress: 0 },
      orders: { total: 2, completed: 1, disputed: 0, completed_value_cents: 50000 },
      reviews: { total: 2, avg_rating: 4.5 },
      trust: { open_reports: 1, open_disputes: 0 }
    };
  }

  async listAuditLogs(query: AuditLogListQuery): Promise<Paginated<AuditLogRecord>> {
    this.record('listAuditLogs', query);
    const items = [...this.auditLogs.values()]
      .filter((log) => !query.action || log.action === query.action)
      .filter((log) => !query.entity_type || log.entity_type === query.entity_type)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return this.paginate(items, query);
  }
}

describe('admin endpoints', () => {
  let authApi: FakeAuthApi;
  let adminStore: FakeAdminStore;
  let app: ReturnType<typeof createApp>;
  let deps: ReturnType<typeof makeAppDeps>;
  let aliceToken: string;
  let aliceId: string;
  let bobToken: string;
  let bobId: string;
  let adminToken: string;
  let adminId: string;

  beforeEach(async () => {
    deps = makeAppDeps();
    authApi = deps.authApi;
    adminStore = new FakeAdminStore();
    app = createApp({
      authApi,
      adminStore,
      profileStore: deps.profileStore,
      verifyToken: (token: string) => authApi.verifyResetToken(token)
    });

    const alice = await authApi.register({ email: 'alice@test.local', password: 'password123', fullName: 'Alice', role: 'client' });
    aliceId = alice.user.id;
    deps.profileStore.profiles.set(aliceId, profileFixture(aliceId, 'client'));
    aliceToken = authApi.tokenFor(aliceId);

    const bob = await authApi.register({ email: 'bob@test.local', password: 'password123', fullName: 'Bob', role: 'freelancer' });
    bobId = bob.user.id;
    deps.profileStore.profiles.set(bobId, profileFixture(bobId, 'freelancer'));
    bobToken = authApi.tokenFor(bobId);

    const carol = await authApi.register({ email: 'carol@test.local', password: 'password123', fullName: 'Carol', role: 'freelancer' });
    const carolId = carol.user.id;
    deps.profileStore.profiles.set(carolId, profileFixture(carolId, 'freelancer'));

    const admin = await authApi.register({ email: 'dave@test.local', password: 'password123', fullName: 'Dave', role: 'client' });
    adminId = admin.user.id;
    deps.profileStore.profiles.set(adminId, profileFixture(adminId, 'admin'));
    adminToken = authApi.tokenFor(adminId);

    adminStore.users.set(aliceId, adminUserFixture(aliceId, 'client', { full_name: 'Alice Client' }));
    adminStore.users.set(bobId, adminUserFixture(bobId, 'freelancer', { full_name: 'Bob Freelancer' }));
    adminStore.users.set(carolId, adminUserFixture(carolId, 'freelancer', { full_name: 'Carol Freelancer' }));
    adminStore.users.set(adminId, adminUserFixture(adminId, 'admin', { full_name: 'Dave Admin' }));
  });

  describe('GET /admin/users', () => {
    it('lists users for admins', async () => {
      const res = await request(app)
        .get('/api/v1/admin/users')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(4);
      expect(res.body.total).toBe(4);
    });

    it('filters users by role and name', async () => {
      const byRole = await request(app)
        .get('/api/v1/admin/users?role=freelancer')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byRole.status).toBe(200);
      expect(byRole.body.items).toHaveLength(2);
      const byName = await request(app)
        .get('/api/v1/admin/users?q=Alice')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byName.body.items).toHaveLength(1);
      expect(byName.body.items[0].id).toBe(aliceId);
    });

    it('forbids non-admins and requires authentication', async () => {
      const forbidden = await request(app)
        .get('/api/v1/admin/users')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(forbidden.status).toBe(403);
      const unauthenticated = await request(app).get('/api/v1/admin/users');
      expect(unauthenticated.status).toBe(401);
    });
  });

  describe('PATCH /admin/users/:id', () => {
    it('updates a user and writes an audit log', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/users/${bobId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'client', is_verified: true });
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ id: bobId, role: 'client', is_verified: true });
      const logs = await request(app)
        .get('/api/v1/admin/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(logs.body.items).toHaveLength(1);
      expect(logs.body.items[0]).toMatchObject({
        action: 'admin.user_updated',
        actor_id: adminId,
        entity_id: bobId
      });
    });

    it('forbids non-admin updates', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/users/${bobId}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ role: 'client' });
      expect(res.status).toBe(403);
    });

    it('rejects unknown users with 404', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/users/${crypto.randomUUID()}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'client' });
      expect(res.status).toBe(404);
    });

    it('prevents admins from demoting themselves', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/users/${adminId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'client' });
      expect(res.status).toBe(403);
    });

    it('validates the payload with 400', async () => {
      const empty = await request(app)
        .patch(`/api/v1/admin/users/${bobId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      expect(empty.status).toBe(400);
      const invalid = await request(app)
        .patch(`/api/v1/admin/users/${bobId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'owner' });
      expect(invalid.status).toBe(400);
    });
  });

  describe('GET /admin/metrics', () => {
    it('returns platform metrics for admins', async () => {
      const res = await request(app)
        .get('/api/v1/admin/metrics')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.users.total).toBe(4);
      expect(res.body.orders.completed_value_cents).toBe(50000);
    });

    it('forbids non-admins', async () => {
      const res = await request(app)
        .get('/api/v1/admin/metrics')
        .set('Authorization', `Bearer ${bobToken}`);
      expect(res.status).toBe(403);
    });
  });

  describe('GET /admin/audit-logs', () => {
    it('lists and filters audit logs for admins', async () => {
      await request(app)
        .patch(`/api/v1/admin/users/${bobId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'client' });
      const res = await request(app)
        .get('/api/v1/admin/audit-logs?action=admin.user_updated&entity_type=profiles')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      const forbidden = await request(app)
        .get('/api/v1/admin/audit-logs')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(forbidden.status).toBe(403);
    });
  });
});
