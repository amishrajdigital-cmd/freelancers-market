import type { SupabaseClient } from '@supabase/supabase-js';

import { ApiError } from '../lib/errors';
import type { Paginated } from './gigs';
import type {
  AddDisputeEvidenceInput,
  CreateReportInput,
  CreateReviewInput,
  DisputeListQuery,
  OpenDisputeInput,
  RemoveReviewInput,
  ReportListQuery,
  ResolveDisputeInput,
  ModerateReportInput
} from '../validation/trust';

export interface ReviewRecord {
  id: string;
  order_id: string;
  author_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

export type DisputeStatus = 'open' | 'under_review' | 'resolved' | 'rejected';

export interface DisputeRecord {
  id: string;
  order_id: string;
  opened_by: string;
  reason: string;
  status: DisputeStatus;
  resolution: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface DisputeEvidenceRecord {
  id: string;
  dispute_id: string;
  uploaded_by: string;
  file_path: string;
  note: string | null;
  created_at: string;
}

export interface DisputeDetail extends DisputeRecord {
  evidence: DisputeEvidenceRecord[];
}

export type ReportStatus = 'open' | 'reviewing' | 'actioned' | 'dismissed';
export type ReportEntityType = 'gig' | 'project' | 'review' | 'user' | 'message';

export interface ReportRecord {
  id: string;
  reporter_id: string;
  entity_type: ReportEntityType;
  entity_id: string;
  reason: string;
  details: string | null;
  status: ReportStatus;
  resolved_by: string | null;
  created_at: string;
}

export interface DisputeResolutionResult extends DisputeRecord {
  order_status: string;
}

export function mapTrustRpcError(error: { message?: string; code?: string }): ApiError {
  const message = error.message ?? '';
  if (
    message.includes('ORDER_NOT_FOUND') ||
    message.includes('DISPUTE_NOT_FOUND') ||
    message.includes('REPORT_NOT_FOUND') ||
    message.includes('REVIEW_NOT_FOUND') ||
    message.includes('ENTITY_NOT_FOUND')
  ) {
    return new ApiError(404, 'NOT_FOUND', 'The requested resource was not found');
  }
  if (message.includes('FORBIDDEN')) {
    return new ApiError(403, 'FORBIDDEN', 'You do not have access to this resource');
  }
  if (message.includes('REVIEW_EXISTS') || message.includes('DISPUTE_EXISTS')) {
    return new ApiError(409, 'ALREADY_EXISTS', message.replace(/^[A-Z_]+:\s*/, ''));
  }
  if (message.includes('CONCURRENT_UPDATE')) {
    return new ApiError(409, 'CONCURRENT_UPDATE', 'The record changed since you loaded it');
  }
  if (message.includes('INVALID_TRANSITION')) {
    return new ApiError(422, 'INVALID_TRANSITION', message.replace(/^INVALID_TRANSITION:\s*/, ''));
  }
  if (message.includes('VALIDATION') || error.code === '23514') {
    return new ApiError(422, 'VALIDATION_ERROR', message.replace(/^VALIDATION:\s*/, ''));
  }
  return new ApiError(500, 'TRUST_RPC_ERROR', 'The operation could not be completed');
}

export interface TrustStore {
  createReview(authorId: string, orderId: string, input: CreateReviewInput): Promise<ReviewRecord>;
  listReviewsForOrder(userId: string, orderId: string): Promise<ReviewRecord[] | null>;
  openDispute(actorId: string, orderId: string, input: OpenDisputeInput): Promise<DisputeRecord>;
  listDisputesForOrder(userId: string, orderId: string): Promise<DisputeDetail[] | null>;
  addDisputeEvidence(
    userId: string,
    disputeId: string,
    input: AddDisputeEvidenceInput
  ): Promise<DisputeEvidenceRecord>;
  createReport(reporterId: string, input: CreateReportInput): Promise<ReportRecord>;
  listOwnReports(userId: string, query: ReportListQuery): Promise<Paginated<ReportRecord>>;
  listAdminReports(query: ReportListQuery): Promise<Paginated<ReportRecord>>;
  moderateReport(
    adminId: string,
    reportId: string,
    input: ModerateReportInput
  ): Promise<ReportRecord>;
  listAdminDisputes(query: DisputeListQuery): Promise<Paginated<DisputeRecord>>;
  resolveDispute(
    adminId: string,
    disputeId: string,
    input: ResolveDisputeInput
  ): Promise<DisputeResolutionResult>;
  removeReview(
    adminId: string,
    reviewId: string,
    input: RemoveReviewInput
  ): Promise<{ id: string; order_id: string }>;
}

const REPORT_COLUMNS = `
  id, reporter_id, entity_type, entity_id, reason, details,
  status, resolved_by, created_at
`;

const DISPUTE_COLUMNS = `
  id, order_id, opened_by, reason, status, resolution, resolved_at, created_at
`;

export class SupabaseTrustStore implements TrustStore {
  constructor(private readonly admin: SupabaseClient) {}

  async createReview(
    authorId: string,
    orderId: string,
    input: CreateReviewInput
  ): Promise<ReviewRecord> {
    const { data, error } = await this.admin.rpc('create_review', {
      p_author: authorId,
      p_order_id: orderId,
      p_rating: input.rating,
      p_comment: input.comment ?? null
    });
    if (error) {
      throw mapTrustRpcError(error);
    }
    return data as ReviewRecord;
  }

  private async isOrderParticipant(userId: string, orderId: string): Promise<boolean> {
    const { data, error } = await this.admin
      .from('orders')
      .select('id')
      .eq('id', orderId)
      .or(`client_id.eq.${userId},freelancer_id.eq.${userId}`)
      .maybeSingle();
    if (error) {
      throw mapTrustRpcError(error);
    }
    return Boolean(data);
  }

