import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { makeAppDeps, profileFixture } from './fakes';

describe('profile endpoints', () => {
  let authApi: ReturnType<typeof makeAppDeps>['authApi'];
  let profileStore: ReturnType<typeof makeAppDeps>['profileStore'];
  let app: ReturnType<typeof createApp>;
  let aliceToken: string;
  let aliceId: string;
  let bobToken: string;
  let bobId: string;

  beforeEach(async () => {
    const deps = makeAppDeps();
    authApi = deps.authApi;
    profileStore = deps.profileStore;
    app = createApp({
      authApi,
      profileStore,
      verifyToken: (token: string) => authApi.verifyResetToken(token)
    });

    const aliceReg = await authApi.register({
      email: 'alice@test.local',
      password: 'password123',
      fullName: 'Alice Client',
      role: 'client'
    });
    aliceId = aliceReg.user.id;
    profileStore.profiles.set(aliceId, profileFixture(aliceId, 'client'));
    aliceToken = authApi.tokenFor(aliceId);

    const bobReg = await authApi.register({
      email: 'bob@test.local',
      password: 'password123',
      fullName: 'Bob Freelancer',
      role: 'freelancer'
    });
    bobId = bobReg.user.id;
    profileStore.profiles.set(bobId, profileFixture(bobId, 'freelancer'));
    bobToken = authApi.tokenFor(bobId);
  });

  describe('GET /me/profile', () => {
    it('returns the own profile with completion data', async () => {
      const res = await request(app)
        .get('/api/v1/me/profile')
        .set('Authorization', `Bearer ${aliceToken}`);

      expect(res.status).toBe(200);
      expect(res.body.profile).toMatchObject({ role: 'client' });
      expect(res.body.completion).toEqual({ percent: expect.any(Number), missing: expect.any(Array) });
      expect(res.body.profile).not.toHaveProperty('id');
      expect(res.body.profile).not.toHaveProperty('status');
    });

    it('computes freelancer completion from skills, education and portfolio', async () => {
      const empty = await request(app)
        .get('/api/v1/me/profile')
        .set('Authorization', `Bearer ${bobToken}`);
      const emptyPercent = empty.body.completion.percent as number;

      await request(app).put('/api/v1/me/skills')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ skill_slugs: ['react', 'nodejs'] });
      await request(app).post('/api/v1/me/education')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ school: 'IIT Delhi', degree: 'B.Tech', start_year: 2015, end_year: 2019 });

      const filled = await request(app)
        .get('/api/v1/me/profile')
        .set('Authorization', `Bearer ${bobToken}`);

      expect(filled.body.completion.percent).toBeGreaterThan(emptyPercent);
      expect(filled.body.skills.map((s: { slug: string }) => s.slug)).toEqual(['react', 'nodejs']);
    });
  });

  describe('PUT /me/profile', () => {
    it('updates allowed fields', async () => {
      const res = await request(app)
        .put('/api/v1/me/profile')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({
          headline: 'Senior Next.js developer',
          bio: 'I build production marketplace platforms with React and Node.js.',
          hourly_rate_cents: 80000,
          languages: ['English', 'Hindi'],
          availability: 'limited'
        });

      expect(res.status).toBe(200);
      expect(res.body.profile).toMatchObject({
        headline: 'Senior Next.js developer',
        availability: 'limited'
      });
    });

    it('rejects unknown and protected fields (mass-assignment protection)', async () => {
      const res = await request(app)
        .put('/api/v1/me/profile')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ is_verified: true, role: 'admin', status: 'active' });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects invalid website URLs', async () => {
      const res = await request(app)
        .put('/api/v1/me/profile')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ website: 'not-a-url' });
      expect(res.status).toBe(400);
    });

    it('is a no-op for empty patches', async () => {
      const res = await request(app)
        .put('/api/v1/me/profile')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({});
      expect(res.status).toBe(200);
    });
  });

  describe('PUT /me/skills', () => {
    it('rejects clients', async () => {
      const res = await request(app)
        .put('/api/v1/me/skills')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ skill_slugs: ['react'] });
      expect(res.status).toBe(403);
    });

    it('rejects unknown skills', async () => {
      const res = await request(app)
        .put('/api/v1/me/skills')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ skill_slugs: ['nonexistent-skill'] });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('UNKNOWN_SKILL');
    });

    it('replaces the full skill set', async () => {
      await request(app).put('/api/v1/me/skills')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ skill_slugs: ['react'] });
      const res = await request(app).put('/api/v1/me/skills')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ skill_slugs: ['figma', 'nodejs'] });

      expect(res.status).toBe(200);
      expect(res.body.skills.map((s: { slug: string }) => s.slug).sort()).toEqual(['figma', 'nodejs']);
    });
  });

  describe('education ownership', () => {
    it('creates, lists and deletes own education', async () => {
      const created = await request(app)
        .post('/api/v1/me/education')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ school: 'IIT Bombay', degree: 'B.Tech', start_year: 2014, end_year: 2018 });
      expect(created.status).toBe(201);
      const educationId = created.body.education.id as string;

      const deleted = await request(app)
        .delete(`/api/v1/me/education/${educationId}`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(deleted.status).toBe(204);

      const gone = await request(app)
        .delete(`/api/v1/me/education/${educationId}`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(gone.status).toBe(404);
    });

    it("cannot delete another user's education entry (IDOR)", async () => {
      const created = await request(app)
        .post('/api/v1/me/education')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ school: 'IIT Madras' });

      const res = await request(app)
        .delete(`/api/v1/me/education/${created.body.education.id}`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(404);
    });

    it('validates education input', async () => {
      const res = await request(app)
        .post('/api/v1/me/education')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ school: 'X', start_year: 2150 });
      expect(res.status).toBe(400);
    });
  });

  describe('portfolio ownership', () => {
    it('creates and deletes own portfolio items', async () => {
      const created = await request(app)
        .post('/api/v1/me/portfolio')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({
          title: 'Marketplace dashboard',
          description: 'Analytics dashboard for a freelance marketplace',
          project_url: 'https://example.com/work'
        });
      expect(created.status).toBe(201);

      const deleted = await request(app)
        .delete(`/api/v1/me/portfolio/${created.body.item.id}`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(deleted.status).toBe(204);
    });

    it("cannot delete another user's portfolio item (IDOR)", async () => {
      const created = await request(app)
        .post('/api/v1/me/portfolio')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ title: 'Private project' });

      const res = await request(app)
        .delete(`/api/v1/me/portfolio/${created.body.item.id}`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(404);
    });
  });

  describe('GET /freelancers/:id', () => {
    it('exposes a public freelancer view', async () => {
      const res = await request(app).get(`/api/v1/freelancers/${bobId}`);
      expect(res.status).toBe(200);
      expect(res.body.profile).toMatchObject({ full_name: 'Bob Freelancer' });
      expect(res.body.profile).not.toHaveProperty('status');
      expect(res.body.profile).not.toHaveProperty('company_name');
    });

    it('returns 404 for clients (they have no public freelancer profile)', async () => {
      const res = await request(app).get(`/api/v1/freelancers/${aliceId}`);
      expect(res.status).toBe(404);
    });

    it('returns 404 for unknown ids', async () => {
      const res = await request(app).get('/api/v1/freelancers/00000000-0000-0000-0000-000000000000');
      expect(res.status).toBe(404);
    });
  });

  describe('POST /me/deactivate', () => {
    it('deactivates the account and blocks subsequent access', async () => {
      const res = await request(app)
        .post('/api/v1/me/deactivate')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(204);

      const profile = await profileStore.getProfile(aliceId);
      expect(profile?.status).toBe('deactivated');

      const blocked = await request(app)
        .get('/api/v1/me/profile')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(blocked.status).toBe(403);
      expect(blocked.body.error.code).toBe('ACCOUNT_DEACTIVATED');
    });
  });
});
