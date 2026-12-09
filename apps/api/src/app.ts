import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { ApiError } from './lib/errors';
import { logger } from './lib/logger';
import {
  createLoadProfileRole,
  createRequireAuth,
  type ProfileRoleFetcher,
  type TokenVerifier
} from './middleware/auth';
import { errorHandler } from './middleware/errorHandler';
import { notFoundHandler } from './middleware/notFound';
import { createGeneralLimiter } from './middleware/rateLimit';
import { requestLogger } from './middleware/requestLogger';
import { getSupabaseAdmin, isSupabaseConfigured } from './lib/supabase';
import { supabaseProfileRoleFetcher, supabaseTokenVerifier } from './middleware/auth';
import { healthRouter } from './routes/health';
import { meHandler } from './routes/me';

export interface AppOptions {
  verifyToken?: TokenVerifier;
  fetchProfileRole?: ProfileRoleFetcher;
}

function defaultTokenVerifier(): TokenVerifier {
  if (isSupabaseConfigured()) {
    return supabaseTokenVerifier(getSupabaseAdmin());
  }
  return async () => {
    throw new ApiError(
      503,
      'AUTH_NOT_CONFIGURED',
      'Authentication is not configured on this environment'
    );
  };
}

function defaultProfileRoleFetcher(): ProfileRoleFetcher {
  if (isSupabaseConfigured()) {
    return supabaseProfileRoleFetcher(getSupabaseAdmin());
  }
  return async () => {
    throw new ApiError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase credentials are not configured on this environment'
    );
  };
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.CORS_ALLOWED_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      }
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(requestLogger);

  const limiter = createGeneralLimiter();
  app.use('/api/v1', limiter as unknown as RequestHandler);

  app.use('/api/v1', healthRouter);

  const requireAuth = createRequireAuth(options.verifyToken ?? defaultTokenVerifier());
  const loadProfileRole = createLoadProfileRole(
    options.fetchProfileRole ?? defaultProfileRoleFetcher()
  );

  app.get('/api/v1/me', requireAuth, loadProfileRole, meHandler);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export { logger };
