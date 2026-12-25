import type { SupabaseClient } from '@supabase/supabase-js';

import { ApiError } from '../lib/errors';
import type { Paginated } from './gigs';
import type {
  AdminUserListQuery,
  AdminUserUpdateInput,
  AuditLogListQuery
} from '../validation/admin';

export type AdminUserRole = 'client' | 'freelancer' | 'admin';
export type AdminUserStatus = 'active' | 'suspended' | 'deactivated';

export interface AdminUserRecord {
  id: string;
  role: AdminUserRole;
  status: AdminUserStatus;
  full_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminMetrics {
  users: {
    total: number;
    clients: number;
    freelancers: number;
    admins: number;
    suspended: number;
    deactivated: number;
  };
  gigs: { total: number; active: number };
  projects: { total: number; open: number; in_progress: number };
  orders: {
    total: number;
    completed: number;
    disputed: number;
    completed_value_cents: number;
  };
  reviews: { total: number; avg_rating: number | null };
  trust: { open_reports: number; open_disputes: number };
}

export interface AuditLogRecord {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export function mapAdminRpcError(error: { message?: string; code?: string }): ApiError {
  const message = error.message ?? '';
  if (message.includes('USER_NOT_FOUND')) {
    return new ApiError(404, 'NOT_FOUND', 'User not found');
  }
  if (message.includes('FORBIDDEN')) {
    return new ApiError(403, 'FORBIDDEN', message.replace(/^FORBIDDEN:\s*/, '') || 'You do not have access to this resource');
  }
  if (message.includes('LAST_ADMIN')) {
    return new ApiError(409, 'LAST_ADMIN', 'Cannot remove the last active admin');
  }
  if (message.includes('VALIDATION') || error.code === '23514') {
    return new ApiError(422, 'VALIDATION_ERROR', message.replace(/^VALIDATION:\s*/, ''));
  }
  return new ApiError(500, 'ADMIN_RPC_ERROR', 'The operation could not be completed');
}

export interface AdminStore {
  listUsers(query: AdminUserListQuery): Promise<Paginated<AdminUserRecord>>;
  updateUser(
    adminId: string,
    userId: string,
    input: AdminUserUpdateInput
  ): Promise<AdminUserRecord>;
  getMetrics(adminId: string): Promise<AdminMetrics>;
  listAuditLogs(query: AuditLogListQuery): Promise<Paginated<AuditLogRecord>>;
}

const USER_COLUMNS = `
  id, role, status, full_name, avatar_url, is_verified, created_at, updated_at
`;

const AUDIT_COLUMNS = `
  id, actor_id, action, entity_type, entity_id, details, created_at
`;

export class SupabaseAdminStore implements AdminStore {
  constructor(private readonly admin: SupabaseClient) {}

  async listUsers(query: AdminUserListQuery): Promise<Paginated<AdminUserRecord>> {
    const from = (query.page - 1) * query.page_size;
    const to = from + query.page_size - 1;
    let builder = this.admin
      .from('profiles')
      .select(USER_COLUMNS.trim(), { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);
    if (query.role) {
      builder = builder.eq('role', query.role);
    }
    if (query.status) {
      builder = builder.eq('status', query.status);
    }
    if (query.q) {
      builder = builder.ilike('full_name', `%${query.q}%`);
    }
    const { data, error, count } = await builder;
    if (error) {
      throw mapAdminRpcError(error);
    }
    const rows = (data ?? []) as unknown as AdminUserRecord[];
    return { items: rows, total: count ?? rows.length, page: query.page, page_size: query.page_size };
  }

  async updateUser(
    adminId: string,
    userId: string,
    input: AdminUserUpdateInput
  ): Promise<AdminUserRecord> {
    const { data, error } = await this.admin.rpc('admin_update_user', {
      p_admin: adminId,
      p_user: userId,
      p_role: input.role ?? null,
      p_status: input.status ?? null,
      p_is_verified: input.is_verified ?? null
    });
    if (error) {
      throw mapAdminRpcError(error);
    }
    return data as AdminUserRecord;
  }

  async getMetrics(adminId: string): Promise<AdminMetrics> {
    const { data, error } = await this.admin.rpc('admin_metrics', { p_admin: adminId });
    if (error) {
      throw mapAdminRpcError(error);
    }
    return data as AdminMetrics;
  }

  async listAuditLogs(query: AuditLogListQuery): Promise<Paginated<AuditLogRecord>> {
    const from = (query.page - 1) * query.page_size;
    const to = from + query.page_size - 1;
    let builder = this.admin
      .from('audit_logs')
      .select(AUDIT_COLUMNS.trim(), { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);
    if (query.action) {
      builder = builder.eq('action', query.action);
    }
    if (query.entity_type) {
      builder = builder.eq('entity_type', query.entity_type);
    }
    const { data, error, count } = await builder;
    if (error) {
      throw mapAdminRpcError(error);
    }
    const rows = (data ?? []) as unknown as AuditLogRecord[];
    return { items: rows, total: count ?? rows.length, page: query.page, page_size: query.page_size };
  }
}
