import type { NextFunction, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { unauthenticatedError, forbiddenError, ApiError } from '../lib/errors';
import type { AccountStatus } from '../services/profiles';

export type UserRole = 'client' | 'freelancer' | 'admin';

export interface AuthUser {
  id: string;
  email?: string;
}

export interface ProfileContext {
  role: UserRole;
  status: AccountStatus;
}

export type TokenVerifier = (token: string) => Promise<AuthUser>;
export type ProfileFetcher = (userId: string) => Promise<ProfileContext | null>;

export interface AuthedRequest extends Request {
  user?: AuthUser;
  profile?: ProfileContext;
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

export function createLoadProfile(fetchProfile: ProfileFetcher) {
  return async function loadProfile(
    req: AuthedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    if (!req.user) {
      next(unauthenticatedError());
      return;
    }
    try {
      const profile = await fetchProfile(req.user.id);
      if (!profile) {
        next(new ApiError(404, 'PROFILE_NOT_FOUND', 'Profile not found for this user'));
        return;
      }
      if (profile.status === 'suspended') {
        next(forbiddenError('This account has been suspended'));
        req.profile = profile;
        return;
      }
      if (profile.status === 'deactivated') {
        next(new ApiError(403, 'ACCOUNT_DEACTIVATED', 'This account has been deactivated'));
        req.profile = profile;
        return;
      }
      req.profile = profile;
      req.profileRole = profile.role;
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
    if (!req.user || !req.profile) {
      next(unauthenticatedError());
      return;
    }
    if (!roles.includes(req.profile.role)) {
      next(forbiddenError('Insufficient role for this operation'));
      return;
    }
    next();
  };
}
