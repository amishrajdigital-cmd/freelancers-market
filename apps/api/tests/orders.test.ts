import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { ApiError } from '../src/lib/errors';
import type { FakeAuthApi } from './fakes';
import {
  FakeOrderStore,
  makeAppDeps,
  orderFixture,
  profileFixture
} from './fakes';

describe('order endpoints', () => {
  let authApi: FakeAuthApi;
  let orderStore: FakeOrderStore;
  let app: ReturnType<typeof createApp>;
  let deps: ReturnType<typeof makeAppDeps>;
  let aliceToken: string;
  let aliceId: string;
  let bobToken: string;
  let bobId: string;
  let carolToken: string;

  beforeEach(async () => {
    deps = makeAppDeps();
    authApi = deps.authApi;
    orderStore = new FakeOrderStore();
    app = createApp({
      authApi,
      orderStore,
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
  });

  const gigId = () => crypto.randomUUID();
  const packageId = () => crypto.randomUUID();

  describe('POST /orders', () => {
    it('creates an order for an active client', async () => {
      const res = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ gig_id: gigId(), package_id: packageId() });
      expect(res.status).toBe(201);
      expect(res.body.order).toMatchObject({ status: 'pending', platform_fee_cents: 0 });
      expect(orderStore.calls.filter((c) => c.method === 'createOrder')).toHaveLength(1);
    });

    it('rejects freelancers with 403', async () => {
      const res = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ gig_id: gigId(), package_id: packageId() });
      expect(res.status).toBe(403);
      expect(orderStore.calls.find((c) => c.method === 'createOrder')).toBeUndefined();
    });

    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app)
        .post('/api/v1/orders')
        .send({ gig_id: gigId(), package_id: packageId() });
      expect(res.status).toBe(401);
    });

    it('rejects unknown fields with 400', async () => {
      const res = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ gig_id: gigId(), package_id: packageId(), amount_cents: 1 });
      expect(res.status).toBe(400);
      expect(orderStore.calls.find((c) => c.method === 'createOrder')).toBeUndefined();
    });

    it('rejects invalid uuids with 400', async () => {
      const res = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ gig_id: 'not-a-uuid', package_id: packageId() });
      expect(res.status).toBe(400);
    });
  });

  describe('GET /me/orders', () => {
    it('lists the client orders', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .get('/api/v1/me/orders')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).toMatchObject({ id: order.id, gig: { slug: 'test-gig' } });
      expect(res.body.total).toBe(1);
    });

    it('lists the freelancer orders with role=freelancer', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .get('/api/v1/me/orders?role=freelancer')
        .set('Authorization', `Bearer ${bobToken}`);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].counterparty.id).toBe(aliceId);
    });

    it('filters by status', async () => {
      const pending = orderFixture({ client_id: aliceId });
      const completed = orderFixture({ client_id: aliceId, status: 'completed' });
      orderStore.orders.set(pending.id, pending);
      orderStore.orders.set(completed.id, completed);
      const res = await request(app)
        .get('/api/v1/me/orders?status=completed')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].id).toBe(completed.id);
    });

    it('rejects an unknown status with 400', async () => {
      const res = await request(app)
        .get('/api/v1/me/orders?status=weird')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(400);
    });
  });

  describe('GET /orders/:id', () => {
    it('returns the order with deliverables for a participant', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .get(`/api/v1/orders/${order.id}`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(res.status).toBe(200);
      expect(res.body.order.id).toBe(order.id);
      expect(res.body.order.deliverables).toEqual([]);
    });

    it('hides orders from non-participants with 404', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .get(`/api/v1/orders/${order.id}`)
        .set('Authorization', `Bearer ${carolToken}`);
      expect(res.status).toBe(404);
    });

    it('returns 404 for an unknown order', async () => {
      const res = await request(app)
        .get(`/api/v1/orders/${crypto.randomUUID()}`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(404);
    });
  });

  describe('POST /orders/:id/transition', () => {
    it('lets the client start a pending order', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .post(`/api/v1/orders/${order.id}/transition`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ action: 'start' });
      expect(res.status).toBe(200);
      expect(res.body.order).toMatchObject({ id: order.id, status: 'in_progress' });
      expect(orderStore.calls.filter((c) => c.method === 'transitionOrder')).toHaveLength(1);
    });

    it('lets the freelancer deliver an in_progress order', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId, status: 'in_progress' });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .post(`/api/v1/orders/${order.id}/transition`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ action: 'deliver' });
      expect(res.status).toBe(200);
      expect(res.body.order.status).toBe('delivered');
    });

    it('rejects a freelancer starting an order with 403', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .post(`/api/v1/orders/${order.id}/transition`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ action: 'start' });
      expect(res.status).toBe(403);
    });

    it('rejects a client delivering with 403', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId, status: 'in_progress' });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .post(`/api/v1/orders/${order.id}/transition`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ action: 'deliver' });
      expect(res.status).toBe(403);
    });

    it('rejects an unknown action with 400', async () => {
      const order = orderFixture({ client_id: aliceId });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .post(`/api/v1/orders/${order.id}/transition`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ action: 'explode' });
      expect(res.status).toBe(400);
    });

    it('maps a concurrent-update conflict to 409', async () => {
      const order = orderFixture({ client_id: aliceId });
      orderStore.orders.set(order.id, order);
      orderStore.nextTransitionError = new ApiError(
        409,
        'CONCURRENT_UPDATE',
        'The order changed since you loaded it'
      );
      const res = await request(app)
        .post(`/api/v1/orders/${order.id}/transition`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ action: 'start', expected_updated_at: new Date().toISOString() });
      expect(res.status).toBe(409);
      expect(res.body.error?.code ?? res.body.code).toBe('CONCURRENT_UPDATE');
    });

    it('hides orders from non-participants with 404', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .post(`/api/v1/orders/${order.id}/transition`)
        .set('Authorization', `Bearer ${carolToken}`)
        .send({ action: 'start' });
      expect(res.status).toBe(404);
    });
  });

  describe('POST /orders/:id/deliverables', () => {
    it('lets the freelancer add a deliverable', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId, status: 'in_progress' });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .post(`/api/v1/orders/${order.id}/deliverables`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ file_path: 'deliverables/final.zip', note: 'Final delivery with sources' });
      expect(res.status).toBe(201);
      expect(res.body.deliverable).toMatchObject({ file_path: 'deliverables/final.zip' });
    });

    it('rejects clients with 403', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId, status: 'in_progress' });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .post(`/api/v1/orders/${order.id}/deliverables`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ file_path: 'deliverables/final.zip' });
      expect(res.status).toBe(403);
    });

    it('rejects an empty file_path with 400', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId, status: 'in_progress' });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .post(`/api/v1/orders/${order.id}/deliverables`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ file_path: '' });
      expect(res.status).toBe(400);
    });

    it('rejects an overlong note with 400', async () => {
      const order = orderFixture({ client_id: aliceId, freelancer_id: bobId, status: 'in_progress' });
      orderStore.orders.set(order.id, order);
      const res = await request(app)
        .post(`/api/v1/orders/${order.id}/deliverables`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ file_path: 'deliverables/final.zip', note: 'x'.repeat(1001) });
      expect(res.status).toBe(400);
    });

    it('returns 404 when the freelancer does not own the order', async () => {
      const res = await request(app)
        .post(`/api/v1/orders/${crypto.randomUUID()}/deliverables`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ file_path: 'deliverables/final.zip' });
      expect(res.status).toBe(404);
    });
  });
});
