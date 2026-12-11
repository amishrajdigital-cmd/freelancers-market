import { z } from 'zod';

export const GIG_TITLE_MIN = 8;
export const GIG_TITLE_MAX = 120;
export const GIG_DESCRIPTION_MIN = 50;
export const GIG_DESCRIPTION_MAX = 10000;
export const MAX_SKILLS_PER_GIG = 10;
export const MAX_PAGE_SIZE = 48;
export const MAX_PAGE = 100;

export const packageInputSchema = z
  .object({
    tier: z.enum(['basic', 'standard', 'premium']),
    name: z.string().trim().min(3).max(80),
    description: z.string().trim().min(10).max(1000),
    price_cents: z.number().int().min(1).max(100_000_000),
    delivery_days: z.number().int().min(1).max(365),
    revisions: z.number().int().min(0).max(20).default(1),
    features: z.array(z.string().trim().min(1).max(80)).max(10).default([])
  })
  .strict();

export const packagesArraySchema = z
  .array(packageInputSchema)
  .min(1)
  .max(3)
  .superRefine((packages, ctx) => {
    const tiers = packages.map((p) => p.tier);
    if (!tiers.includes('basic')) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A basic package is required' });
    }
    if (new Set(tiers).size !== tiers.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Package tiers must be unique' });
    }
  });

export const packagesInputSchema = z.object({ packages: packagesArraySchema }).strict();

export const createGigSchema = z
  .object({
    title: z.string().trim().min(GIG_TITLE_MIN).max(GIG_TITLE_MAX),
    description: z.string().trim().min(GIG_DESCRIPTION_MIN).max(GIG_DESCRIPTION_MAX),
    category_id: z.string().uuid().optional(),
    skill_ids: z.array(z.string().uuid()).max(MAX_SKILLS_PER_GIG).optional(),
    cover_image_path: z.string().trim().max(300).optional(),
    status: z.enum(['draft', 'active']).default('draft'),
    packages: packagesArraySchema
  })
  .strict();

export const updateGigSchema = z
  .object({
    title: z.string().trim().min(GIG_TITLE_MIN).max(GIG_TITLE_MAX).optional(),
    description: z.string().trim().min(GIG_DESCRIPTION_MIN).max(GIG_DESCRIPTION_MAX).optional(),
    category_id: z.string().uuid().nullable().optional(),
    delivery_days: z.number().int().min(1).max(365).optional(),
    revisions: z.number().int().min(0).max(20).optional(),
    cover_image_path: z.string().trim().max(300).nullable().optional(),
    skill_ids: z.array(z.string().uuid()).max(MAX_SKILLS_PER_GIG).optional(),
    expected_updated_at: z.string().datetime().optional()
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'No fields to update' });

export const gigStatusSchema = z
  .object({
    status: z.enum(['active', 'paused', 'removed']),
    expected_updated_at: z.string().datetime().optional()
  })
  .strict();

export const gigListQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(120).optional(),
    category: z.string().trim().min(1).max(80).optional(),
    skill: z.string().trim().min(1).max(80).optional(),
    min_price: z.coerce.number().int().min(0).optional(),
    max_price: z.coerce.number().int().min(0).optional(),
    min_rating: z.coerce.number().min(1).max(5).optional(),
    delivery_days: z.coerce.number().int().min(1).max(365).optional(),
    sort: z.enum(['relevance', 'newest', 'price_asc', 'price_desc', 'rating']).default('rating'),
    page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
    page_size: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(24)
  })
  .strict();

export const freelancerListQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(120).optional(),
    skill: z.string().trim().min(1).max(80).optional(),
    page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
    page_size: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(24)
  })
  .strict();

export type GigPackageInput = z.infer<typeof packageInputSchema>;
export type CreateGigInput = z.infer<typeof createGigSchema>;
export type UpdateGigInput = z.infer<typeof updateGigSchema>;
export type GigStatusInput = z.infer<typeof gigStatusSchema>;
export type GigListQuery = z.infer<typeof gigListQuerySchema>;
export type FreelancerListQuery = z.infer<typeof freelancerListQuerySchema>;
