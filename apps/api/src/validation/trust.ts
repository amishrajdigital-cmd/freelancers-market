import { z } from 'zod';

export const REVIEW_COMMENT_MAX = 2000;
export const DISPUTE_REASON_MIN = 10;
export const DISPUTE_REASON_MAX = 5000;
export const REPORT_REASON_MIN = 3;
export const REPORT_REASON_MAX = 500;
export const REPORT_DETAILS_MAX = 2000;

export const REPORT_ENTITY_TYPES = ['gig', 'project', 'review', 'user', 'message'] as const;
export const REPORT_STATUS_VALUES = ['open', 'reviewing', 'actioned', 'dismissed'] as const;

export const createReviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(REVIEW_COMMENT_MAX).optional()
  })
  .strict();

export const openDisputeSchema = z
  .object({
    reason: z.string().trim().min(DISPUTE_REASON_MIN).max(DISPUTE_REASON_MAX)
  })
  .strict();

export const addDisputeEvidenceSchema = z
  .object({
    file_path: z.string().trim().min(1).max(1024),
    note: z.string().trim().max(REVIEW_COMMENT_MAX).optional()
  })
  .strict();

export const createReportSchema = z
  .object({
    entity_type: z.enum(REPORT_ENTITY_TYPES),
    entity_id: z.string().uuid(),
    reason: z.string().trim().min(REPORT_REASON_MIN).max(REPORT_REASON_MAX),
    details: z.string().trim().max(REPORT_DETAILS_MAX).optional()
  })
  .strict();

export const reportListQuerySchema = z
  .object({
    status: z.enum(REPORT_STATUS_VALUES).optional(),
    page: z.coerce.number().int().min(1).max(100).default(1),
    page_size: z.coerce.number().int().min(1).max(48).default(24)
  })
  .strict();

export const disputeListQuerySchema = z
  .object({
    status: z.enum(['open', 'under_review', 'resolved', 'rejected']).optional(),
    page: z.coerce.number().int().min(1).max(100).default(1),
    page_size: z.coerce.number().int().min(1).max(48).default(24)
  })
  .strict();

export const moderateReportSchema = z
  .object({
    status: z.enum(['reviewing', 'actioned', 'dismissed'])
  })
  .strict();

export const resolveDisputeSchema = z
  .object({
    outcome: z.enum(['resolved', 'rejected']),
    resolution: z.string().trim().max(DISPUTE_REASON_MAX).optional()
  })
  .strict();

export const removeReviewSchema = z
  .object({
    reason: z.string().trim().max(500).optional()
  })
  .strict();

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type OpenDisputeInput = z.infer<typeof openDisputeSchema>;
export type AddDisputeEvidenceInput = z.infer<typeof addDisputeEvidenceSchema>;
export type CreateReportInput = z.infer<typeof createReportSchema>;
export type ReportListQuery = z.infer<typeof reportListQuerySchema>;
export type DisputeListQuery = z.infer<typeof disputeListQuerySchema>;
export type ModerateReportInput = z.infer<typeof moderateReportSchema>;
export type ResolveDisputeInput = z.infer<typeof resolveDisputeSchema>;
export type RemoveReviewInput = z.infer<typeof removeReviewSchema>;
