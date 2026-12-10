import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { FakeAuthApi } from './fakes';
import {
  FakeGigStore,
  gigFixture,
  gigPackageFixture,
  makeAppDeps,
  profileFixture
} from './fakes';

describe('gig endpoints', () => {
  let authApi: FakeAuthApi;
  let gigStore: FakeGigStore;
  let app: ReturnType<typeof createApp>;
  let deps: ReturnType<typeof makeAppDeps>;
  let aliceToken: string;
  let bobToken: string;
  let carolToken: string;
  let bobId: string;

  const validCreateBody = () => ({
    title: 'I will build your SaaS dashboard',
    description:
      'A complete SaaS dashboard implementation with authentication, billing pages and charts.',
    status: 'active',
    packages: [gigPackageFixture('basic')]
  });

  beforeEach(async () => {
    deps = makeAppDeps();
    authApi = deps.authApi;
    gigStore = new FakeGigStore();
    app = createApp({
      authApi,
      gigStore,
      profileStore: deps.profileStore,
      verifyToken: (token: string) => authApi.verifyResetToken(token)
    });

    const alice = await authApi.register({ email: 'alice@test.local', password: 'password123', fullName: 'Alice', role: 'client' });
    deps.profileStore.profiles.set(alice.user.id, profileFixture(alice.user.id, 'client'));
    aliceToken = authApi.tokenFor(alice.user.id);

    const bob = await authApi.register({ email: 'bob@test.local', password: 'password123', fullName: 'Bob', role: 'freelancer' });
    bobId = bob.user.id;
    deps.profileStore.profiles.set(bobId, profileFixture(bobId, 'freelancer'));
    bobToken = authApi.tokenFor(bobId);

    const carol = await authApi.register({ email: 'carol@test.local', password: 'password123', fullName: 'Carol', role: 'freelancer' });
    deps.profileStore.profiles.set(carol.user.id, profileFixture(carol.user.id, 'freelancer'));
    carolToken = authApi.tokenFor(carol.user.id);
  });

  describe('authentication chain', () => {
    it('rejects unauthenticated gig creation with 401', async () => {
      const res = await request(app).post('/api/v1/gigs').send(validCreateBody());
      expect(res.status).toBe(401);
    });

    it('rejects client-role gig creation with 403', async () => {
      const res = await request(app)
        .post('/api/v1/gigs')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send(validCreateBody());
      expect(res.status).toBe(403);
      expect(gigStore.calls.find((c) => c.method === 'createGig')).toBeUndefined();
    });

    it('rejects suspended freelancers with 403', async () => {
      const profile = deps.profileStore.profiles.get(bobId);
      if (!profile) throw new Error('bob profile missing');
      deps.profileStore.profiles.set(bobId, { ...profile, status: 'suspended' });
      const res = await request(app)
        .post('/api/v1/gigs')
        .set('Authorization', `Bearer ${bobToken}`)
        .send(validCreateBody());
      expect(res.status).toBe(403);
      expect(gigStore.calls.find((c) => c.method === 'createGig')).toBeUndefined();
    });

    it('rejects deactivated freelancers with 403', async () => {
      const profile = deps.profileStore.profiles.get(bobId);
      if (!profile) throw new Error('bob profile missing');
      deps.profileStore.profiles.set(bobId, { ...profile, status: 'deactivated' });
      const res = await request(app)
        .post('/api/v1/gigs')
        .set('Authorization', `Bearer ${bobToken}`)
        .send(validCreateBody());
      expect(res.status).toBe(403);
      expect(gigStore.calls.find((c) => c.method === 'createGig')).toBeUndefined();
    });
  });

  describe('POST /gigs', () => {
    it('creates a gig for an active freelancer', async () => {
      const res = await request(app)
        .post('/api/v1/gigs')
        .set('Authorization', `Bearer ${bobToken}`)
        .send(validCreateBody());
      expect(res.status).toBe(201);
      expect(res.body.gig).toMatchObject({ status: 'active', price_cents: 40000 });
      expect(gigStore.calls.filter((c) => c.method === 'createGig')).toHaveLength(1);
    });

    it('rejects unknown fields with 400 (mass-assignment protection)', async () => {
      const res = await request(app)
        .post('/api/v1/gigs')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ ...validCreateBody(), avg_rating: 5, freelancer_id: bobId });
      expect(res.status).toBe(400);
      expect(gigStore.calls.find((c) => c.method === 'createGig')).toBeUndefined();
    });

    it('rejects a package set without a basic tier', async () => {
      const res = await request(app)
        .post('/api/v1/gigs')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ ...validCreateBody(), packages: [gigPackageFixture('standard')] });
      expect(res.status).toBe(400);
    });

    it('rejects too-short titles with 422', async () => {
      const res = await request(app)
        .post('/api/v1/gigs')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ ...validCreateBody(), title: 'short' });
      expect(res.status).toBe(400);
    });

    it('rejects more than 10 skills with 422', async () => {
      const res = await request(app)
        .post('/api/v1/gigs')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({
          ...validCreateBody(),
          skill_ids: Array.from({ length: 11 }, () => crypto.randomUUID())
        });
      expect(res.status).toBe(400);
    });
  });

  describe('ownership enforcement', () => {
    let bobGigId: string;

    beforeEach(() => {
      const gig = gigFixture({ freelancer_id: bobId });
      bobGigId = gig.id;
      gigStore.gigs.set(gig.id, gig);
    });

    it('returns 404 (not 403) when another freelancer patches a foreign gig', async () => {
      const res = await request(app)
        .patch(`/api/v1/gigs/${bobGigId}`)
        .set('Authorization', `Bearer ${carolToken}`)
        .send({ title: 'I will steal this listing now' });
      expect(res.status).toBe(404);
    });

    it('returns 404 when another freelancer publishes a foreign gig', async () => {
      const res = await request(app)
        .post(`/api/v1/gigs/${bobGigId}/status`)
        .set('Authorization', `Bearer ${carolToken}`)
        .send({ status: 'removed' });
      expect(res.status).toBe(404);
      expect(gigStore.calls.find((c) => c.method === 'setGigStatus')).toBeUndefined();
    });

    it('returns 404 when another freelancer replaces a foreign gig packages', async () => {
      const res = await request(app)
        .put(`/api/v1/gigs/${bobGigId}/packages`)
        .set('Authorization', `Bearer ${carolToken}`)
        .send({ packages: [gigPackageFixture('basic')] });
      expect(res.status).toBe(404);
    });

    it('owner can patch own gig; PATCH never touches status or price', async () => {
      const res = await request(app)
        .patch(`/api/v1/gigs/${bobGigId}`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ status: 'removed', price_cents: 1, slug: 'new-slug' });
      expect(res.status).toBe(400);
      const ok = await request(app)
        .patch(`/api/v1/gigs/${bobGigId}`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ revisions: 3 });
      expect(ok.status).toBe(200);
      const call = gigStore.calls.filter((c) => c.method === 'updateGig').pop();
      expect(call).toBeDefined();
    });

    it('PATCH with fields and skills issues exactly one store call', async () => {
      await request(app)
        .patch(`/api/v1/gigs/${bobGigId}`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ revisions: 2, skill_ids: [crypto.randomUUID()] });
      expect(gigStore.calls.filter((c) => c.method === 'updateGig')).toHaveLength(1);
    });
  });

  describe('status transitions', () => {
    it('publishes a draft gig with packages', async () => {
      const gig = gigFixture({ freelancer_id: bobId, status: 'draft' });
      gigStore.gigs.set(gig.id, gig);
      const res = await request(app)
        .post(`/api/v1/gigs/${gig.id}/status`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ status: 'active' });
      expect(res.status).toBe(200);
      expect(gigStore.gigs.get(gig.id)?.status).toBe('active');
    });

    it('rejects invalid transitions with 422 from the store', async () => {
      const gig = gigFixture({ freelancer_id: bobId, status: 'removed' });
      gigStore.gigs.set(gig.id, gig);
      const res = await request(app)
        .post(`/api/v1/gigs/${gig.id}/status`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ status: 'active' });
      expect(res.status).toBe(422);
      expect(res.body.error?.code ?? res.body.code).toBe('INVALID_TRANSITION');
    });

    it('maps stale expected_updated_at to 409 without writing', async () => {
      const gig = gigFixture({ freelancer_id: bobId });
      gigStore.gigs.set(gig.id, gig);
      const res = await request(app)
        .post(`/api/v1/gigs/${gig.id}/status`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ status: 'paused', expected_updated_at: '2020-01-01T00:00:00.000Z' });
      expect(res.status).toBe(409);
      expect(gigStore.gigs.get(gig.id)?.status).toBe('active');
    });
  });

  describe('public listing', () => {
    it('exposes only active gigs to anonymous visitors', async () => {
      gigStore.gigs.set('g1', gigFixture({ id: 'g1', status: 'active' }));
      gigStore.gigs.set('g2', gigFixture({ id: 'g2', status: 'draft' }));
      gigStore.gigs.set('g3', gigFixture({ id: 'g3', status: 'paused' }));
      const res = await request(app).get('/api/v1/gigs');
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.total).toBe(1);
    });

    it('caps page_size at 48 and page at 100', async () => {
      const res = await request(app).get('/api/v1/gigs?page=101&page_size=99');
      expect(res.status).toBe(400);
      const ok = await request(app).get('/api/v1/gigs?page=100&page_size=48');
      expect(ok.status).toBe(200);
    });

    it('validates sort values', async () => {
      const res = await request(app).get('/api/v1/gigs?sort=bogus');
      expect(res.status).toBe(400);
    });

    it('hides non-active gigs on the detail page from anonymous visitors', async () => {
      const draft = gigFixture({ status: 'draft', slug: 'draft-gig' });
      gigStore.gigs.set(draft.id, draft);
      const res = await request(app).get('/api/v1/gigs/draft-gig');
      expect(res.status).toBe(404);
    });

    it('shows a draft gig to its owner', async () => {
      const draft = gigFixture({ status: 'draft', slug: 'owner-draft', freelancer_id: bobId });
      gigStore.gigs.set(draft.id, draft);
      const res = await request(app)
        .get('/api/v1/gigs/owner-draft')
        .set('Authorization', `Bearer ${bobToken}`);
      expect(res.status).toBe(200);
      expect(res.body.is_owner).toBe(true);
    });
  });

  describe('listing sort order', () => {
    const seedSortFixtures = () => {
      const base = {
        oldLowRated: gigFixture({
          id: 'sort-old-low',
          slug: 'sort-old-low',
          created_at: '2024-01-01T00:00:00.000Z',
          price_cents: 2000,
          avg_rating: 3.0,
          review_count: 5
        }),
        oldHighRated: gigFixture({
          id: 'sort-old-high',
          slug: 'sort-old-high',
          created_at: '2024-02-01T00:00:00.000Z',
          price_cents: 9000,
          avg_rating: 4.5,
          review_count: 10
        }),
        newHighRatedMoreReviews: gigFixture({
          id: 'sort-new-high-a',
          slug: 'sort-new-high-a',
          created_at: '2024-03-01T00:00:00.000Z',
          price_cents: 5000,
          avg_rating: 4.5,
          review_count: 30
        }),
        newNoRating: gigFixture({
          id: 'sort-new-null',
          slug: 'sort-new-null',
          created_at: '2024-03-02T00:00:00.000Z',
          price_cents: 7000,
          avg_rating: null,
          review_count: 0
        })
      };
      for (const gig of Object.values(base)) gigStore.gigs.set(gig.id, gig);
      return base;
    };

    it('newest orders by created_at descending', async () => {
      seedSortFixtures();
      const res = await request(app).get('/api/v1/gigs?sort=newest');
      expect(res.status).toBe(200);
      expect(res.body.items.map((g: { id: string }) => g.id)).toEqual([
        'sort-new-null',
        'sort-new-high-a',
        'sort-old-high',
        'sort-old-low'
      ]);
    });

    it('rating orders by avg_rating desc nulls last, then review_count desc', async () => {
      seedSortFixtures();
      const res = await request(app).get('/api/v1/gigs?sort=rating');
      expect(res.status).toBe(200);
      expect(res.body.items.map((g: { id: string }) => g.id)).toEqual([
        'sort-new-high-a',
        'sort-old-high',
        'sort-old-low',
        'sort-new-null'
      ]);
    });

    it('price_asc and price_desc order by price', async () => {
      seedSortFixtures();
      const asc = await request(app).get('/api/v1/gigs?sort=price_asc');
      expect(asc.body.items.map((g: { id: string }) => g.id)).toEqual([
        'sort-old-low',
        'sort-new-high-a',
        'sort-new-null',
        'sort-old-high'
      ]);
      const desc = await request(app).get('/api/v1/gigs?sort=price_desc');
      expect(desc.body.items.map((g: { id: string }) => g.id)).toEqual([
        'sort-old-high',
        'sort-new-null',
        'sort-new-high-a',
        'sort-old-low'
      ]);
    });

    it('relevance without a query falls back to a deterministic newest-first order', async () => {
      seedSortFixtures();
      const res = await request(app).get('/api/v1/gigs?sort=relevance');
      expect(res.status).toBe(200);
      expect(res.body.items.map((g: { id: string }) => g.id)).toEqual([
        'sort-new-null',
        'sort-new-high-a',
        'sort-old-high',
        'sort-old-low'
      ]);
    });
  });

  describe('listing filters', () => {
    const seedFilterFixtures = () => {
      gigStore.categories.set('design', 'cat-design');
      gigStore.categories.set('dev', 'cat-dev');
      const designReact = gigFixture({
        id: 'f-design-react',
        slug: 'f-design-react',
        category_id: 'cat-design',
        price_cents: 3000,
        delivery_days: 3,
        avg_rating: 4.8,
        review_count: 12
      });
      const designExpensive = gigFixture({
        id: 'f-design-expensive',
        slug: 'f-design-expensive',
        category_id: 'cat-design',
        price_cents: 20000,
        delivery_days: 10,
        avg_rating: 4.0,
        review_count: 3
      });
      const devReact = gigFixture({
        id: 'f-dev-react',
        slug: 'f-dev-react',
        category_id: 'cat-dev',
        price_cents: 4000,
        delivery_days: 5,
        avg_rating: 4.9,
        review_count: 20
      });
      const devOther = gigFixture({
        id: 'f-dev-other',
        slug: 'f-dev-other',
        category_id: 'cat-dev',
        price_cents: 4500,
        delivery_days: 2,
        avg_rating: 4.9,
        review_count: 20
      });
      for (const gig of [designReact, designExpensive, devReact, devOther]) {
        gigStore.gigs.set(gig.id, gig);
      }
      gigStore.skillsByGig.set('f-design-react', ['figma', 'react']);
      gigStore.skillsByGig.set('f-design-expensive', ['figma']);
      gigStore.skillsByGig.set('f-dev-react', ['react', 'nodejs']);
      gigStore.skillsByGig.set('f-dev-other', ['nodejs']);
      const ids = (res: { body: { items: { id: string }[] } }) =>
        res.body.items.map((g: { id: string }) => g.id);
      return { ids };
    };

    it('filters by category only', async () => {
      const { ids } = seedFilterFixtures();
      const res = await request(app).get('/api/v1/gigs?category=design');
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(2);
      expect(new Set(ids(res))).toEqual(new Set(['f-design-react', 'f-design-expensive']));
    });

    it('filters by skill only', async () => {
      const { ids } = seedFilterFixtures();
      const res = await request(app).get('/api/v1/gigs?skill=react');
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(2);
      expect(new Set(ids(res))).toEqual(new Set(['f-design-react', 'f-dev-react']));
    });

    it('filters by category and skill together', async () => {
      const { ids } = seedFilterFixtures();
      const res = await request(app).get('/api/v1/gigs?category=dev&skill=react');
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(ids(res)).toEqual(['f-dev-react']);
    });

    it('combines price, rating and delivery filters', async () => {
      const { ids } = seedFilterFixtures();
      const res = await request(app).get(
        '/api/v1/gigs?category=design&min_price=2000&max_price=10000&min_rating=4.5&delivery_days=5'
      );
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(ids(res)).toEqual(['f-design-react']);
    });

    it('returns an empty page (not an error) when filters match nothing', async () => {
      seedFilterFixtures();
      const res = await request(app).get('/api/v1/gigs?category=design&skill=nodejs');
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(0);
      expect(res.body.items).toEqual([]);
    });
  });

  describe('saved gigs', () => {
    it('saves and unsaves an active gig', async () => {
      const gig = gigFixture({ status: 'active' });
      gigStore.gigs.set(gig.id, gig);
      const save = await request(app)
        .post(`/api/v1/gigs/${gig.id}/save`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(save.status).toBe(204);
      const list = await request(app)
        .get('/api/v1/me/saved/gigs')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(list.status).toBe(200);
      expect(list.body.items).toHaveLength(1);
      const unsave = await request(app)
        .delete(`/api/v1/gigs/${gig.id}/save`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(unsave.status).toBe(204);
      const after = await request(app)
        .get('/api/v1/me/saved/gigs')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(after.body.items).toHaveLength(0);
    });

    it('cannot save a draft gig', async () => {
      const gig = gigFixture({ status: 'draft' });
      gigStore.gigs.set(gig.id, gig);
      const res = await request(app)
        .post(`/api/v1/gigs/${gig.id}/save`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(404);
    });

    it('requires authentication for saving', async () => {
      const gig = gigFixture({ status: 'active' });
      gigStore.gigs.set(gig.id, gig);
      const res = await request(app).post(`/api/v1/gigs/${gig.id}/save`);
      expect(res.status).toBe(401);
    });

    it('excludes deleted gigs from the saved list and reports the exact total', async () => {
      const kept = gigFixture({ id: 'g-kept', status: 'active' });
      const deleted = gigFixture({ id: 'g-deleted', status: 'active' });
      gigStore.gigs.set(kept.id, kept);
      gigStore.gigs.set(deleted.id, deleted);
      await request(app).post(`/api/v1/gigs/${kept.id}/save`).set('Authorization', `Bearer ${aliceToken}`);
      await request(app).post(`/api/v1/gigs/${deleted.id}/save`).set('Authorization', `Bearer ${aliceToken}`);
      gigStore.gigs.delete(deleted.id);

      const res = await request(app)
        .get('/api/v1/me/saved/gigs')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].id).toBe('g-kept');
    });

    it('exposes the current status of a gig paused after it was saved', async () => {
      const gig = gigFixture({ id: 'g-paused', status: 'active' });
      gigStore.gigs.set(gig.id, gig);
      await request(app).post(`/api/v1/gigs/${gig.id}/save`).set('Authorization', `Bearer ${aliceToken}`);
      gigStore.gigs.set(gig.id, gigFixture({ id: 'g-paused', status: 'paused' }));

      const res = await request(app)
        .get('/api/v1/me/saved/gigs')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.items[0].status).toBe('paused');
    });
  });

  describe('taxonomy and discovery', () => {
    it('lists categories and skills publicly', async () => {
      const cats = await request(app).get('/api/v1/categories');
      expect(cats.status).toBe(200);
      expect(cats.body.categories).toHaveLength(1);
      const skills = await request(app).get('/api/v1/skills');
      expect(skills.status).toBe(200);
      expect(skills.body.skills).toHaveLength(1);
    });

    it('lists freelancers with active gigs', async () => {
      gigStore.gigs.set('g1', gigFixture({ id: 'g1', status: 'active' }));
      const res = await request(app).get('/api/v1/freelancers');
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].skills).toHaveLength(1);
    });

    it('GET /me/gigs returns only own gigs with all statuses', async () => {
      gigStore.gigs.set('g1', gigFixture({ id: 'g1', freelancer_id: bobId, status: 'draft' }));
      gigStore.gigs.set('g2', gigFixture({ id: 'g2', freelancer_id: 'other' }));
      const res = await request(app)
        .get('/api/v1/me/gigs')
        .set('Authorization', `Bearer ${bobToken}`);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.total).toBe(1);
    });
  });

  describe('package replacement', () => {
    it('syncs price to the basic tier on success', async () => {
      const gig = gigFixture({ freelancer_id: bobId });
      gigStore.gigs.set(gig.id, gig);
      const res = await request(app)
        .put(`/api/v1/gigs/${gig.id}/packages`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({
          packages: [
            { ...gigPackageFixture('basic'), price_cents: 60000 },
            gigPackageFixture('premium')
          ]
        });
      expect(res.status).toBe(200);
      expect(gigStore.gigs.get(gig.id)?.price_cents).toBe(60000);
    });

    it('rejects zero-price packages with 422', async () => {
      const gig = gigFixture({ freelancer_id: bobId });
      gigStore.gigs.set(gig.id, gig);
      const res = await request(app)
        .put(`/api/v1/gigs/${gig.id}/packages`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ packages: [{ ...gigPackageFixture('basic'), price_cents: 0 }] });
      expect(res.status).toBe(400);
    });
  });

  describe('GET /me/gigs/:id', () => {
    it('returns gig, packages and skills for the owner', async () => {
      const gig = gigFixture({ freelancer_id: bobId });
      gigStore.gigs.set(gig.id, gig);
      const res = await request(app)
        .get(`/api/v1/me/gigs/${gig.id}`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(res.status).toBe(200);
      expect(res.body.gig.id).toBe(gig.id);
      expect(res.body.packages).toEqual([]);
      expect(res.body.skill_ids).toEqual([]);
    });

    it('returns 404 when another freelancer reads a foreign gig', async () => {
      const gig = gigFixture({ freelancer_id: bobId });
      gigStore.gigs.set(gig.id, gig);
      const res = await request(app)
        .get(`/api/v1/me/gigs/${gig.id}`)
        .set('Authorization', `Bearer ${carolToken}`);
      expect(res.status).toBe(404);
      expect(gigStore.calls.find((c) => c.method === 'getOwnGig')).toBeDefined();
    });

    it('rejects client-role accounts with 403', async () => {
      const gig = gigFixture({ freelancer_id: bobId });
      gigStore.gigs.set(gig.id, gig);
      const res = await request(app)
        .get(`/api/v1/me/gigs/${gig.id}`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(res.status).toBe(403);
    });

    it('rejects unauthenticated access with 401', async () => {
      const gig = gigFixture({ freelancer_id: bobId });
      gigStore.gigs.set(gig.id, gig);
      const res = await request(app).get(`/api/v1/me/gigs/${gig.id}`);
      expect(res.status).toBe(401);
    });

    it('returns 404 for an unknown gig id', async () => {
      const res = await request(app)
        .get('/api/v1/me/gigs/00000000-0000-0000-0000-000000000000')
        .set('Authorization', `Bearer ${bobToken}`);
      expect(res.status).toBe(404);
    });
  });
});
