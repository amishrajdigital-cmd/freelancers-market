export interface Review {
  id: string;
  order_id: string;
  author_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

export type DisputeStatus = 'open' | 'under_review' | 'resolved' | 'rejected';

export interface DisputeEvidence {
  id: string;
  dispute_id: string;
  uploaded_by: string;
  file_path: string;
  note: string | null;
  created_at: string;
}

export interface Dispute {
  id: string;
  order_id: string;
  opened_by: string;
  reason: string;
  status: DisputeStatus;
  resolution: string | null;
  resolved_at: string | null;
  created_at: string;
  evidence: DisputeEvidence[];
}

export type ReportStatus = 'open' | 'reviewing' | 'actioned' | 'dismissed';
export type ReportEntityType = 'gig' | 'project' | 'review' | 'user' | 'message';

export interface Report {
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

export const DISPUTE_STATUS_LABELS: Record<DisputeStatus, string> = {
  open: 'Open',
  under_review: 'Under review',
  resolved: 'Resolved',
  rejected: 'Rejected'
};

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  open: 'Open',
  reviewing: 'Reviewing',
  actioned: 'Actioned',
  dismissed: 'Dismissed'
};

export function ratingStars(rating: number): string {
  return '★'.repeat(rating) + '☆'.repeat(Math.max(0, 5 - rating));
}
