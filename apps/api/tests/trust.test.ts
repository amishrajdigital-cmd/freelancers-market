import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { ApiError } from '../src/lib/errors';
import type {
  DisputeDetail,
  DisputeEvidenceRecord,
  DisputeRecord,
  DisputeResolutionResult,
  ReportRecord,
  ReviewRecord,
  TrustStore
} from '../src/services/trust';
import type { Paginated } from '../src/services/gigs';
import type {
  AddDisputeEvidenceInput,
  CreateReportInput,
  CreateReviewInput,
  DisputeListQuery,
  OpenDisputeInput,
  RemoveReviewInput,
  ReportListQuery,
  ResolveDisputeInput,
  ModerateReportInput
} from '../src/validation/trust';
import type { FakeAuthApi } from './fakes';
import { makeAppDeps, profileFixture } from './fakes';

interface FakeOrder {
  id: string;
  client_id: string;
  freelancer_id: string;
  status: string;
}

class FakeTrustStore implements TrustStore {
  readonly orders = new Map<string, FakeOrder>();
  readonly reviews = new Map<string, ReviewRecord>();
  readonly disputes = new Map<string, DisputeRecord & { order_status_before: string }>();
  readonly evidence = new Map<string, DisputeEvidenceRecord>();
  readonly reports = new Map<string, ReportRecord>();
  readonly calls: Array<{ method: string; args: unknown }> = [];

  private record(method: string, args: unknown): void {
    this.calls.push({ method, args });
  }

  private isParticipant(order: FakeOrder, userId: string): boolean {
    return order.client_id === userId || order.freelancer_id === userId;
  }

  async createReview(
    authorId: string,
    orderId: string,
    input: CreateReviewInput
  ): Promise<ReviewRecord> {
    this.record('createReview', { authorId, orderId, input });
    const order = this.orders.get(orderId);
    if (!order || !this.isParticipant(order, authorId)) {
      throw new ApiError(404, 'NOT_FOUND', 'Order not found');
    }
    if (order.status !== 'completed') {
      throw new ApiError(422, 'INVALID_TRANSITION', 'Reviews require a completed order');
    }
    for (const review of this.reviews.values()) {
      if (review.order_id === orderId && review.author_id === authorId) {
        throw new ApiError(409, 'ALREADY_EXISTS', 'This order was already reviewed by you');
      }
    }
    const review: ReviewRecord = {
      id: crypto.randomUUID(),
      order_id: orderId,
      author_id: authorId,
      rating: input.rating,
      comment: input.comment ?? null,
      created_at: new Date().toISOString()
    };
    this.reviews.set(review.id, review);
    return review;
  }

  async listReviewsForOrder(userId: string, orderId: string): Promise<ReviewRecord[] | null> {
    this.record('listReviewsForOrder', { userId, orderId });
    const order = this.orders.get(orderId);
    if (!order || !this.isParticipant(order, userId)) {
      return null;
    }
    return [...this.reviews.values()].filter((review) => review.order_id === orderId);
  }

  async openDispute(
    actorId: string,
    orderId: string,
    input: OpenDisputeInput
  ): Promise<DisputeRecord> {
    this.record('openDispute', { actorId, orderId, input });
    const order = this.orders.get(orderId);
    if (!order || !this.isParticipant(order, actorId)) {
      throw new ApiError(404, 'NOT_FOUND', 'Order not found');
    }
    if (order.status !== 'in_progress' && order.status !== 'delivered') {
      throw new ApiError(422, 'INVALID_TRANSITION', 'Disputes require an active order');
    }
    for (const dispute of this.disputes.values()) {
      if (dispute.order_id === orderId && (dispute.status === 'open' || dispute.status === 'under_review')) {
        throw new ApiError(409, 'ALREADY_EXISTS', 'An active dispute already exists');
      }
    }
    const dispute: DisputeRecord & { order_status_before: string } = {
      id: crypto.randomUUID(),
      order_id: orderId,
      opened_by: actorId,
      reason: input.reason,
      status: 'open',
      resolution: null,
      resolved_at: null,
      created_at: new Date().toISOString(),
      order_status_before: order.status
    };
    this.disputes.set(dispute.id, dispute);
    order.status = 'disputed';
    return dispute;
  }

  async listDisputesForOrder(userId: string, orderId: string): Promise<DisputeDetail[] | null> {
    this.record('listDisputesForOrder', { userId, orderId });
    const order = this.orders.get(orderId);
    if (!order || !this.isParticipant(order, userId)) {
      return null;
    }
    return [...this.disputes.values()]
      .filter((dispute) => dispute.order_id === orderId)
      .map((dispute) => ({
        id: dispute.id,
        order_id: dispute.order_id,
        opened_by: dispute.opened_by,
        reason: dispute.reason,
        status: dispute.status,
        resolution: dispute.resolution,
        resolved_at: dispute.resolved_at,
        created_at: dispute.created_at,
        evidence: [...this.evidence.values()].filter((item) => item.dispute_id === dispute.id)
      }));
  }

