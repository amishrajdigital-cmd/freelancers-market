export type OrderStatus = 'pending' | 'in_progress' | 'delivered' | 'completed' | 'disputed' | 'cancelled';

export interface OrderListItem {
  id: string;
  gig_id: string;
  client_id: string;
  freelancer_id: string;
  amount_cents: number;
  platform_fee_cents: number;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
  gig: { id: string; title: string; slug: string };
  counterparty: { id: string; full_name: string | null; avatar_url: string | null };
}

export interface Deliverable {
  id: string;
  order_id: string;
  file_path: string;
  note: string | null;
  delivered_at: string;
}

export interface OrderDetail {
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
  gig: { id: string; title: string; slug: string };
  deliverables: Deliverable[];
}

export interface ConversationListItem {
  id: string;
  last_message_at: string | null;
  created_at: string;
  other_participant: { id: string; full_name: string | null; avatar_url: string | null };
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  delivered: 'Delivered',
  completed: 'Completed',
  disputed: 'Disputed',
  cancelled: 'Cancelled'
};

export const ORDER_STATUS_STYLES: Record<OrderStatus, string> = {
  pending: 'bg-amber-50 text-amber-700',
  in_progress: 'bg-blue-50 text-blue-700',
  delivered: 'bg-indigo-50 text-indigo-700',
  completed: 'bg-emerald-50 text-emerald-700',
  disputed: 'bg-red-50 text-red-700',
  cancelled: 'bg-slate-100 text-slate-600'
};

export function formatMoney(cents: number): string {
  return `₹${(cents / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function notificationLabel(type: string): string {
  const labels: Record<string, string> = {
    'order.placed': 'New order received',
    'order.started': 'Order started',
    'order.delivered': 'Work delivered',
    'order.accept': 'Order completed',
    'order.completed': 'Order completed',
    'order.cancel': 'Order cancelled',
    'order.cancelled': 'Order cancelled',
    'order.disputed': 'Order disputed',
    'deliverable.added': 'New deliverable',
    'message.received': 'New message',
    'review.received': 'New review received',
    'review.removed': 'A review was removed by moderation',
    'dispute.opened': 'A dispute was opened',
    'dispute.resolved': 'Dispute resolution updated',
    'report.updated': 'Your report was updated'
  };
  return labels[type] ?? type.replace(/[._]/g, ' ');
}
