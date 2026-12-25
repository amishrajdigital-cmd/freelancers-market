import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';

import { ApiError, forbiddenError } from '../lib/errors';
import type { AuthedRequest } from '../middleware/auth';
import type { AdminStore } from '../services/admin';
import {
  adminUserListQuerySchema,
  adminUserUpdateSchema,
  auditLogListQuerySchema
} from '../validation/admin';

export interface AdminDeps {
  adminStore: AdminStore;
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

function requireAdmin(req: Request): string {
  const userId = requireUserId(req);
  const profile = authed(req).profile;
  if (profile?.status !== 'active') {
    throw forbiddenError('This account cannot perform this action');
  }
  if (profile.role !== 'admin') {
    throw forbiddenError('Only admin accounts can access this resource');
  }
  return userId;
}

function handler(fn: (req: AuthedRequest, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(authed(req), res).catch(next);
  };
}

export function createAdminRouter(deps: AdminDeps): Router {
  const router = Router();

  router.get(
    '/admin/users',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      requireAdmin(req);
      const query = adminUserListQuerySchema.parse(req.query);
      res.status(200).json(await deps.adminStore.listUsers(query));
    })
  );

  router.patch(
    '/admin/users/:id',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const adminId = requireAdmin(req);
      const input = adminUserUpdateSchema.parse(req.body);
      const user = await deps.adminStore.updateUser(adminId, req.params.id ?? '', input);
      res.status(200).json({ user });
    })
  );

  router.get(
    '/admin/metrics',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const adminId = requireAdmin(req);
      res.status(200).json(await deps.adminStore.getMetrics(adminId));
    })
  );

  router.get(
    '/admin/audit-logs',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      requireAdmin(req);
      const query = auditLogListQuerySchema.parse(req.query);
      res.status(200).json(await deps.adminStore.listAuditLogs(query));
    })
  );

  return router;
}
