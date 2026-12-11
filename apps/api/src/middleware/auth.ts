import type { NextFunction, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { unauthenticatedError, forbiddenError, ApiError } from '../lib/errors';

export type UserRole = 'client' | 'freelancer' | 'admin';

export interface AuthUser {
  id: string;
  email?: string;
}

export type TokenVerifier = (token: string) => Promise<AuthUser>;
export type ProfileRoleFetcher = (userId: string) => Promise<UserRole>;

export interface AuthedRequest extends Request {
  user?: AuthUser;
  profileRole?: UserRole;
}

export function supabaseTokenVerifier(client: SupabaseClient): TokenVerifier {
  return async (token) => {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) {
      throw unauthenticatedError('Invalid or expired session token');
    }
    return { id: data.user.id, email: data.user.email ?? undefined };
  };
}

export function supabaseProfileRoleFetcher(client: SupabaseClient): ProfileRoleFetcher {
  return async (userId) => {
    const { data, error } = await client
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single();
    if (error || !data) {
      throw new ApiError(404, 'PROFILE_NOT_FOUND', 'Profile not found for this user');
    }
    return data.role as UserRole;
  };
}

export function createRequireAuth(verifyToken: TokenVerifier) {
  return async function requireAuth(
    req: AuthedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next(unauthenticatedError('Missing bearer token'));
      return;
    }
    try {
      req.user = await verifyToken(header.slice('Bearer '.length));
      next();
    } catch (err) {
      if (err instanceof ApiError) {
        next(err);
        return;
      }
      next(unauthenticatedError('Invalid or expired session token'));
    }
  };
}

export function createLoadProfileRole(fetchRole: ProfileRoleFetcher) {
  return async function loadProfileRole(
    req: AuthedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    if (!req.user) {
      next(unauthenticatedError());
      return;
    }
    try {
      req.profileRole = await fetchRole(req.user.id);
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireRole(...roles: UserRole[]) {
  return function requireRoleMiddleware(
    req: AuthedRequest,
    _res: Response,
    next: NextFunction
  ): void {
    if (!req.user || !req.profileRole) {
      next(unauthenticatedError());
      return;
    }
    if (!roles.includes(req.profileRole)) {
      next(forbiddenError('Insufficient role for this operation'));
      return;
    }
    next();
  };
}
