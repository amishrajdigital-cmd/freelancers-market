import { z } from 'zod';

export const ORDER_ACTION_VALUES = ['start', 'deliver', 'accept', 'cancel', 'dispute'] as const;
export type OrderAction = (typeof ORDER_ACTION_VALUES)[number];

export const DELIVERABLE_NOTE_MAX = 1000;
export const MESSAGE_BODY_MAX = 5000;

export const createOrderSchema = z
  .object({
    gig_id: z.string().uuid(),
    package_id: z.string().uuid()
  })
  .strict();

export const orderTransitionSchema = z
  .object({
    action: z.enum(ORDER_ACTION_VALUES),
    expected_updated_at: z.string().datetime().optional()
  })
  .strict();

export const createDeliverableSchema = z
  .object({
    file_path: z.string().trim().min(1).max(1024),
    note: z.string().trim().max(DELIVERABLE_NOTE_MAX).optional()
  })
  .strict();

export const orderListQuerySchema = z
  .object({
    role: z.enum(['client', 'freelancer']).default('client'),
    status: z
      .enum(['pending', 'in_progress', 'delivered', 'completed', 'disputed', 'cancelled'])
      .optional(),
    page: z.coerce.number().int().min(1).max(100).default(1),
    page_size: z.coerce.number().int().min(1).max(48).default(24)
  })
  .strict();

export const startConversationSchema = z
  .object({
    other_user_id: z.string().uuid()
  })
  .strict();

export const sendMessageSchema = z
  .object({
    body: z.string().trim().min(1).max(MESSAGE_BODY_MAX)
  })
  .strict();

export const markNotificationsReadSchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(100).optional()
  })
  .strict();

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type OrderTransitionInput = z.infer<typeof orderTransitionSchema>;
export type CreateDeliverableInput = z.infer<typeof createDeliverableSchema>;
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;
export type StartConversationInput = z.infer<typeof startConversationSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type MarkNotificationsReadInput = z.infer<typeof markNotificationsReadSchema>;
