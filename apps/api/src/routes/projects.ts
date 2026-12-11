import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';

import { ApiError, forbiddenError, notFoundError } from '../lib/errors';
import type { AuthedRequest } from '../middleware/auth';
import type { ProjectStore } from '../services/projects';
import {
  createProjectSchema,
  projectListQuerySchema,
  projectStatusSchema,
  submitProposalSchema,
  updateProjectSchema
} from '../validation/projects';

export interface ProjectDeps {
  projectStore: ProjectStore;
  requireAuth: RequestHandler;
  loadProfile: RequestHandler;
  writeLimiter: RequestHandler;
  optionalAuth: RequestHandler;
}

function authed(req: Request): AuthedRequest {
  return req as AuthedRequest;
}

function requireUserId(req: Request): string {
  const user = authed(req).user;
  if (!user) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication required');
  }
  return user.id;
}

function requireClient(req: Request): string {
  const userId = requireUserId(req);
  if (authed(req).profile?.role !== 'client') {
    throw forbiddenError('Only client accounts can manage projects');
  }
  if (authed(req).profile?.status !== 'active') {
    throw forbiddenError('This account cannot perform this action');
  }
  return userId;
}

function requireFreelancer(req: Request): string {
  const userId = requireUserId(req);
  if (authed(req).profile?.role !== 'freelancer') {
    throw forbiddenError('Only freelancer accounts can submit proposals');
  }
  if (authed(req).profile?.status !== 'active') {
    throw forbiddenError('This account cannot perform this action');
  }
  return userId;
}

function handler(fn: (req: AuthedRequest, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(authed(req), res).catch(next);
  };
}

function pagination(req: Request): { page: number; pageSize: number } {
  return {
    page: Math.max(1, Number(req.query.page ?? 1) || 1),
    pageSize: Math.min(48, Math.max(1, Number(req.query.page_size ?? 24) || 24))
  };
}

