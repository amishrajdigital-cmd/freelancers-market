import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { ApiError, notFoundError } from '../lib/errors';
import type { AuthedRequest } from '../middleware/auth';
import {
  computeCompletion,
  requireProfile,
  type ProfileStore,
  type ProfileUpdate
} from '../services/profiles';

export interface ProfileDeps {
  profileStore: ProfileStore;
  requireAuth: RequestHandler;
  loadProfile: RequestHandler;
}

const updateProfileSchema = z
  .object({
    full_name: z.string().trim().min(2).max(80).optional(),
    headline: z.string().trim().max(120).optional(),
    bio: z.string().trim().max(2000).optional(),
    country: z.string().trim().max(60).optional(),
    city: z.string().trim().max(60).optional(),
    industry: z.string().trim().max(80).optional(),
    company_name: z.string().trim().max(120).optional(),
    company_description: z.string().trim().max(2000).optional(),
    website: z.string().url().max(300).optional(),
    hourly_rate_cents: z.number().int().min(0).max(1_000_000_00).optional(),
    experience_level: z.enum(['entry', 'intermediate', 'expert']).optional(),
    languages: z.array(z.string().trim().min(2).max(30)).max(10).optional(),
    availability: z.enum(['available', 'limited', 'unavailable']).optional()
  })
  .strict();

const skillsSchema = z
  .object({ skill_slugs: z.array(z.string().trim().min(1).max(60)).min(1).max(20) })
  .strict();

const educationSchema = z
  .object({
    school: z.string().trim().min(2).max(120),
    degree: z.string().trim().max(120).optional(),
    field_of_study: z.string().trim().max(120).optional(),
    start_year: z.number().int().min(1950).max(2100).optional(),
    end_year: z.number().int().min(1950).max(2100).optional()
  })
  .strict();

const portfolioSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().max(2000).optional(),
    project_url: z.string().url().max(300).optional(),
    image_path: z.string().trim().max(300).optional()
  })
  .strict();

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

function requireParam(value: string | undefined): string {
  if (!value) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Missing path parameter');
  }
  return value;
}

function handler(fn: (req: AuthedRequest, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(authed(req), res).catch(next);
  };
}

export function createProfileRouter(deps: ProfileDeps): Router {
  const router = Router();
  const store = deps.profileStore;

  router.get(
    '/me/profile',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      const profile = await requireProfile(store, userId);
      const [skills, education, portfolio] = await Promise.all([
        store.listSkills(userId),
        store.listEducation(userId),
        store.listPortfolio(userId)
      ]);
      res.status(200).json({
        profile: publicOwnView(profile),
        skills,
        education,
        portfolio,
        completion: computeCompletion(profile, { skills, education, portfolio })
      });
    })
  );

  router.put(
    '/me/profile',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      await requireProfile(store, userId);
      const patch = updateProfileSchema.parse(req.body) as ProfileUpdate;
      const updated = await store.updateProfile(userId, patch);
      const [skills, education, portfolio] = await Promise.all([
        store.listSkills(userId),
        store.listEducation(userId),
        store.listPortfolio(userId)
      ]);
      res.status(200).json({
        profile: publicOwnView(updated),
        completion: computeCompletion(updated, { skills, education, portfolio })
      });
    })
  );

  router.put(
    '/me/skills',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      const profile = await requireProfile(store, userId);
      if (profile.role !== 'freelancer') {
        throw new ApiError(403, 'FORBIDDEN', 'Only freelancer profiles have skills');
      }
      const input = skillsSchema.parse(req.body);
      const skills = await store.replaceSkills(userId, input.skill_slugs);
      res.status(200).json({ skills });
    })
  );

  router.get(
    '/me/education',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      res.status(200).json({ education: await store.listEducation(userId) });
    })
  );

  router.post(
    '/me/education',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      const input = educationSchema.parse(req.body);
      const created = await store.createEducation(userId, {
        school: input.school,
        degree: input.degree ?? null,
        field_of_study: input.field_of_study ?? null,
        start_year: input.start_year ?? null,
        end_year: input.end_year ?? null
      });
      res.status(201).json({ education: created });
    })
  );

  router.delete(
    '/me/education/:id',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      const deleted = await store.deleteEducation(userId, requireParam(req.params.id));
      if (!deleted) {
        throw notFoundError('Education entry not found');
      }
      res.status(204).send();
    })
  );

  router.get(
    '/me/portfolio',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      res.status(200).json({ portfolio: await store.listPortfolio(userId) });
    })
  );

  router.post(
    '/me/portfolio',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      const input = portfolioSchema.parse(req.body);
      const created = await store.createPortfolio(userId, {
        title: input.title,
        description: input.description ?? null,
        project_url: input.project_url ?? null,
        image_path: input.image_path ?? null
      });
      res.status(201).json({ item: created });
    })
  );

  router.delete(
    '/me/portfolio/:id',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      const deleted = await store.deletePortfolio(userId, requireParam(req.params.id));
      if (!deleted) {
        throw notFoundError('Portfolio item not found');
      }
      res.status(204).send();
    })
  );

  router.post(
    '/me/deactivate',
    deps.requireAuth,
    deps.loadProfile,
    handler(async (req, res) => {
      const userId = requireUserId(req);
      await store.setStatus(userId, 'deactivated');
      res.status(204).send();
    })
  );

  router.get(
    '/freelancers/:id',
    handler(async (req, res) => {
      const freelancerId = requireParam(req.params.id);
      const profile = await store.getProfile(freelancerId);
      if (!profile || profile.role !== 'freelancer' || profile.status !== 'active') {
        throw notFoundError('Freelancer not found');
      }
      const [skills, education, portfolio] = await Promise.all([
        store.listSkills(profile.id),
        store.listEducation(profile.id),
        store.listPortfolio(profile.id)
      ]);
      res.status(200).json({
        profile: {
          id: profile.id,
          full_name: profile.full_name,
          headline: profile.headline,
          bio: profile.bio,
          avatar_url: profile.avatar_url,
          country: profile.country,
          city: profile.city,
          hourly_rate_cents: profile.hourly_rate_cents,
          experience_level: profile.experience_level,
          languages: profile.languages,
          availability: profile.availability,
          is_verified: profile.is_verified,
          member_since: profile.created_at
        },
        skills,
        education,
        portfolio,
        completion: computeCompletion(profile, { skills, education, portfolio })
      });
    })
  );

  return router;
}

function publicOwnView(profile: Awaited<ReturnType<ProfileStore['getProfile']>>) {
  if (!profile) {
    throw notFoundError('Profile not found');
  }
  const { id, role, status, ...rest } = profile;
  void id;
  void status;
  return { role, ...rest };
}
