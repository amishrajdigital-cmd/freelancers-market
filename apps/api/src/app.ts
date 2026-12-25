import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { ApiError } from './lib/errors';
import { logger } from './lib/logger';
import {
  createLoadProfile,
  createRequireAuth,
  supabaseTokenVerifier,
  type AuthedRequest,
  type ProfileFetcher,
  type TokenVerifier
} from './middleware/auth';
import { errorHandler } from './middleware/errorHandler';
import { notFoundHandler } from './middleware/notFound';
import { createAuthLimiter, createGeneralLimiter, createWriteLimiter } from './middleware/rateLimit';
import { requestLogger } from './middleware/requestLogger';
import { getSupabaseAdmin, getSupabaseAnon, isSupabaseConfigured } from './lib/supabase';
import { SupabaseAdminStore, type AdminStore } from './services/admin';
import { SupabaseAuthApi, type AuthApi } from './services/auth';
import { SupabaseGigStore, type GigStore } from './services/gigs';
import { SupabaseMessagingStore, type MessagingStore } from './services/messaging';
import { SupabaseOrderStore, type OrderStore } from './services/orders';
import { SupabaseProjectStore, type ProjectStore } from './services/projects';
import { SupabaseProfileStore, type ProfileStore } from './services/profiles';
import { createAdminRouter } from './routes/admin';
import { SupabaseTrustStore, type TrustStore } from './services/trust';
import { createAuthRouter } from './routes/auth';
import { createGigRouter } from './routes/gigs';
import { createMessagingRouter } from './routes/messaging';
import { createOrderRouter } from './routes/orders';
import { createProfileRouter } from './routes/profiles';
import { createProjectRouter } from './routes/projects';
import { createTrustRouter } from './routes/trust';
import { healthRouter } from './routes/health';

export interface AppOptions {
  adminStore?: AdminStore;
  verifyToken?: TokenVerifier;
  fetchProfile?: ProfileFetcher;
  authApi?: AuthApi;
  profileStore?: ProfileStore;
  gigStore?: GigStore;
  projectStore?: ProjectStore;
  orderStore?: OrderStore;
  messagingStore?: MessagingStore;
  trustStore?: TrustStore;
}

function defaultAdminStore(): AdminStore {
  if (isSupabaseConfigured()) {
    return new SupabaseAdminStore(getSupabaseAdmin());
  }
  return failClosedAdminStore();
}

function failClosedAdminStore(): AdminStore {
  const blocked = () =>
    new ApiError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase credentials are not configured on this environment'
    );
  const blockedRecord = async () => {
    throw blocked();
  };
  return {
    listUsers: blockedRecord,
    updateUser: blockedRecord,
    getMetrics: blockedRecord,
    listAuditLogs: blockedRecord
  };
}

function defaultAuthApi(): AuthApi {
  if (isSupabaseConfigured()) {
    return new SupabaseAuthApi(getSupabaseAnon(), getSupabaseAdmin());
  }
  return failClosedAuth();
}

function defaultProfileStore(): ProfileStore {
  if (isSupabaseConfigured()) {
    return new SupabaseProfileStore(getSupabaseAdmin());
  }
  return failClosedProfileStore();
}

function defaultGigStore(): GigStore {
  if (isSupabaseConfigured()) {
    return new SupabaseGigStore(getSupabaseAdmin());
  }
  return failClosedGigStore();
}

function defaultProjectStore(): ProjectStore {
  if (isSupabaseConfigured()) {
    return new SupabaseProjectStore(getSupabaseAdmin());
  }
  return failClosedProjectStore();
}

function defaultOrderStore(): OrderStore {
  if (isSupabaseConfigured()) {
    return new SupabaseOrderStore(getSupabaseAdmin());
  }
  return failClosedOrderStore();
}

function defaultMessagingStore(): MessagingStore {
  if (isSupabaseConfigured()) {
    return new SupabaseMessagingStore(getSupabaseAdmin());
  }
  return failClosedMessagingStore();
}

