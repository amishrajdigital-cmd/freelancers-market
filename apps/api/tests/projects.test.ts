import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { FakeAuthApi } from './fakes';
import {
  FakeProjectStore,
  makeAppDeps,
  profileFixture,
  projectFixture,
  proposalFixture
} from './fakes';

describe('project endpoints', () => {
  let authApi: FakeAuthApi;
  let projectStore: FakeProjectStore;
  let app: ReturnType<typeof createApp>;
  let deps: ReturnType<typeof makeAppDeps>;
  let aliceToken: string;
  let aliceId: string;
  let bobToken: string;
  let bobId: string;
  let carolToken: string;
  let carolId: string;
  let daveToken: string;

  const validCreateBody = () => ({
    title: 'Build a SaaS analytics dashboard',
    description:
      'A complete analytics dashboard project with authentication, charts and export features.',
    budget_min_cents: 100000,
    budget_max_cents: 300000
  });

  const validProposalBody = () => ({
    cover_letter:
      'I have shipped five analytics dashboards with Next.js and would love to take this on.',
    bid_cents: 150000,
    delivery_days: 10
  });

  beforeEach(async () => {
    deps = makeAppDeps();
    authApi = deps.authApi;
    projectStore = new FakeProjectStore();
    app = createApp({
      authApi,
      projectStore,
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

    const dave = await authApi.register({ email: 'dave@test.local', password: 'password123', fullName: 'Dave', role: 'client' });
    deps.profileStore.profiles.set(dave.user.id, profileFixture(dave.user.id, 'client'));
    daveToken = authApi.tokenFor(dave.user.id);
  });

  describe('authentication chain', () => {
    it('rejects unauthenticated project creation with 401', async () => {
      const res = await request(app).post('/api/v1/projects').send(validCreateBody());
      expect(res.status).toBe(401);
    });

    it('rejects freelancer-role project creation with 403', async () => {
      const res = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${bobToken}`)
        .send(validCreateBody());
      expect(res.status).toBe(403);
      expect(projectStore.calls.find((c) => c.method === 'createProject')).toBeUndefined();
    });

    it('rejects suspended clients with 403', async () => {
      const profile = deps.profileStore.profiles.get(aliceId);
      if (!profile) throw new Error('alice profile missing');
      deps.profileStore.profiles.set(aliceId, { ...profile, status: 'suspended' });
      const res = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send(validCreateBody());
      expect(res.status).toBe(403);
      expect(projectStore.calls.find((c) => c.method === 'createProject')).toBeUndefined();
    });

    it('rejects clients submitting proposals with 403', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const res = await request(app)
        .post(`/api/v1/projects/${project.id}/proposals`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send(validProposalBody());
      expect(res.status).toBe(403);
      expect(projectStore.calls.find((c) => c.method === 'submitProposal')).toBeUndefined();
    });
  });

  describe('POST /projects', () => {
    it('creates a project for an active client', async () => {
      const res = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send(validCreateBody());
      expect(res.status).toBe(201);
      expect(res.body.project).toMatchObject({ status: 'open' });
      expect(projectStore.calls.filter((c) => c.method === 'createProject')).toHaveLength(1);
    });

    it('rejects unknown fields with 400 (mass-assignment protection)', async () => {
      const res = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ ...validCreateBody(), client_id: aliceId, status: 'in_progress' });
      expect(res.status).toBe(400);
      expect(projectStore.calls.find((c) => c.method === 'createProject')).toBeUndefined();
    });

    it('rejects an inverted budget range with 400', async () => {
      const res = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ ...validCreateBody(), budget_min_cents: 500000, budget_max_cents: 100000 });
      expect(res.status).toBe(400);
    });

    it('rejects an invalid deadline format with 400', async () => {
      const res = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ ...validCreateBody(), deadline: 'June 2026' });
      expect(res.status).toBe(400);
    });

    it('rejects a too-short description with 400', async () => {
      const res = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ ...validCreateBody(), description: 'too short' });
      expect(res.status).toBe(400);
    });
  });

  describe('GET /projects', () => {
    it('lists only open projects with pagination totals', async () => {
      projectStore.projects.set('p1', projectFixture({ id: 'p1', client_id: aliceId, status: 'open', created_at: '2026-01-01T00:00:00.000Z' }));
      projectStore.projects.set('p2', projectFixture({ id: 'p2', client_id: aliceId, status: 'open', created_at: '2026-01-02T00:00:00.000Z' }));
      projectStore.projects.set('p3', projectFixture({ id: 'p3', client_id: aliceId, status: 'closed' }));
      const res = await request(app).get('/api/v1/projects');
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(2);
      expect(res.body.items.map((p: { id: string }) => p.id)).toEqual(['p2', 'p1']);
    });

    it('filters by search query, budget range and pagination', async () => {
      projectStore.projects.set('p1', projectFixture({
        id: 'p1',
        title: 'Build a React analytics dashboard',
        budget_min_cents: 100000,
        budget_max_cents: 200000
      }));
      projectStore.projects.set('p2', projectFixture({
        id: 'p2',
        title: 'Mobile app development',
        budget_min_cents: 900000,
        budget_max_cents: 1200000
      }));
      const search = await request(app).get('/api/v1/projects').query({ q: 'analytics dashboard' });
      expect(search.status).toBe(200);
      expect(search.body.total).toBe(1);
      expect(search.body.items[0].id).toBe('p1');

      const budget = await request(app).get('/api/v1/projects').query({ min_budget: 1000000 });
      expect(budget.body.total).toBe(1);
      expect(budget.body.items[0].id).toBe('p2');

      const page = await request(app).get('/api/v1/projects').query({ page: 2, page_size: 1 });
      expect(page.body.total).toBe(2);
      expect(page.body.items).toHaveLength(1);
    });
  });

  describe('GET /projects/:slug', () => {
    it('returns an open project publicly with owner flag for its client', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const anon = await request(app).get(`/api/v1/projects/${project.slug}`);
      expect(anon.status).toBe(200);
      expect(anon.body.is_owner).toBe(false);
      expect(anon.body.my_proposal).toBeNull();

      const owner = await request(app)
        .get(`/api/v1/projects/${project.slug}`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(owner.status).toBe(200);
      expect(owner.body.is_owner).toBe(true);
    });

    it('hides non-open projects from non-owners', async () => {
      const project = projectFixture({ client_id: aliceId, status: 'closed' });
      projectStore.projects.set(project.id, project);
      const res = await request(app).get(`/api/v1/projects/${project.slug}`);
      expect(res.status).toBe(404);

      const owner = await request(app)
        .get(`/api/v1/projects/${project.slug}`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(owner.status).toBe(200);
      expect(owner.body.project.status).toBe('closed');
    });

    it('returns 404 for an unknown slug', async () => {
      const res = await request(app).get('/api/v1/projects/nope');
      expect(res.status).toBe(404);
    });
  });

  describe('PATCH /projects/:id', () => {
    it('updates an own open project', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const res = await request(app)
        .patch(`/api/v1/projects/${project.id}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ budget_max_cents: 400000 });
      expect(res.status).toBe(200);
      expect(res.body.project.budget_max_cents).toBe(400000);
    });

    it('returns 403 for a freelancer role (only clients manage projects)', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const res = await request(app)
        .patch(`/api/v1/projects/${project.id}`)
        .set('Authorization', `Bearer ${carolToken}`)
        .send({ budget_max_cents: 400000 });
      expect(res.status).toBe(403);
    });

    it('returns 404 for another client project (IDOR protection)', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const res = await request(app)
        .patch(`/api/v1/projects/${project.id}`)
        .set('Authorization', `Bearer ${daveToken}`)
        .send({ budget_max_cents: 400000 });
      expect(res.status).toBe(404);
      expect(projectStore.calls.find((c) => c.method === 'updateProject')).toBeUndefined();
    });

    it('rejects a stale expected_updated_at with 409', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const res = await request(app)
        .patch(`/api/v1/projects/${project.id}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ budget_max_cents: 400000, expected_updated_at: '2020-01-01T00:00:00.000Z' });
      expect(res.status).toBe(409);
    });

    it('rejects unknown fields with 400', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const res = await request(app)
        .patch(`/api/v1/projects/${project.id}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ status: 'closed', slug: 'hacked' });
      expect(res.status).toBe(400);
    });
  });

  describe('POST /projects/:id/status', () => {
    it('closes and reopens an own project', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const close = await request(app)
        .post(`/api/v1/projects/${project.id}/status`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ status: 'closed' });
      expect(close.status).toBe(200);
      expect(close.body.project.status).toBe('closed');

      const reopen = await request(app)
        .post(`/api/v1/projects/${project.id}/status`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ status: 'open' });
      expect(reopen.status).toBe(200);
      expect(reopen.body.project.status).toBe('open');
    });

    it('rejects an invalid transition with 422', async () => {
      const project = projectFixture({ client_id: aliceId, status: 'cancelled' });
      projectStore.projects.set(project.id, project);
      const res = await request(app)
        .post(`/api/v1/projects/${project.id}/status`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ status: 'open' });
      expect(res.status).toBe(422);
    });

    it('returns 404 for a non-owner status change', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const res = await request(app)
        .post(`/api/v1/projects/${project.id}/status`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ status: 'closed' });
      expect(res.status).toBe(403);
    });
  });

  describe('proposals lifecycle', () => {
    let project: ReturnType<typeof projectFixture>;

    beforeEach(() => {
      project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
    });

    it('submits a proposal as a freelancer and surfaces it to the owner', async () => {
      const submit = await request(app)
        .post(`/api/v1/projects/${project.id}/proposals`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send(validProposalBody());
      expect(submit.status).toBe(201);
      expect(submit.body.proposal.status).toBe('pending');

      const proposals = await request(app)
        .get(`/api/v1/projects/${project.id}/proposals`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(proposals.status).toBe(200);
      expect(proposals.body.proposals).toHaveLength(1);
      expect(proposals.body.proposals[0].freelancer.id).toBe(bobId);
    });

    it('rejects a duplicate proposal from the same freelancer with 422', async () => {
      await request(app)
        .post(`/api/v1/projects/${project.id}/proposals`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send(validProposalBody());
      const res = await request(app)
        .post(`/api/v1/projects/${project.id}/proposals`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send(validProposalBody());
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('PROPOSAL_EXISTS');
    });

    it('rejects a short cover letter and non-positive bid with 400', async () => {
      const short = await request(app)
        .post(`/api/v1/projects/${project.id}/proposals`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ ...validProposalBody(), cover_letter: 'too short' });
      expect(short.status).toBe(400);

      const bid = await request(app)
        .post(`/api/v1/projects/${project.id}/proposals`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ ...validProposalBody(), bid_cents: 0 });
      expect(bid.status).toBe(400);
    });

    it('rejects proposals on closed projects with 422', async () => {
      project.status = 'closed';
      const res = await request(app)
        .post(`/api/v1/projects/${project.id}/proposals`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send(validProposalBody());
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('PROJECT_NOT_OPEN');
    });

    it('hides the proposal list from other freelancers', async () => {
      const res = await request(app)
        .get(`/api/v1/projects/${project.id}/proposals`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(res.status).toBe(403);
    });

    it('lets the freelancer withdraw a pending proposal', async () => {
      const proposal = proposalFixture({ project_id: project.id, freelancer_id: bobId });
      projectStore.proposals.set(proposal.id, proposal);
      const res = await request(app)
        .post(`/api/v1/proposals/${proposal.id}/withdraw`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(res.status).toBe(204);
      expect(projectStore.proposals.get(proposal.id)?.status).toBe('withdrawn');
    });

    it("returns 404 when withdrawing another freelancer's proposal", async () => {
      const proposal = proposalFixture({ project_id: project.id, freelancer_id: bobId });
      projectStore.proposals.set(proposal.id, proposal);
      const res = await request(app)
        .post(`/api/v1/proposals/${proposal.id}/withdraw`)
        .set('Authorization', `Bearer ${carolToken}`);
      expect(res.status).toBe(404);
      expect(projectStore.calls.find((c) => c.method === 'withdrawProposal')).toBeUndefined();
    });

    it('rejects withdrawing a non-pending proposal with 422', async () => {
      const proposal = proposalFixture({ project_id: project.id, freelancer_id: bobId, status: 'rejected' });
      projectStore.proposals.set(proposal.id, proposal);
      const res = await request(app)
        .post(`/api/v1/proposals/${proposal.id}/withdraw`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(res.status).toBe(422);
    });

    it('rejects a client rejecting proposals on other projects with 404', async () => {
      const proposal = proposalFixture({ project_id: project.id, freelancer_id: bobId });
      projectStore.proposals.set(proposal.id, proposal);
      const res = await request(app)
        .post(`/api/v1/proposals/${proposal.id}/reject`)
        .set('Authorization', `Bearer ${daveToken}`)
        .send();
      expect(res.status).toBe(404);
      expect(projectStore.calls.find((c) => c.method === 'rejectProposal')).toBeUndefined();
    });
  });

  describe('accept handoff', () => {
    it('accepts a proposal, rejects siblings and locks the project', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const bobProposal = proposalFixture({ project_id: project.id, freelancer_id: bobId, bid_cents: 150000, delivery_days: 10 });
      const carolProposal = proposalFixture({ project_id: project.id, freelancer_id: carolId, bid_cents: 200000 });
      projectStore.proposals.set(bobProposal.id, bobProposal);
      projectStore.proposals.set(carolProposal.id, carolProposal);

      const res = await request(app)
        .post(`/api/v1/proposals/${bobProposal.id}/accept`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ expected_updated_at: project.updated_at });
      expect(res.status).toBe(200);
      expect(res.body.result).toMatchObject({
        project_id: project.id,
        proposal_id: bobProposal.id,
        freelancer_id: bobId,
        bid_cents: 150000,
        delivery_days: 10,
        status: 'accepted'
      });
      expect(projectStore.projects.get(project.id)?.status).toBe('in_progress');
      expect(projectStore.projects.get(project.id)?.hired_freelancer_id).toBe(bobId);
      expect(projectStore.proposals.get(carolProposal.id)?.status).toBe('rejected');

      const patched = await request(app)
        .patch(`/api/v1/projects/${project.id}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ budget_max_cents: 999999 });
      expect(patched.status).toBe(422);
    });

    it("returns 404 when a non-owner client accepts another client's proposal", async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const proposal = proposalFixture({ project_id: project.id, freelancer_id: bobId });
      projectStore.proposals.set(proposal.id, proposal);
      const res = await request(app)
        .post(`/api/v1/proposals/${proposal.id}/accept`)
        .set('Authorization', `Bearer ${daveToken}`)
        .send();
      expect(res.status).toBe(404);
      expect(projectStore.calls.find((c) => c.method === 'acceptProposal')).toBeUndefined();
    });

    it('rejects accepting a non-pending proposal with 422', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const proposal = proposalFixture({ project_id: project.id, freelancer_id: bobId, status: 'withdrawn' });
      projectStore.proposals.set(proposal.id, proposal);
      const res = await request(app)
        .post(`/api/v1/proposals/${proposal.id}/accept`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send();
      expect(res.status).toBe(422);
    });

    it('rejects a stale expected_updated_at with 409', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      const proposal = proposalFixture({ project_id: project.id, freelancer_id: bobId });
      projectStore.proposals.set(proposal.id, proposal);
      const res = await request(app)
        .post(`/api/v1/proposals/${proposal.id}/accept`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ expected_updated_at: '2020-01-01T00:00:00.000Z' });
      expect(res.status).toBe(409);
    });

    it('lists the freelancer own proposals with project context', async () => {
      const project = projectFixture({ client_id: aliceId });
      projectStore.projects.set(project.id, project);
      projectStore.proposals.set('prop-1', proposalFixture({ id: 'prop-1', project_id: project.id, freelancer_id: bobId }));
      const res = await request(app)
        .get('/api/v1/me/proposals')
        .set('Authorization', `Bearer ${bobToken}`);
      expect(res.status).toBe(200);
      expect(res.body.proposals).toHaveLength(1);
      expect(res.body.proposals[0].project.slug).toBe(project.slug);
    });
  });

  describe('saved freelancers', () => {
    it('saves, lists and unsaves a freelancer', async () => {
      const save = await request(app)
        .post(`/api/v1/freelancers/${bobId}/save`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(save.status).toBe(204);

      const duplicate = await request(app)
        .post(`/api/v1/freelancers/${bobId}/save`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(duplicate.status).toBe(204);

      const list = await request(app)
        .get('/api/v1/me/saved/freelancers')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(list.status).toBe(200);
      expect(list.body.total).toBe(1);
      expect(list.body.items[0].id).toBe(bobId);

      const remove = await request(app)
        .delete(`/api/v1/freelancers/${bobId}/save`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(remove.status).toBe(204);

      const after = await request(app)
        .get('/api/v1/me/saved/freelancers')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(after.body.total).toBe(0);
    });

    it('rejects saving yourself with 422', async () => {
      const res = await request(app)
        .post(`/api/v1/freelancers/${bobId}/save`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(res.status).toBe(422);
    });

    it('rejects unauthenticated saves with 401', async () => {
      const res = await request(app).post(`/api/v1/freelancers/${bobId}/save`);
      expect(res.status).toBe(401);
    });
  });
});