  async addDisputeEvidence(
    userId: string,
    disputeId: string,
    input: AddDisputeEvidenceInput
  ): Promise<DisputeEvidenceRecord> {
    this.record('addDisputeEvidence', { userId, disputeId, input });
    const dispute = this.disputes.get(disputeId);
    const order = dispute ? this.orders.get(dispute.order_id) : undefined;
    if (!dispute || !order || !this.isParticipant(order, userId)) {
      throw new ApiError(404, 'NOT_FOUND', 'Dispute not found');
    }
    const evidence: DisputeEvidenceRecord = {
      id: crypto.randomUUID(),
      dispute_id: disputeId,
      uploaded_by: userId,
      file_path: input.file_path,
      note: input.note ?? null,
      created_at: new Date().toISOString()
    };
    this.evidence.set(evidence.id, evidence);
    return evidence;
  }

  async createReport(reporterId: string, input: CreateReportInput): Promise<ReportRecord> {
    this.record('createReport', { reporterId, input });
    if (input.entity_id === '99999999-9999-9999-9999-999999999999') {
      throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found');
    }
    const report: ReportRecord = {
      id: crypto.randomUUID(),
      reporter_id: reporterId,
      entity_type: input.entity_type,
      entity_id: input.entity_id,
      reason: input.reason,
      details: input.details ?? null,
      status: 'open',
      resolved_by: null,
      created_at: new Date().toISOString()
    };
    this.reports.set(report.id, report);
    return report;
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

  async listOwnReports(userId: string, query: ReportListQuery): Promise<Paginated<ReportRecord>> {
    this.record('listOwnReports', { userId, query });
    const items = [...this.reports.values()]
      .filter((report) => report.reporter_id === userId && (!query.status || report.status === query.status))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return this.paginate(items, query);
  }

  async listAdminReports(query: ReportListQuery): Promise<Paginated<ReportRecord>> {
    this.record('listAdminReports', query);
    const items = [...this.reports.values()]
      .filter((report) => !query.status || report.status === query.status)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return this.paginate(items, query);
  }

  async moderateReport(
    adminId: string,
    reportId: string,
    input: ModerateReportInput
  ): Promise<ReportRecord> {
    this.record('moderateReport', { adminId, reportId, input });
    const report = this.reports.get(reportId);
    if (!report) {
      throw new ApiError(404, 'NOT_FOUND', 'Report not found');
    }
    report.status = input.status;
    report.resolved_by = input.status === 'reviewing' ? null : adminId;
    return { ...report };
  }

  async listAdminDisputes(query: DisputeListQuery): Promise<Paginated<DisputeRecord>> {
    this.record('listAdminDisputes', query);
    const items = [...this.disputes.values()]
      .filter((dispute) => !query.status || dispute.status === query.status)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map(({ order_status_before: _before, ...dispute }) => dispute);
    return this.paginate(items, query);
  }

  async resolveDispute(
    adminId: string,
    disputeId: string,
    input: ResolveDisputeInput
  ): Promise<DisputeResolutionResult> {
    this.record('resolveDispute', { adminId, disputeId, input });
    const dispute = this.disputes.get(disputeId);
    if (!dispute) {
      throw new ApiError(404, 'NOT_FOUND', 'Dispute not found');
    }
    dispute.status = input.outcome;
    dispute.resolution = input.resolution ?? null;
    dispute.resolved_at = new Date().toISOString();
    const order = this.orders.get(dispute.order_id);
    const orderStatus = input.outcome === 'resolved' ? 'completed' : dispute.order_status_before;
    if (order) {
      order.status = orderStatus;
    }
    return { ...dispute, order_status: orderStatus };
  }

  async removeReview(
    adminId: string,
    reviewId: string,
    input: RemoveReviewInput
  ): Promise<{ id: string; order_id: string }> {
    this.record('removeReview', { adminId, reviewId, input });
    const review = this.reviews.get(reviewId);
    if (!review) {
      throw new ApiError(404, 'NOT_FOUND', 'Review not found');
    }
    this.reviews.delete(reviewId);
    return { id: review.id, order_id: review.order_id };
  }
}

describe('trust & safety endpoints', () => {
  let authApi: FakeAuthApi;
  let trustStore: FakeTrustStore;
  let app: ReturnType<typeof createApp>;
  let deps: ReturnType<typeof makeAppDeps>;
  let aliceToken: string;
  let aliceId: string;
  let bobToken: string;
  let bobId: string;
  let carolToken: string;
  let adminToken: string;
  let adminId: string;

  const completedOrderId = crypto.randomUUID();
  const activeOrderId = crypto.randomUUID();

  beforeEach(async () => {
    deps = makeAppDeps();
    authApi = deps.authApi;
    trustStore = new FakeTrustStore();
    app = createApp({
      authApi,
      trustStore,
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

    const carol = await authApi.register({ email: 'carol@test.local', password: 'password123', fullName: 'Carol', role: 'client' });
    deps.profileStore.profiles.set(carol.user.id, profileFixture(carol.user.id, 'client'));
    carolToken = authApi.tokenFor(carol.user.id);

    const admin = await authApi.register({ email: 'dave@test.local', password: 'password123', fullName: 'Dave', role: 'client' });
    adminId = admin.user.id;
    deps.profileStore.profiles.set(adminId, profileFixture(adminId, 'admin'));
    adminToken = authApi.tokenFor(adminId);

    trustStore.orders.set(completedOrderId, {
      id: completedOrderId,
      client_id: aliceId,
      freelancer_id: bobId,
      status: 'completed'
    });
    trustStore.orders.set(activeOrderId, {
      id: activeOrderId,
      client_id: aliceId,
      freelancer_id: bobId,
      status: 'in_progress'
    });
  });

  describe('reviews', () => {
    it('lets a participant review a completed order', async () => {
      const res = await request(app)
        .post(`/api/v1/orders/${completedOrderId}/reviews`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ rating: 5, comment: 'Great work, delivered on time.' });
      expect(res.status).toBe(201);
      expect(res.body.review).toMatchObject({ order_id: completedOrderId, rating: 5 });
    });

    it('rejects reviews from non-participants with 404', async () => {
      const res = await request(app)
        .post(`/api/v1/orders/${completedOrderId}/reviews`)
        .set('Authorization', `Bearer ${carolToken}`)
        .send({ rating: 5 });
      expect(res.status).toBe(404);
    });

    it('rejects reviews on incomplete orders with 422', async () => {
      const res = await request(app)
        .post(`/api/v1/orders/${activeOrderId}/reviews`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ rating: 4 });
      expect(res.status).toBe(422);
    });

    it('rejects duplicate reviews with 409', async () => {
      await request(app)
        .post(`/api/v1/orders/${completedOrderId}/reviews`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ rating: 5 });
      const res = await request(app)
        .post(`/api/v1/orders/${completedOrderId}/reviews`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ rating: 4 });
      expect(res.status).toBe(409);
    });

    it('validates the rating with 400', async () => {
      const res = await request(app)
        .post(`/api/v1/orders/${completedOrderId}/reviews`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ rating: 0 });
      expect(res.status).toBe(400);
    });

    it('lists reviews for participants only', async () => {
      await request(app)
        .post(`/api/v1/orders/${completedOrderId}/reviews`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ rating: 5, comment: 'Clear requirements.' });
      const own = await request(app)
        .get(`/api/v1/orders/${completedOrderId}/reviews`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(own.status).toBe(200);
      expect(own.body.items).toHaveLength(1);
      const other = await request(app)
        .get(`/api/v1/orders/${completedOrderId}/reviews`)
        .set('Authorization', `Bearer ${carolToken}`);
      expect(other.status).toBe(404);
    });

    it('requires authentication', async () => {
      const res = await request(app)
        .post(`/api/v1/orders/${completedOrderId}/reviews`)
        .send({ rating: 5 });
      expect(res.status).toBe(401);
    });
  });

  describe('disputes', () => {
    it('opens a dispute for an active order', async () => {
      const res = await request(app)
        .post(`/api/v1/orders/${activeOrderId}/disputes`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ reason: 'The freelancer missed the agreed milestone.' });
      expect(res.status).toBe(201);
      expect(res.body.dispute).toMatchObject({ order_id: activeOrderId, status: 'open' });
      expect(trustStore.orders.get(activeOrderId)?.status).toBe('disputed');
    });

    it('rejects duplicate active disputes with 409', async () => {
      const seededDisputeId = crypto.randomUUID();
      trustStore.disputes.set(seededDisputeId, {
        id: seededDisputeId,
        order_id: activeOrderId,
        opened_by: aliceId,
        reason: 'The freelancer missed the agreed milestone.',
        status: 'open',
        resolution: null,
        resolved_at: null,
        created_at: new Date().toISOString(),
        order_status_before: 'in_progress'
      });
      const res = await request(app)
        .post(`/api/v1/orders/${activeOrderId}/disputes`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ reason: 'A second dispute should not be allowed.' });
      expect(res.status).toBe(409);
    });

    it('validates the dispute reason with 400', async () => {
      const res = await request(app)
        .post(`/api/v1/orders/${activeOrderId}/disputes`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ reason: 'short' });
      expect(res.status).toBe(400);
    });

    it('adds evidence and lists disputes for participants', async () => {
      const opened = await request(app)
        .post(`/api/v1/orders/${activeOrderId}/disputes`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ reason: 'The freelancer missed the agreed milestone.' });
      const disputeId = opened.body.dispute.id;
      const evidence = await request(app)
        .post(`/api/v1/disputes/${disputeId}/evidence`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ file_path: 'evidence/reply.txt', note: 'My response' });
      expect(evidence.status).toBe(201);
      const list = await request(app)
        .get(`/api/v1/orders/${activeOrderId}/disputes`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(list.status).toBe(200);
      expect(list.body.items[0].evidence).toHaveLength(1);
      const other = await request(app)
        .get(`/api/v1/orders/${activeOrderId}/disputes`)
        .set('Authorization', `Bearer ${carolToken}`);
      expect(other.status).toBe(404);
    });
  });

  describe('reports', () => {
    it('creates a report and lists own reports', async () => {
      const created = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          entity_type: 'gig',
          entity_id: crypto.randomUUID(),
          reason: 'Spammy listing',
          details: 'Please review this listing.'
        });
      expect(created.status).toBe(201);
      expect(created.body.report.status).toBe('open');
      const list = await request(app)
        .get('/api/v1/me/reports')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(list.status).toBe(200);
      expect(list.body.items).toHaveLength(1);
    });

    it('rejects unknown entities with 404', async () => {
      const res = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          entity_type: 'gig',
          entity_id: '99999999-9999-9999-9999-999999999999',
          reason: 'Missing entity'
        });
      expect(res.status).toBe(404);
    });

    it('validates the payload with 400', async () => {
      const res = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ entity_type: 'unknown', entity_id: crypto.randomUUID(), reason: 'x' });
      expect(res.status).toBe(400);
    });
  });

  describe('admin moderation', () => {
    it('forbids non-admins from the admin queues', async () => {
      const reports = await request(app)
        .get('/api/v1/admin/reports')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(reports.status).toBe(403);
      const disputes = await request(app)
        .get('/api/v1/admin/disputes')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(disputes.status).toBe(403);
    });

    it('lists reports and disputes for admins', async () => {
      await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ entity_type: 'gig', entity_id: crypto.randomUUID(), reason: 'Spammy listing' });
      await request(app)
        .post(`/api/v1/orders/${activeOrderId}/disputes`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ reason: 'The freelancer missed the agreed milestone.' });
      const reports = await request(app)
        .get('/api/v1/admin/reports')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(reports.status).toBe(200);
      expect(reports.body.items).toHaveLength(1);
      const disputes = await request(app)
        .get('/api/v1/admin/disputes')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(disputes.status).toBe(200);
      expect(disputes.body.items).toHaveLength(1);
    });

    it('moderates reports as an admin', async () => {
      const created = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ entity_type: 'gig', entity_id: crypto.randomUUID(), reason: 'Spammy listing' });
      const reportId = created.body.report.id;
      const forbidden = await request(app)
        .post(`/api/v1/admin/reports/${reportId}/moderate`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ status: 'actioned' });
      expect(forbidden.status).toBe(403);
      const moderated = await request(app)
        .post(`/api/v1/admin/reports/${reportId}/moderate`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'actioned' });
      expect(moderated.status).toBe(200);
      expect(moderated.body.report).toMatchObject({ status: 'actioned', resolved_by: adminId });
    });

    it('resolves disputes as an admin', async () => {
      const opened = await request(app)
        .post(`/api/v1/orders/${activeOrderId}/disputes`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ reason: 'The freelancer missed the agreed milestone.' });
      const disputeId = opened.body.dispute.id;
      const forbidden = await request(app)
        .post(`/api/v1/admin/disputes/${disputeId}/resolve`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ outcome: 'resolved' });
      expect(forbidden.status).toBe(403);
      const resolved = await request(app)
        .post(`/api/v1/admin/disputes/${disputeId}/resolve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ outcome: 'rejected', resolution: 'Insufficient evidence.' });
      expect(resolved.status).toBe(200);
      expect(resolved.body.dispute).toMatchObject({ status: 'rejected', order_status: 'in_progress' });
    });

    it('removes reviews as an admin', async () => {
      const created = await request(app)
        .post(`/api/v1/orders/${completedOrderId}/reviews`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ rating: 5 });
      const reviewId = created.body.review.id;
      const forbidden = await request(app)
        .post(`/api/v1/admin/reviews/${reviewId}/remove`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ reason: 'spam' });
      expect(forbidden.status).toBe(403);
      const removed = await request(app)
        .post(`/api/v1/admin/reviews/${reviewId}/remove`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Spam content' });
      expect(removed.status).toBe(200);
      expect(removed.body.removed).toBe(true);
      expect(trustStore.reviews.has(reviewId)).toBe(false);
    });
  });
});