function defaultTrustStore(): TrustStore {
  if (isSupabaseConfigured()) {
    return new SupabaseTrustStore(getSupabaseAdmin());
  }
  return failClosedTrustStore();
}

function failClosedTrustStore(): TrustStore {
  const blocked = () =>
    new ApiError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase credentials are not configured on this environment'
    );
  const blockedRecord = async () => {
    throw blocked();
  };
  return {
    createReview: blockedRecord,
    listReviewsForOrder: blockedRecord,
    openDispute: blockedRecord,
    listDisputesForOrder: blockedRecord,
    addDisputeEvidence: blockedRecord,
    createReport: blockedRecord,
    listOwnReports: blockedRecord,
    listAdminReports: blockedRecord,
    moderateReport: blockedRecord,
    listAdminDisputes: blockedRecord,
    resolveDispute: blockedRecord,
    removeReview: blockedRecord
  };
}

function failClosedOrderStore(): OrderStore {
  const blocked = () =>
    new ApiError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase credentials are not configured on this environment'
    );
  const blockedRecord = async () => {
    throw blocked();
  };
  return {
    createOrder: blockedRecord,
    transitionOrder: blockedRecord,
    getOrderForUser: blockedRecord,
    listOrdersForUser: blockedRecord,
    addDeliverable: blockedRecord
  };
}

function failClosedMessagingStore(): MessagingStore {
  const blocked = () =>
    new ApiError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase credentials are not configured on this environment'
    );
  const blockedRecord = async () => {
    throw blocked();
  };
  return {
    startConversation: blockedRecord,
    listConversations: blockedRecord,
    listMessages: blockedRecord,
    sendMessage: blockedRecord,
    listNotifications: blockedRecord,
    markNotificationsRead: blockedRecord
  };
}

function failClosedProjectStore(): ProjectStore {
  const blocked = () =>
    new ApiError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase credentials are not configured on this environment'
    );
  const blockedRecord = async () => {
    throw blocked();
  };
  return {
    listProjects: blockedRecord,
    getProjectBySlug: blockedRecord,
    getProjectById: blockedRecord,
    getOwnProject: blockedRecord,
    listOwnProjects: blockedRecord,
    createProject: blockedRecord,
    updateProject: blockedRecord,
    setProjectStatus: blockedRecord,
    listProposals: blockedRecord,
    getProposalById: blockedRecord,
    getOwnProposalForProject: blockedRecord,
    submitProposal: blockedRecord,
    listOwnProposals: blockedRecord,
    withdrawProposal: async () => {
      throw blocked();
    },
    acceptProposal: blockedRecord,
    rejectProposal: async () => {
      throw blocked();
    },
    saveFreelancer: async () => {
      throw blocked();
    },
    unsaveFreelancer: async () => {
      throw blocked();
    },
    listSavedFreelancers: blockedRecord
  };
}

function failClosedGigStore(): GigStore {
  const blocked = () =>
    new ApiError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase credentials are not configured on this environment'
    );
  const blockedRecord = async () => {
    throw blocked();
  };
  return {
    listGigs: blockedRecord,
    getGigBySlug: blockedRecord,
    getGigById: blockedRecord,
    getOwnGig: blockedRecord,
    listOwnGigs: blockedRecord,
    createGig: blockedRecord,
    updateGig: blockedRecord,
    setGigStatus: blockedRecord,
    replacePackages: blockedRecord,
    saveGig: async () => {
      throw blocked();
    },
    unsaveGig: async () => {
      throw blocked();
    },
    listSavedGigs: blockedRecord,
    listCategories: blockedRecord,
    listSkills: blockedRecord,
    listFreelancers: blockedRecord
  };
}

