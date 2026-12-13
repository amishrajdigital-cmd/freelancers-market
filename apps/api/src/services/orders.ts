import type { SupabaseClient } from '@supabase/supabase-js';

import { ApiError } from '../lib/errors';
import type {
  CreateDeliverableInput,
  CreateOrderInput,
  OrderAction,
  OrderListQuery,
  OrderTransitionInput
} from '../validation/orders';
import type { Paginated } from './gigs';

export type OrderStatus = 'pending' | 'in_progress' | 'delivered' | 'completed' | 'disputed' | 'cancelled';

export interface OrderRecord {
  id: string;
  gig_id: string;
  client_id: string;
  freelancer_id: string;
  amount_cents: number;
  platform_fee_cents: number;
  status: OrderStatus;
  started_at: string | null;
  delivered_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderListItem extends OrderRecord {
  gig: {
    id: string;
    title: string;
    slug: string;
  };
  counterparty: {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
  };
}

export interface OrderDetail extends OrderRecord {
  gig: {
    id: string;
    title: string;
    slug: string;
  };
  deliverables: DeliverableRecord[];
}

export interface DeliverableRecord {
  id: string;
  order_id: string;
  file_path: string;
  note: string | null;
  delivered_at: string;
}

export interface OrderCreateResult {
  id: string;
  gig_id: string;
  freelancer_id: string;
  amount_cents: number;
  platform_fee_cents: number;
  status: OrderStatus;
}

export interface OrderTransitionResult {
  id: string;
  status: OrderStatus;
  updated_at: string;
}

/**
 * Maps PostgreSQL errors raised by the privileged RPCs to HTTP responses.
 * The RPC message codes are the contract documented in migration 0010.
 */
export function mapOrderRpcError(error: { message?: string; code?: string }): ApiError {
  const message = error.message ?? '';
  if (message.includes('ORDER_NOT_FOUND')) {
    return new ApiError(404, 'NOT_FOUND', 'Order not found');
  }
  if (message.includes('GIG_NOT_FOUND')) {
    return new ApiError(404, 'NOT_FOUND', 'Gig not found');
  }
  if (message.includes('PACKAGE_NOT_FOUND')) {
    return new ApiError(404, 'NOT_FOUND', 'Package not found');
  }
  if (message.includes('FORBIDDEN')) {
    return new ApiError(403, 'FORBIDDEN', 'You do not have access to this resource');
  }
  if (message.includes('CONCURRENT_UPDATE')) {
    return new ApiError(409, 'CONCURRENT_UPDATE', 'The order changed since you loaded it');
  }
  if (message.includes('GIG_NOT_ACTIVE')) {
    return new ApiError(422, 'GIG_NOT_ACTIVE', 'This gig is not accepting orders');
  }
  if (message.includes('INVALID_TRANSITION')) {
    return new ApiError(422, 'INVALID_TRANSITION', message.replace(/^INVALID_TRANSITION:\s*/, ''));
  }
  if (message.includes('VALIDATION') || error.code === '23514') {
    return new ApiError(422, 'VALIDATION_ERROR', message.replace(/^VALIDATION:\s*/, ''));
  }
  return new ApiError(500, 'ORDER_RPC_ERROR', 'The operation could not be completed');
}

const ORDER_COLUMNS = `
  id, gig_id, client_id, freelancer_id, amount_cents, platform_fee_cents,
  status, started_at, delivered_at, completed_at, cancelled_at, created_at, updated_at
`;

export interface OrderStore {
  createOrder(clientId: string, input: CreateOrderInput): Promise<OrderCreateResult>;
  transitionOrder(
    actorId: string,
    orderId: string,
    input: OrderTransitionInput
  ): Promise<OrderTransitionResult>;
  getOrderForUser(userId: string, orderId: string): Promise<OrderDetail | null>;
  listOrdersForUser(
    userId: string,
    role: 'client' | 'freelancer',
    query: OrderListQuery
  ): Promise<Paginated<OrderListItem>>;
  addDeliverable(
    freelancerId: string,
    orderId: string,
    input: CreateDeliverableInput
  ): Promise<DeliverableRecord>;
}

export class SupabaseOrderStore implements OrderStore {
  constructor(private readonly admin: SupabaseClient) {}

