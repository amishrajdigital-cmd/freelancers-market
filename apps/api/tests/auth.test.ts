import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { ALICE_ID, makeAppDeps, profileFixture } from './fakes';
import type { FakeAuthApi, FakeProfileStore } from './fakes';

describe('auth middleware chain (GET /me)', () => {
  let authApi: FakeAuthApi;
  let profileStore: FakeProfileStore;
  let deps: ReturnType<typeof makeAppDeps>;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    deps = makeAppDeps();
    authApi = deps.authApi;
    profileStore = deps.profileStore;
    profileStore.profiles.set(ALICE_ID, profileFixture(ALICE_ID, 'client'));
    app = createApp({
      authApi,
      profileStore,
      verifyToken: (token) => authApi.verifyResetToken(token)
    });
  });

  it('returns 401 when the Authorization header is missing', async () => {
    const res = await request(app).get('/api/v1/me');
    expect(res.status).toBe(401);
    expect(res.status).toBe(401);
  });

  it('returns 401 when the token scheme is not Bearer', async () => {
    const res = await request(app).get('/api/v1/me').set('Authorization', 'Basic abc');
    expect(res.status).toBe(401);
  });

  it('returns 401 when token verification fails', async () => {
    const res = await request(app)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer not-a-real-session');
    expect(res.status).toBe(401);
    expect(res.status).toBe(401);
  });

  it('returns the authenticated user, role and status', async () => {
    const reg = await authApi.register({
      email: 'alice@test.local',
      password: 'password123',
      fullName: 'Alice Client',
      role: 'client'
    });
    profileStore.profiles.set(reg.user.id, profileFixture(reg.user.id, 'client'));
    const token = authApi.tokenFor(reg.user.id);
    const res = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ role: 'client', status: 'active' });
    expect(res.body.user.id).toBe(reg.user.id);
  });

  it('returns 404 when the profile does not exist', async () => {
    const reg = await authApi.register({
      email: 'ghost@test.local',
      password: 'password123',
      fullName: 'Ghost',
      role: 'client'
    });
    const res = await request(app)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${authApi.tokenFor(reg.user.id)}`);
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: 'PROFILE_NOT_FOUND' });
  });

  it('blocks suspended accounts with 403', async () => {
    const reg = await authApi.register({
      email: 'bob@test.local',
      password: 'password123',
      fullName: 'Bob',
      role: 'freelancer'
    });
    profileStore.profiles.set(
      reg.user.id,
      profileFixture(reg.user.id, 'freelancer', { status: 'suspended' })
    );
    const res = await request(app)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${authApi.tokenFor(reg.user.id)}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('blocks deactivated accounts with ACCOUNT_DEACTIVATED', async () => {
    const reg = await authApi.register({
      email: 'bob@test.local',
      password: 'password123',
      fullName: 'Bob',
      role: 'freelancer'
    });
    profileStore.profiles.set(
      reg.user.id,
      profileFixture(reg.user.id, 'freelancer', { status: 'deactivated' })
    );
    const res = await request(app)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${authApi.tokenFor(reg.user.id)}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_DEACTIVATED');
  });

  it('enforces role restrictions via requireRole', async () => {
    const { requireRole } = await import('../src/middleware/auth');
    const guard = requireRole('admin');
    const req = {
      user: { id: ALICE_ID },
      profile: { role: 'freelancer', status: 'active' }
    } as never;
    let captured: unknown;
    guard(req, {} as never, (err?: unknown) => {
      captured = err;
    });
    expect((captured as { statusCode?: number }).statusCode).toBe(403);
    expect((captured as { code?: string }).code).toBe('FORBIDDEN');
  });
});