  async listReviewsForOrder(userId: string, orderId: string): Promise<ReviewRecord[] | null> {
    if (!(await this.isOrderParticipant(userId, orderId))) {
      return null;
    }
    const { data, error } = await this.admin
      .from('reviews')
      .select('id, order_id, author_id, rating, comment, created_at')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true });
    if (error) {
      throw mapTrustRpcError(error);
    }
    return (data ?? []) as ReviewRecord[];
  }

  async openDispute(
    actorId: string,
    orderId: string,
    input: OpenDisputeInput
  ): Promise<DisputeRecord> {
    const { data, error } = await this.admin.rpc('open_dispute', {
      p_actor: actorId,
      p_order_id: orderId,
      p_reason: input.reason
    });
    if (error) {
      throw mapTrustRpcError(error);
    }
    return data as DisputeRecord;
  }

  async listDisputesForOrder(userId: string, orderId: string): Promise<DisputeDetail[] | null> {
    if (!(await this.isOrderParticipant(userId, orderId))) {
      return null;
    }
    const { data, error } = await this.admin
      .from('disputes')
      .select(`${DISPUTE_COLUMNS.trim()}, dispute_evidence ( id, dispute_id, uploaded_by, file_path, note, created_at )`)
      .eq('order_id', orderId)
      .order('created_at', { ascending: false });
    if (error) {
      throw mapTrustRpcError(error);
    }
    const rows = (data ?? []) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      ...(row as unknown as DisputeRecord),
      evidence: ((row.dispute_evidence ?? []) as DisputeEvidenceRecord[]).sort((a, b) =>
        a.created_at.localeCompare(b.created_at)
      )
    }));
  }

  async addDisputeEvidence(
    userId: string,
    disputeId: string,
    input: AddDisputeEvidenceInput
  ): Promise<DisputeEvidenceRecord> {
    const { data, error } = await this.admin.rpc('add_dispute_evidence', {
      p_user: userId,
      p_dispute_id: disputeId,
      p_file_path: input.file_path,
      p_note: input.note ?? null
    });
    if (error) {
      throw mapTrustRpcError(error);
    }
    return data as DisputeEvidenceRecord;
  }

  async createReport(reporterId: string, input: CreateReportInput): Promise<ReportRecord> {
    const { data, error } = await this.admin.rpc('create_report', {
      p_reporter: reporterId,
      p_entity_type: input.entity_type,
      p_entity_id: input.entity_id,
      p_reason: input.reason,
      p_details: input.details ?? null
    });
    if (error) {
      throw mapTrustRpcError(error);
    }
    return data as ReportRecord;
  }

  private async listReports(
    query: ReportListQuery,
    reporterId?: string
  ): Promise<Paginated<ReportRecord>> {
    const from = (query.page - 1) * query.page_size;
    const to = from + query.page_size - 1;
    let builder = this.admin
      .from('reports')
      .select(REPORT_COLUMNS.trim(), { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);
    if (reporterId) {
      builder = builder.eq('reporter_id', reporterId);
    }
    if (query.status) {
      builder = builder.eq('status', query.status);
    }
    const { data, error, count } = await builder;
    if (error) {
      throw mapTrustRpcError(error);
    }
    const rows = (data ?? []) as unknown as ReportRecord[];
    return { items: rows, total: count ?? rows.length, page: query.page, page_size: query.page_size };
  }

  async listOwnReports(userId: string, query: ReportListQuery): Promise<Paginated<ReportRecord>> {
    return this.listReports(query, userId);
  }

  async listAdminReports(query: ReportListQuery): Promise<Paginated<ReportRecord>> {
    return this.listReports(query);
  }

  async moderateReport(
    adminId: string,
    reportId: string,
    input: ModerateReportInput
  ): Promise<ReportRecord> {
    const { data, error } = await this.admin.rpc('moderate_report', {
      p_admin: adminId,
      p_report_id: reportId,
      p_status: input.status
    });
    if (error) {
      throw mapTrustRpcError(error);
    }
    return data as ReportRecord;
  }

  async listAdminDisputes(query: DisputeListQuery): Promise<Paginated<DisputeRecord>> {
    const from = (query.page - 1) * query.page_size;
    const to = from + query.page_size - 1;
    let builder = this.admin
      .from('disputes')
      .select(DISPUTE_COLUMNS.trim(), { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);
    if (query.status) {
      builder = builder.eq('status', query.status);
    }
    const { data, error, count } = await builder;
    if (error) {
      throw mapTrustRpcError(error);
    }
    const rows = (data ?? []) as unknown as DisputeRecord[];
    return { items: rows, total: count ?? rows.length, page: query.page, page_size: query.page_size };
  }

  async resolveDispute(
    adminId: string,
    disputeId: string,
    input: ResolveDisputeInput
  ): Promise<DisputeResolutionResult> {
    const { data, error } = await this.admin.rpc('resolve_dispute', {
      p_admin: adminId,
      p_dispute_id: disputeId,
      p_outcome: input.outcome,
      p_resolution: input.resolution ?? null
    });
    if (error) {
      throw mapTrustRpcError(error);
    }
    return data as DisputeResolutionResult;
  }

  async removeReview(
    adminId: string,
    reviewId: string,
    input: RemoveReviewInput
  ): Promise<{ id: string; order_id: string }> {
    const { data, error } = await this.admin.rpc('remove_review', {
      p_admin: adminId,
      p_review_id: reviewId,
      p_reason: input.reason ?? null
    });
    if (error) {
      throw mapTrustRpcError(error);
    }
    return data as { id: string; order_id: string };
  }
}
