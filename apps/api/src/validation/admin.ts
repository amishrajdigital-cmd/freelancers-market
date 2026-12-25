import { z } from 'zod';

export const ADMIN_USER_ROLES = ['client', 'freelancer', 'admin'] as const;
export const ADMIN_USER_STATUSES = ['active', 'suspended', 'deactivated'] as const;

export const adminUserListQuerySchema = z
  .object({
    role: z.enum(ADMIN_USER_ROLES).optional(),
    status: z.enum(ADMIN_USER_STATUSES).optional(),
    q: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).max(100).default(1),
    page_size: z.coerce.number().int().min(1).max(48).default(24)
  })
  .strict();

export const adminUserUpdateSchema = z
  .object({
    role: z.enum(ADMIN_USER_ROLES).optional(),
    status: z.enum(ADMIN_USER_STATUSES).optional(),
    is_verified: z.boolean().optional()
  })
  .strict()
  .refine((value) =>
    value.role !== undefined || value.status !== undefined || value.is_verified !== undefined
  , { message: 'Provide at least one field to update' });

export const auditLogListQuerySchema = z
  .object({
    action: z.string().trim().max(100).optional(),
    entity_type: z.string().trim().max(50).optional(),
    page: z.coerce.number().int().min(1).max(100).default(1),
    page_size: z.coerce.number().int().min(1).max(48).default(24)
  })
  .strict();

export type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>;
export type AdminUserUpdateInput = z.infer<typeof adminUserUpdateSchema>;
export type AuditLogListQuery = z.infer<typeof auditLogListQuerySchema>;
