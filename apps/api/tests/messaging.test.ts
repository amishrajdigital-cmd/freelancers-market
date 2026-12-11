import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { FakeAuthApi } from './fakes';
import {
  FakeMessagingStore,
  makeAppDeps,
  profileFixture
} from './fakes';

describe('messaging endpoints', () => {
  let authApi: FakeAuthApi;
  let messagingStore: FakeMessagingStore;
  let app: ReturnType<typeof createApp>;
  let deps: ReturnType<typeof makeAppDeps>;
  let aliceToken: string;
  let aliceId: string;
  let bobToken: string;
  let bobId: string;
  let carolToken: string;
  let carolId: string;

  beforeEach(async () => {
    deps = makeAppDeps();
    authApi = deps.authApi;
    messagingStore = new FakeMessagingStore();
    app = createApp({
      authApi,
      messagingStore,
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
    carolId = carol.user.id;
    deps.profileStore.profiles.set(carolId, profileFixture(carolId, 'freelancer'));
    carolToken = authApi.tokenFor(carolId);

    for (const id of [aliceId, bobId, carolId]) {
      messagingStore.users.add(id);
    }
  });

  describe('POST /conversations', () => {
    it('creates a conversation with another user (201)', async () => {
      const res = await request(app)
        .post('/api/v1/conversations')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ other_user_id: bobId });
      expect(res.status).toBe(201);
      expect(res.body.conversation.created).toBe(true);
      expect(res.body.conversation.conversation_id).toBeTruthy();
    });

    it('returns the existing conversation with 200 (idempotent)', async () => {
      const first = await request(app)
        .post('/api/v1/conversations')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ other_user_id: bobId });
      const second = await request(app)
        .post('/api/v1/conversations')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ other_user_id: aliceId });
      expect(second.status).toBe(200);
      expect(second.body.conversation.created).toBe(false);
      expect(second.body.conversation.conversation_id).toBe(first.body.conversation.conversation_id);
    });

    it('rejects messaging yourself with 403', async () => {
      const res = await request(app)
        .post('/api/v1/conversations')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ other_user_id: aliceId });
      expect(res.status).toBe(403);
    });

    it('rejects an unknown user with 404', async () => {
      const res = await request(app)
        .post('/api/v1/conversations')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ other_user_id: crypto.randomUUID() });
      expect(res.status).toBe(404);
    });

    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app)
        .post('/api/v1/conversations')
        .send({ other_user_id: bobId });
      expect(res.status).toBe(401);
    });
  });

  describe('GET /me/conversations', () => {
    it('lists only own conversations with the other participant', async () => {
      const conversation = messagingStore.seedConversation([aliceId, bobId]);
      const res = await request(app)
        .get('/api/v1/me/conversations')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).toMatchObject({ id: conversation.id });
      expect(res.body.items[0].other_participant.id).toBe(bobId);
    });

    it('does not leak other users conversations', async () => {
      messagingStore.seedConversation([bobId, carolId]);
      const res = await request(app)
        .get('/api/v1/me/conversations')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(0);
    });
  });

  describe('GET /conversations/:id/messages', () => {
    it('returns messages oldest-first for a participant', async () => {
      const conversation = messagingStore.seedConversation([aliceId, bobId]);
      const first = await messagingStore.sendMessage(aliceId, conversation.id, 'Hello Bob');
      await messagingStore.sendMessage(bobId, conversation.id, 'Hi Alice');
      const res = await request(app)
        .get(`/api/v1/conversations/${conversation.id}/messages`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(2);
      expect(res.body.items[0].id).toBe(first.id);
      expect(res.body.total).toBe(2);
    });

    it('returns 404 for a non-participant', async () => {
      const conversation = messagingStore.seedConversation([aliceId, bobId]);
      const res = await request(app)
        .get(`/api/v1/conversations/${conversation.id}/messages`)
        .set('Authorization', `Bearer ${carolToken}`);
      expect(res.status).toBe(404);
    });
  });

  describe('POST /conversations/:id/messages', () => {
    it('sends a message as a participant', async () => {
      const conversation = messagingStore.seedConversation([aliceId, bobId]);
      const res = await request(app)
        .post(`/api/v1/conversations/${conversation.id}/messages`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ body: 'Is the basic package still available?' });
      expect(res.status).toBe(201);
      expect(res.body.message).toMatchObject({ sender_id: aliceId });
    });

    it('notifies the other participant', async () => {
      const conversation = messagingStore.seedConversation([aliceId, bobId]);
      await request(app)
        .post(`/api/v1/conversations/${conversation.id}/messages`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ body: 'Is the basic package still available?' });
      const notifications = [...messagingStore.notifications.values()];
      expect(notifications).toHaveLength(1);
      expect(notifications[0]).toMatchObject({ user_id: bobId, type: 'message.received' });
    });

    it('rejects a non-participant with 404', async () => {
      const conversation = messagingStore.seedConversation([aliceId, bobId]);
      const res = await request(app)
        .post(`/api/v1/conversations/${conversation.id}/messages`)
        .set('Authorization', `Bearer ${carolToken}`)
        .send({ body: 'Sneaky message' });
      expect(res.status).toBe(404);
    });

    it('rejects an empty body with 400', async () => {
      const conversation = messagingStore.seedConversation([aliceId, bobId]);
      const res = await request(app)
        .post(`/api/v1/conversations/${conversation.id}/messages`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ body: '' });
      expect(res.status).toBe(400);
    });

    it('rejects an overlong body with 400', async () => {
      const conversation = messagingStore.seedConversation([aliceId, bobId]);
      const res = await request(app)
        .post(`/api/v1/conversations/${conversation.id}/messages`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ body: 'x'.repeat(5001) });
      expect(res.status).toBe(400);
    });
  });

  describe('notifications', () => {
    it('lists own notifications only', async () => {
      messagingStore.seedNotification(aliceId, { type: 'order.placed' });
      messagingStore.seedNotification(bobId, { type: 'message.received' });
      const res = await request(app)
        .get('/api/v1/me/notifications')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].type).toBe('order.placed');
    });

    it('marks all unread notifications read', async () => {
      messagingStore.seedNotification(aliceId);
      messagingStore.seedNotification(aliceId);
      const res = await request(app)
        .post('/api/v1/me/notifications/read')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({});
      expect(res.status).toBe(200);
      expect(res.body.updated).toBe(2);
      const remaining = [...messagingStore.notifications.values()].filter((n) => n.user_id === aliceId && !n.read_at);
      expect(remaining).toHaveLength(0);
    });

    it('marks only the given ids read', async () => {
      const first = messagingStore.seedNotification(aliceId);
      messagingStore.seedNotification(aliceId);
      const res = await request(app)
        .post('/api/v1/me/notifications/read')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ ids: [first.id] });
      expect(res.status).toBe(200);
      expect(res.body.updated).toBe(1);
    });

    it('does not touch another users notifications', async () => {
      const bobNotification = messagingStore.seedNotification(bobId);
      const res = await request(app)
        .post('/api/v1/me/notifications/read')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ ids: [bobNotification.id] });
      expect(res.status).toBe(200);
      expect(res.body.updated).toBe(0);
      expect(bobNotification.read_at).toBeNull();
    });

    it('rejects an empty ids array with 400', async () => {
      const res = await request(app)
        .post('/api/v1/me/notifications/read')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ ids: [] });
      expect(res.status).toBe(400);
    });
  });
});