  async createOrder(clientId: string, input: CreateOrderInput): Promise<OrderCreateResult> {
    const { data, error } = await this.admin.rpc('create_order', {
      p_client: clientId,
      p_gig_id: input.gig_id,
      p_package_id: input.package_id
    });
    if (error) {
      throw mapOrderRpcError(error);
    }
    return data as OrderCreateResult;
  }

  async transitionOrder(
    actorId: string,
    orderId: string,
    input: OrderTransitionInput
  ): Promise<OrderTransitionResult> {
    const { data, error } = await this.admin.rpc('transition_order', {
      p_actor: actorId,
      p_order_id: orderId,
      p_action: input.action satisfies OrderAction,
      p_expected_updated_at: input.expected_updated_at ?? null
    });
    if (error) {
      throw mapOrderRpcError(error);
    }
    const result = data as OrderRecord;
    return { id: result.id, status: result.status, updated_at: result.updated_at };
  }

  async getOrderForUser(userId: string, orderId: string): Promise<OrderDetail | null> {
    const { data, error } = await this.admin
      .from('orders')
      .select(
        `${ORDER_COLUMNS.trim()}, gigs ( id, title, slug ), order_deliverables ( id, order_id, file_path, note, delivered_at )`
      )
      .eq('id', orderId)
      .or(`client_id.eq.${userId},freelancer_id.eq.${userId}`)
      .maybeSingle();
    if (error) {
      throw mapOrderRpcError(error);
    }
    if (!data) {
      return null;
    }
    const row = data as unknown as Record<string, unknown>;
    const gig = row.gigs as { id: string; title: string; slug: string } | null;
    return {
      ...(row as unknown as OrderRecord),
      gig: gig ?? { id: '', title: '', slug: '' },
      deliverables: ((row.order_deliverables ?? []) as DeliverableRecord[]).sort(
        (a, b) => a.delivered_at.localeCompare(b.delivered_at)
      )
    };
  }

  async listOrdersForUser(
    userId: string,
    role: 'client' | 'freelancer',
    query: OrderListQuery
  ): Promise<Paginated<OrderListItem>> {
    const from = (query.page - 1) * query.page_size;
    const to = from + query.page_size - 1;
    let builder = this.admin
      .from('orders')
      .select(
        `${ORDER_COLUMNS.trim()}, gigs ( id, title, slug ), profiles!orders_${role}_id_fkey ( id, full_name, avatar_url )`,
        { count: 'exact' }
      )
      .eq(`${role}_id`, userId)
      .order('created_at', { ascending: false })
      .range(from, to);
    if (query.status) {
      builder = builder.eq('status', query.status);
    }
    const { data, error, count } = await builder;
    if (error) {
      throw mapOrderRpcError(error);
    }
    const rows = (data ?? []) as unknown as Record<string, unknown>[];
    return {
      items: rows.map((row) => {
        const gig = row.gigs as { id: string; title: string; slug: string } | null;
        const counterparty = row.profiles as {
          id: string;
          full_name: string | null;
          avatar_url: string | null;
        } | null;
        return {
          ...(row as unknown as OrderRecord),
          gig: gig ?? { id: '', title: '', slug: '' },
          counterparty: counterparty ?? { id: '', full_name: null, avatar_url: null }
        };
      }),
      total: count ?? rows.length,
      page: query.page,
      page_size: query.page_size
    };
  }

  async addDeliverable(
    freelancerId: string,
    orderId: string,
    input: CreateDeliverableInput
  ): Promise<DeliverableRecord> {
    const { data, error } = await this.admin.rpc('add_deliverable', {
      p_freelancer: freelancerId,
      p_order_id: orderId,
      p_file_path: input.file_path,
      p_note: input.note ?? null
    });
    if (error) {
      throw mapOrderRpcError(error);
    }
    return data as DeliverableRecord;
  }
}
