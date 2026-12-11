import { z } from 'zod';

export const PROJECT_TITLE_MIN = 8;
export const PROJECT_TITLE_MAX = 120;
export const PROJECT_DESCRIPTION_MIN = 50;
export const PROJECT_DESCRIPTION_MAX = 10000;
export const MAX_SKILLS_PER_PROJECT = 10;
export const COVER_LETTER_MIN = 50;
export const COVER_LETTER_MAX = 5000;

export const createProjectSchema = z
  .object({
    title: z.string().trim().min(PROJECT_TITLE_MIN).max(PROJECT_TITLE_MAX),
    description: z.string().trim().min(PROJECT_DESCRIPTION_MIN).max(PROJECT_DESCRIPTION_MAX),
    category_id: z.string().uuid().optional(),
    skill_ids: z.array(z.string().uuid()).max(MAX_SKILLS_PER_PROJECT).optional(),
    budget_min_cents: z.number().int().min(0).max(2_000_000_000).optional(),
    budget_max_cents: z.number().int().min(0).max(2_000_000_000).optional(),
    deadline: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Deadline must be a date (YYYY-MM-DD)')
      .optional(),
    status: z.enum(['open', 'closed']).default('open')
  })
  .strict()
  .refine(
    (value) =>
      value.budget_min_cents === undefined ||
      value.budget_max_cents === undefined ||
      value.budget_max_cents >= value.budget_min_cents,
    { message: 'Budget maximum must be greater than or equal to the minimum' }
  );

export const updateProjectSchema = z
  .object({
    title: z.string().trim().min(PROJECT_TITLE_MIN).max(PROJECT_TITLE_MAX).optional(),
    description: z
      .string()
      .trim()
      .min(PROJECT_DESCRIPTION_MIN)
      .max(PROJECT_DESCRIPTION_MAX)
      .optional(),
    category_id: z.string().uuid().nullable().optional(),
    budget_min_cents: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
    budget_max_cents: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
    deadline: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Deadline must be a date (YYYY-MM-DD)')
      .nullable()
      .optional(),
    skill_ids: z.array(z.string().uuid()).max(MAX_SKILLS_PER_PROJECT).optional(),
    expected_updated_at: z.string().datetime().optional()
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'No fields to update' });

export const projectStatusSchema = z
  .object({
    status: z.enum(['open', 'closed', 'cancelled']),
    expected_updated_at: z.string().datetime().optional()
  })
  .strict();

export const submitProposalSchema = z
  .object({
    cover_letter: z.string().trim().min(COVER_LETTER_MIN).max(COVER_LETTER_MAX),
    bid_cents: z.number().int().min(1).max(2_000_000_000),
    delivery_days: z.number().int().min(1).max(365).default(7)
  })
  .strict();

export const projectListQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(120).optional(),
    category: z.string().trim().min(1).max(80).optional(),
    skill: z.string().trim().min(1).max(80).optional(),
    min_budget: z.coerce.number().int().min(0).optional(),
    max_budget: z.coerce.number().int().min(0).optional(),
    sort: z.enum(['relevance', 'newest', 'budget_asc', 'budget_desc']).default('newest'),
    page: z.coerce.number().int().min(1).max(100).default(1),
    page_size: z.coerce.number().int().min(1).max(48).default(24)
  })
  .strict();

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type ProjectStatusInput = z.infer<typeof projectStatusSchema>;
export type SubmitProposalInput = z.infer<typeof submitProposalSchema>;
export type ProjectListQuery = z.infer<typeof projectListQuerySchema>;
