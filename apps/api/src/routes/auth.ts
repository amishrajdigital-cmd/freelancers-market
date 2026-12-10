import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../lib/errors';
import type { AuthApi } from '../services/auth';
import type { ProfileStore } from '../services/profiles';

export interface AuthDeps {
  authApi: AuthApi;
  profileStore: ProfileStore;
}

const registerSchema = z
  .object({
    email: z.string().email().max(254),
    password: z.string().min(8).max(72),
    full_name: z.string().trim().min(2).max(80),
    role: z.enum(['client', 'freelancer'])
  })
  .strict();

const loginSchema = z
  .object({
    email: z.string().email().max(254),
    password: z.string().min(1).max(72)
  })
  .strict();

const refreshSchema = z.object({ refresh_token: z.string().min(10).max(1024) }).strict();

const forgotSchema = z.object({ email: z.string().email().max(254) }).strict();

const resetSchema = z.object({ password: z.string().min(8).max(72) }).strict();

function sessionResponse(
  result: Awaited<ReturnType<AuthApi['register']>>,
  extra: Record<string, unknown> = {}
) {
  return {
    user: result.user,
    ...(result.session ? { session: result.session } : {}),
    ...extra
  };
}

export function createAuthRouter(deps: AuthDeps): Router {
  const router = Router();

  router.post('/register', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = registerSchema.parse(req.body);
      const result = await deps.authApi.register({
        email: input.email,
        password: input.password,
        fullName: input.full_name,
        role: input.role
      });
      res.status(201).json(
        sessionResponse(result, {
          message: result.email_confirmed
            ? 'Account created'
            : 'Account created — check your email to verify your address'
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = loginSchema.parse(req.body);
      const result = await deps.authApi.login(input);

      const profile = await deps.profileStore.getProfile(result.user.id);
      if (!profile) {
        throw new ApiError(404, 'PROFILE_NOT_FOUND', 'Profile not found for this user');
      }
      if (profile.status === 'suspended') {
        throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended');
      }
      if (profile.status === 'deactivated') {
        throw new ApiError(403, 'ACCOUNT_DEACTIVATED', 'This account has been deactivated');
      }

      res.status(200).json(sessionResponse(result, { role: profile.role }));
    } catch (err) {
      next(err);
    }
  });

  router.post('/refresh', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = refreshSchema.parse(req.body);
      const session = await deps.authApi.refreshSession(input.refresh_token);
      res.status(200).json({ session });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const header = req.headers.authorization;
      if (header?.startsWith('Bearer ')) {
        await deps.authApi.signOut(header.slice('Bearer '.length));
      }
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.post('/forgot-password', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = forgotSchema.parse(req.body);
      await deps.authApi.sendPasswordReset(input.email);
      res.status(200).json({
        message: 'If an account exists for this email, a reset link has been sent'
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reset-password', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = resetSchema.parse(req.body);
      const header = req.headers.authorization;
      if (!header?.startsWith('Bearer ')) {
        throw new ApiError(
          401,
          'UNAUTHENTICATED',
          'Use the token from your reset link as the bearer token'
        );
      }
      const user = await deps.authApi.verifyResetToken(header.slice('Bearer '.length));
      await deps.authApi.updatePassword(user.id, input.password);
      res.status(200).json({ message: 'Password updated' });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
