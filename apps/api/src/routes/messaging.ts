import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';

import { ApiError, forbiddenError, notFoundError } from '../lib/errors';
import type { AuthedRequest } from '../middleware/auth';
import type { MessagingStore } from '../services/messaging';
import {
  markNotificationsReadSchema,
  sendMessageSchema,
  startConversationSchema
} from '../validation/orders';

export interface MessagingDeps {
  messagingStore: MessagingStore;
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

export function createMessagingRouter(deps: MessagingDeps): Router {
  const router = Router();

  router.post(
    '/conversations',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const input = startConversationSchema.parse(req.body);
      const result = await deps.messagingStore.startConversation(userId, input.other_user_id);
      res.status(result.created ? 201 : 200).json({ conversation: result });
    })
  );

  router.get(
    '/me/conversations',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const { page, pageSize } = pagination(req);
      res.status(200).json(await deps.messagingStore.listConversations(userId, page, pageSize));
    })
  );

  router.get(
    '/conversations/:id/messages',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const { page, pageSize } = pagination(req);
      const result = await deps.messagingStore.listMessages(
        userId,
        req.params.id ?? '',
        page,
        pageSize
      );
      if (!result) {
        throw notFoundError('Conversation not found');
      }
      res.status(200).json(result);
    })
  );

  router.post(
    '/conversations/:id/messages',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const input = sendMessageSchema.parse(req.body);
      const created = await deps.messagingStore.sendMessage(userId, req.params.id ?? '', input.body);
      res.status(201).json({ message: created });
    })
  );

  router.get(
    '/me/notifications',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const { page, pageSize } = pagination(req);
      res.status(200).json(await deps.messagingStore.listNotifications(userId, page, pageSize));
    })
  );

  router.post(
    '/me/notifications/read',
    deps.requireAuth,
    deps.loadProfile,
    deps.writeLimiter,
    handler(async (req, res) => {
      const userId = requireActiveUser(req);
      const input = markNotificationsReadSchema.parse(req.body ?? {});
      const updated = await deps.messagingStore.markNotificationsRead(userId, input.ids);
      res.status(200).json({ updated });
    })
  );

  return router;
}
