import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';

import { ApiError, forbiddenError, notFoundError } from '../lib/errors';
import type { AuthedRequest } from '../middleware/auth';
import type { TrustStore } from '../services/trust';
import {
  addDisputeEvidenceSchema,
  createReportSchema,
  createReviewSchema,
  disputeListQuerySchema,
  moderateReportSchema,
  openDisputeSchema,
  removeReviewSchema,
  reportListQuerySchema,
  resolveDisputeSchema
} from '../validation/trust';

export interface TrustDeps {
  trustStore: TrustStore;
  requireAuth: RequestHandler;
  loadProfile: RequestHandler;
  writeLimiter: RequestHandler;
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

function requireActiveUser(req: Request): string {
  const userId = requireUserId(req);
  if (authed(req).profile?.status !== 'active') {
    throw forbiddenError('This account cannot perform this action');
  }
  return userId;
}

function requireAdmin(req: Request): string {
  const userId = requireActiveUser(req);
  if (authed(req).profile?.role !== 'admin') {
    throw forbiddenError('Only admin accounts can moderate trust & safety');
  }
  return userId;
}

function handler(fn: (req: AuthedRequest, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(authed(req), res).catch(next);
  };
}

export function createTrustRouter(deps: TrustDeps): Router {
  const router = Router();

  router.post(
    '/orders/:id/reviews',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const input = createReviewSchema.parse(req.body);
      const review = await deps.trustStore.createReview(userId, req.params.id ?? '', input);
      res.status(201).json({ review });
    })
  );

  router.get(
    '/orders/:id/reviews',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const reviews = await deps.trustStore.listReviewsForOrder(userId, req.params.id ?? '');
      if (!reviews) {
        throw notFoundError('Order not found');
      }
      res.status(200).json({ items: reviews, total: reviews.length });
    })
  );

  router.post(
    '/orders/:id/disputes',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const input = openDisputeSchema.parse(req.body);
      const dispute = await deps.trustStore.openDispute(userId, req.params.id ?? '', input);
      res.status(201).json({ dispute });
    })
  );

  router.get(
    '/orders/:id/disputes',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const disputes = await deps.trustStore.listDisputesForOrder(userId, req.params.id ?? '');
      if (!disputes) {
        throw notFoundError('Order not found');
      }
      res.status(200).json({ items: disputes, total: disputes.length });
    })
  );

  router.post(
    '/disputes/:id/evidence',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const input = addDisputeEvidenceSchema.parse(req.body);
      const evidence = await deps.trustStore.addDisputeEvidence(userId, req.params.id ?? '', input);
      res.status(201).json({ evidence });
    })
  );

  router.post(
    '/reports',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const input = createReportSchema.parse(req.body);
      const report = await deps.trustStore.createReport(userId, input);
      res.status(201).json({ report });
    })
  );

  router.get(
    '/me/reports',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const query = reportListQuerySchema.parse(req.query);
      res.status(200).json(await deps.trustStore.listOwnReports(userId, query));
    })
  );

  router.get(
    '/admin/reports',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      requireAdmin(req);
      const query = reportListQuerySchema.parse(req.query);
      res.status(200).json(await deps.trustStore.listAdminReports(query));
    })
  );

  router.post(
    '/admin/reports/:id/moderate',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const adminId = requireAdmin(req);
      const input = moderateReportSchema.parse(req.body);
      const report = await deps.trustStore.moderateReport(adminId, req.params.id ?? '', input);
      res.status(200).json({ report });
    })
  );

  router.get(
    '/admin/disputes',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      requireAdmin(req);
      const query = disputeListQuerySchema.parse(req.query);
      res.status(200).json(await deps.trustStore.listAdminDisputes(query));
    })
  );

  router.post(
    '/admin/disputes/:id/resolve',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const adminId = requireAdmin(req);
      const input = resolveDisputeSchema.parse(req.body);
      const dispute = await deps.trustStore.resolveDispute(adminId, req.params.id ?? '', input);
      res.status(200).json({ dispute });
    })
  );

  router.post(
    '/admin/reviews/:id/remove',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const adminId = requireAdmin(req);
      const input = removeReviewSchema.parse(req.body);
      const removed = await deps.trustStore.removeReview(adminId, req.params.id ?? '', input);
      res.status(200).json({ removed: true, ...removed });
    })
  );

  return router;
}
