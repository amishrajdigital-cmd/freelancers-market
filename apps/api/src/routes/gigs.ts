import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { ApiError, notFoundError } from '../lib/errors';
import type { AuthedRequest } from '../middleware/auth';
import { forbiddenError } from '../lib/errors';
import type {
  GigRecord,
  GigStore
} from '../services/gigs';
import {
  createGigSchema,
  freelancerListQuerySchema,
  gigListQuerySchema,
  gigStatusSchema,
  packagesInputSchema,
  updateGigSchema
} from '../validation/gigs';

export interface GigDeps {
  gigStore: GigStore;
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

function requireFreelancer(req: Request): string {
  const userId = requireUserId(req);
  if (authed(req).profile?.role !== 'freelancer') {
    throw forbiddenError('Only freelancer accounts can manage listings');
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

export function createGigRouter(deps: GigDeps): Router {
  const router = Router();
  const store = deps.gigStore;

  router.get('/gigs', handler(async (req, res) => {
    const query = gigListQuerySchema.parse(req.query);
    res.status(200).json(await store.listGigs(query));
  }));

  router.get(
    '/gigs/:slug',
    deps.optionalAuth,
    handler(async (req, res) => {
    const result = await store.getGigBySlug(req.params.slug ?? '');
    if (!result) {
      throw notFoundError('Gig not found');
    }
    const viewer = authed(req).user?.id;
    const viewerIsAdmin = authed(req).profile?.role === 'admin';
    const isOwner = Boolean(viewer) && result.gig.freelancer_id === viewer;
    if (result.gig.status !== 'active' && !isOwner && !viewerIsAdmin) {
      throw notFoundError('Gig not found');
    }
      res.status(200).json({
        gig: {
          id: result.gig.id,
          title: result.gig.title,
          slug: result.gig.slug,
          description: result.gig.description,
          price_cents: result.gig.price_cents,
          delivery_days: result.gig.delivery_days,
          revisions: result.gig.revisions,
          cover_image_path: result.gig.cover_image_path,
          status: result.gig.status,
          avg_rating: result.gig.avg_rating,
          review_count: result.gig.review_count,
          category_id: result.gig.category_id,
          created_at: result.gig.created_at
        },
        packages: result.packages,
        freelancer_id: result.gig.freelancer_id,
        is_owner: isOwner
      });
    })
  );

  router.get('/categories', handler(async (_req, res) => {
    res.status(200).json({ categories: await store.listCategories() });
  }));

  router.get('/skills', handler(async (_req, res) => {
    res.status(200).json({ skills: await store.listSkills() });
  }));

  router.get('/freelancers', handler(async (req, res) => {
    const query = freelancerListQuerySchema.parse(req.query);
    res.status(200).json(await store.listFreelancers(query));
  }));

  router.post(
    '/gigs',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const freelancerId = requireFreelancer(req);
      const input = createGigSchema.parse(req.body);
      const created = await store.createGig(freelancerId, input);
      res.status(201).json({ gig: created });
    })
  );

  router.get(
    '/me/gigs',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const freelancerId = requireFreelancer(req);
      const page = Math.max(1, Number(req.query.page ?? 1) || 1);
      const pageSize = Math.min(48, Math.max(1, Number(req.query.page_size ?? 24) || 24));
      res.status(200).json(await store.listOwnGigs(freelancerId, page, pageSize));
    })
  );

  router.get(
    '/me/gigs/:id',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const ownerId = requireFreelancer(req);
      const result = await store.getOwnGig(ownerId, req.params.id ?? '');
      if (!result) {
        throw notFoundError('Gig not found');
      }
      res.status(200).json(result);
    })
  );

  router.patch(
    '/gigs/:id',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const ownerId = requireFreelancer(req);
      const gigId = req.params.id ?? '';
      const input = updateGigSchema.parse(req.body);
      const gig = await store.getGigById(gigId);
      if (!gig || gig.freelancer_id !== ownerId) {
        throw notFoundError('Gig not found');
      }
      const updated = await store.updateGig(ownerId, gigId, input);
      res.status(200).json({ gig: updated });
    })
  );

  router.post(
    '/gigs/:id/status',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const ownerId = requireFreelancer(req);
      const gigId = req.params.id ?? '';
      const input = gigStatusSchema.parse(req.body);
      const gig = await store.getGigById(gigId);
      if (!gig || gig.freelancer_id !== ownerId) {
        throw notFoundError('Gig not found');
      }
      const result = await store.setGigStatus(ownerId, gigId, input);
      res.status(200).json({ gig: result });
    })
  );

  router.put(
    '/gigs/:id/packages',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const ownerId = requireFreelancer(req);
      const gigId = req.params.id ?? '';
      const input = packagesInputSchema.parse(req.body);
      const gig = await store.getGigById(gigId);
      if (!gig || gig.freelancer_id !== ownerId) {
        throw notFoundError('Gig not found');
      }
      const result = await store.replacePackages(ownerId, gigId, input.packages);
      res.status(200).json({ gig: result });
    })
  );

  router.post(
    '/gigs/:id/save',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      await store.saveGig(userId, req.params.id ?? '');
      res.status(204).send();
    })
  );

  router.delete(
    '/gigs/:id/save',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      await store.unsaveGig(userId, req.params.id ?? '');
      res.status(204).send();
    })
  );

  router.get(
    '/me/saved/gigs',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      const page = Math.max(1, Number(req.query.page ?? 1) || 1);
      const pageSize = Math.min(48, Math.max(1, Number(req.query.page_size ?? 24) || 24));
      res.status(200).json(await store.listSavedGigs(userId, page, pageSize));
    })
  );

  return router;
}

export function gigOwnerView(gig: GigRecord): Record<string, unknown> {
  return { ...gig };
}