function failClosedAuth(): AuthApi {
  const blocked = async () => {
    throw new ApiError(
      503,
      'AUTH_NOT_CONFIGURED',
      'Authentication is not configured on this environment'
    );
  };
  return {
    register: blocked,
    login: blocked,
    refreshSession: blocked,
    sendPasswordReset: async () => undefined,
    verifyResetToken: blocked,
    updatePassword: blocked,
    signOut: async () => undefined
  };
}

function failClosedProfileStore(): ProfileStore {
  const blocked = () =>
    new ApiError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase credentials are not configured on this environment'
    );
  const blockedRecord = async () => {
    throw blocked();
  };
  return {
    getProfile: blockedRecord,
    updateProfile: blockedRecord,
    setStatus: blockedRecord,
    listSkills: blockedRecord,
    replaceSkills: blockedRecord,
    listEducation: blockedRecord,
    createEducation: blockedRecord,
    deleteEducation: blockedRecord,
    listPortfolio: blockedRecord,
    createPortfolio: blockedRecord,
    deletePortfolio: blockedRecord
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

  const adminStore = options.adminStore ?? defaultAdminStore();
  const profileStore = options.profileStore ?? defaultProfileStore();
  const gigStore = options.gigStore ?? defaultGigStore();
  const projectStore = options.projectStore ?? defaultProjectStore();
  const orderStore = options.orderStore ?? defaultOrderStore();
  const messagingStore = options.messagingStore ?? defaultMessagingStore();
  const trustStore = options.trustStore ?? defaultTrustStore();
  const authApi = options.authApi ?? defaultAuthApi();

  const verifyToken: TokenVerifier =
    options.verifyToken ??
    (isSupabaseConfigured()
      ? supabaseTokenVerifier(getSupabaseAdmin())
      : async () => {
          throw new ApiError(
            503,
            'AUTH_NOT_CONFIGURED',
            'Authentication is not configured on this environment'
          );
        });

  const fetchProfile: ProfileFetcher =
    options.fetchProfile ??
    (async (userId) => {
      const profile = await profileStore.getProfile(userId);
      return profile ? { role: profile.role, status: profile.status } : null;
    });

  const requireAuth = createRequireAuth(verifyToken);
  const loadProfile = createLoadProfile(fetchProfile);
  const optionalAuth: RequestHandler = (req, _res, next) => {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      verifyToken(header.slice('Bearer '.length))
        .then((user) => {
          (req as AuthedRequest).user = user;
          next();
        })
        .catch(() => next());
      return;
    }
    next();
  };

  const generalLimiter = createGeneralLimiter();
  const authLimiter = createAuthLimiter();
  const writeLimiter = createWriteLimiter();

  app.use('/api/v1', generalLimiter);
  app.use('/api/v1', healthRouter);

  app.use('/api/v1/auth', authLimiter, createAuthRouter({ authApi, profileStore }));

  app.get('/api/v1/me', requireAuth, loadProfile, (req, res) => {
    const authed = req as AuthedRequest;
    res.status(200).json({
      user: authed.user,
      role: authed.profile?.role,
      status: authed.profile?.status
    });
  });

  app.use(
    '/api/v1',
    createProfileRouter({ profileStore, requireAuth, loadProfile })
  );

  app.use(
    '/api/v1',
    createGigRouter({ gigStore, requireAuth, loadProfile, writeLimiter, optionalAuth })
  );

  app.use(
    '/api/v1',
    createProjectRouter({ projectStore, requireAuth, loadProfile, writeLimiter, optionalAuth })
  );

  app.use(
    '/api/v1',
    createOrderRouter({ orderStore, requireAuth, loadProfile, writeLimiter })
  );

  app.use(
    '/api/v1',
    createMessagingRouter({ messagingStore, requireAuth, loadProfile, writeLimiter })
  );

  app.use(
    '/api/v1',
    createTrustRouter({ trustStore, requireAuth, loadProfile, writeLimiter })
  );
  app.use(
    '/api/v1',
    createAdminRouter({ adminStore, requireAuth, loadProfile, writeLimiter })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export { logger };
