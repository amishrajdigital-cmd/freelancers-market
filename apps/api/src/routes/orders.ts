import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';

import { ApiError, forbiddenError, notFoundError } from '../lib/errors';
import type { AuthedRequest } from '../middleware/auth';
import type { OrderStore } from '../services/orders';
import {
  createDeliverableSchema,
  createOrderSchema,
  orderListQuerySchema,
  orderTransitionSchema
} from '../validation/orders';

export interface OrderDeps {
  orderStore: OrderStore;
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

function requireClient(req: Request): string {
  const userId = requireActiveUser(req);
  if (authed(req).profile?.role !== 'client') {
    throw forbiddenError('Only client accounts can place orders');
  }
  return userId;
}

function requireFreelancer(req: Request): string {
  const userId = requireActiveUser(req);
  if (authed(req).profile?.role !== 'freelancer') {
    throw forbiddenError('Only freelancer accounts can deliver work');
  }
  return userId;
}

function handler(fn: (req: AuthedRequest, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(authed(req), res).catch(next);
  };
}

function pagination(req: Request): { page: number; pageSize: number } {
  const url = new URL(req.url, 'http://localhost');
  const page = Number(url.searchParams.get('page') ?? '1');
  const pageSize = Number(url.searchParams.get('page_size') ?? '24');
  return {
    page: Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1,
    pageSize: Number.isFinite(pageSize) && pageSize >= 1 ? Math.min(Math.floor(pageSize), 48) : 24
  };
}

export function createOrderRouter(deps: OrderDeps): Router {
  const router = Router();

  router.post(
    '/orders',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const clientId = requireClient(req);
      const input = createOrderSchema.parse(req.body);
      const created = await deps.orderStore.createOrder(clientId, input);
      res.status(201).json({ order: created });
    })
  );

  router.get(
    '/me/orders',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const query = orderListQuerySchema.parse(req.query);
      const { page, pageSize } = pagination(req);
      const listQuery = { ...query, page, page_size: pageSize };
      res.status(200).json(await deps.orderStore.listOrdersForUser(userId, query.role, listQuery));
    })
  );

  router.get(
    '/orders/:id',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const order = await deps.orderStore.getOrderForUser(userId, req.params.id ?? '');
      if (!order) {
        throw notFoundError('Order not found');
      }
      res.status(200).json({ order });
    })
  );

  router.post(
    '/orders/:id/transition',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const orderId = req.params.id ?? '';
      const input = orderTransitionSchema.parse(req.body);
      const result = await deps.orderStore.transitionOrder(userId, orderId, input);
      res.status(200).json({ order: result });
    })
  );

  router.post(
    '/orders/:id/deliverables',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const freelancerId = requireFreelancer(req);
      const orderId = req.params.id ?? '';
      const input = createDeliverableSchema.parse(req.body);
      const created = await deps.orderStore.addDeliverable(freelancerId, orderId, input);
      res.status(201).json({ deliverable: created });
    })
  );

  return router;
}
