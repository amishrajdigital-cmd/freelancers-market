export type AdminUserRole = 'client' | 'freelancer' | 'admin';
export type AdminUserStatus = 'active' | 'suspended' | 'deactivated';

export interface AdminUser {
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

export interface AuditLog {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export const ADMIN_ROLE_LABELS: Record<AdminUserRole, string> = {
  client: 'Client',
  freelancer: 'Freelancer',
  admin: 'Admin'
};

export const ADMIN_STATUS_LABELS: Record<AdminUserStatus, string> = {
  active: 'Active',
  suspended: 'Suspended',
  deactivated: 'Deactivated'
};