export function createProjectRouter(deps: ProjectDeps): Router {
  const router = Router();
  const store = deps.projectStore;

  router.get('/projects', handler(async (req, res) => {
    const query = projectListQuerySchema.parse(req.query);
    res.status(200).json(await store.listProjects(query));
  }));

  router.get(
    '/projects/:slug',
    deps.optionalAuth,
    handler(async (req, res) => {
      const result = await store.getProjectBySlug(req.params.slug ?? '');
      if (!result) {
        throw notFoundError('Project not found');
      }
      const viewer = authed(req).user?.id;
      const viewerIsAdmin = authed(req).profile?.role === 'admin';
      const isOwner = Boolean(viewer) && result.project.client_id === viewer;
      if (result.project.status !== 'open' && !isOwner && !viewerIsAdmin) {
        throw notFoundError('Project not found');
      }
      let myProposal = null;
      if (viewer && !isOwner && authed(req).profile?.role === 'freelancer') {
        myProposal = await store.getOwnProposalForProject(viewer, result.project.id);
      }
      res.status(200).json({
        project: {
          id: result.project.id,
          title: result.project.title,
          slug: result.project.slug,
          description: result.project.description,
          budget_min_cents: result.project.budget_min_cents,
          budget_max_cents: result.project.budget_max_cents,
          deadline: result.project.deadline,
          status: result.project.status,
          category_id: result.project.category_id,
          hired_freelancer_id: result.project.hired_freelancer_id,
          hired_at: result.project.hired_at,
          created_at: result.project.created_at
        },
        category: result.category,
        skills: result.skills,
        client_id: result.project.client_id,
        is_owner: isOwner,
        my_proposal: myProposal
      });
    })
  );

  router.post(
    '/projects',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const clientId = requireClient(req);
      const input = createProjectSchema.parse(req.body);
      const created = await store.createProject(clientId, input);
      res.status(201).json({ project: created });
    })
  );

  router.get(
    '/me/projects',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const clientId = requireClient(req);
      const { page, pageSize } = pagination(req);
      res.status(200).json(await store.listOwnProjects(clientId, page, pageSize));
    })
  );

  router.patch(
    '/projects/:id',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const ownerId = requireClient(req);
      const projectId = req.params.id ?? '';
      const input = updateProjectSchema.parse(req.body);
      const existing = await store.getProjectById(projectId);
      if (!existing || existing.project.client_id !== ownerId) {
        throw notFoundError('Project not found');
      }
      const updated = await store.updateProject(ownerId, projectId, input);
      res.status(200).json({ project: updated });
    })
  );

  router.post(
    '/projects/:id/status',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const ownerId = requireClient(req);
      const projectId = req.params.id ?? '';
      const input = projectStatusSchema.parse(req.body);
      const existing = await store.getProjectById(projectId);
      if (!existing || existing.project.client_id !== ownerId) {
        throw notFoundError('Project not found');
      }
      const updated = await store.setProjectStatus(ownerId, projectId, input);
      res.status(200).json({ project: updated });
    })
  );

  router.get(
    '/projects/:id/proposals',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const ownerId = requireClient(req);
      const projectId = req.params.id ?? '';
      const existing = await store.getProjectById(projectId);
      if (!existing || existing.project.client_id !== ownerId) {
        throw notFoundError('Project not found');
      }
      res.status(200).json({ proposals: await store.listProposals(projectId) });
    })
  );

  router.post(
    '/projects/:id/proposals',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const freelancerId = requireFreelancer(req);
      const projectId = req.params.id ?? '';
      const input = submitProposalSchema.parse(req.body);
      const created = await store.submitProposal(freelancerId, projectId, input);
      res.status(201).json({ proposal: created });
    })
  );

  router.get(
    '/me/proposals',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const freelancerId = requireFreelancer(req);
      res.status(200).json({ proposals: await store.listOwnProposals(freelancerId) });
    })
  );

  router.post(
    '/proposals/:id/withdraw',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const freelancerId = requireFreelancer(req);
      const proposalId = req.params.id ?? '';
      const proposal = await store.getProposalById(proposalId);
      if (!proposal || proposal.freelancer_id !== freelancerId) {
        throw notFoundError('Proposal not found');
      }
      await store.withdrawProposal(freelancerId, proposalId);
      res.status(204).send();
    })
  );

  router.post(
    '/proposals/:id/accept',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const clientId = requireClient(req);
      const proposalId = req.params.id ?? '';
      const proposal = await store.getProposalById(proposalId);
      if (!proposal) {
        throw notFoundError('Proposal not found');
      }
      const project = await store.getProjectById(proposal.project_id);
      if (!project || project.project.client_id !== clientId) {
        throw notFoundError('Proposal not found');
      }
      const body = (req.body ?? {}) as { expected_updated_at?: unknown };
      const expected =
        typeof body.expected_updated_at === 'string' ? body.expected_updated_at : undefined;
      const result = await store.acceptProposal(clientId, proposalId, expected);
      res.status(200).json({ result });
    })
  );

  router.post(
    '/proposals/:id/reject',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const clientId = requireClient(req);
      const proposalId = req.params.id ?? '';
      const proposal = await store.getProposalById(proposalId);
      if (!proposal) {
        throw notFoundError('Proposal not found');
      }
      const project = await store.getProjectById(proposal.project_id);
      if (!project || project.project.client_id !== clientId) {
        throw notFoundError('Proposal not found');
      }
      await store.rejectProposal(clientId, proposalId);
      res.status(204).send();
    })
  );

  router.post(
    '/freelancers/:id/save',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      await store.saveFreelancer(userId, req.params.id ?? '');
      res.status(204).send();
    })
  );

  router.delete(
    '/freelancers/:id/save',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      await store.unsaveFreelancer(userId, req.params.id ?? '');
      res.status(204).send();
    })
  );

  router.get(
    '/me/saved/freelancers',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      const { page, pageSize } = pagination(req);
      res.status(200).json(await store.listSavedFreelancers(userId, page, pageSize));
    })
  );

  return router;
}
