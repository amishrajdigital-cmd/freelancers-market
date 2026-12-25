'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { RequireAuth } from '@/components/require-auth';
import { OrderTrust } from '@/components/order-trust';
import { Alert } from '@/components/ui';
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_STYLES,
  formatMoney,
  formatDate,
  type OrderDetail,
  type OrderStatus
} from '@/lib/orders';

interface ActionDefinition {
  action: 'start' | 'deliver' | 'accept' | 'cancel';
  label: string;
  roles: ('client' | 'freelancer')[];
  from: OrderStatus[];
  tone: 'primary' | 'danger' | 'neutral';
}

const ACTIONS: ActionDefinition[] = [
  { action: 'start', label: 'Start order', roles: ['client'], from: ['pending'], tone: 'primary' },
  { action: 'deliver', label: 'Mark as delivered', roles: ['freelancer'], from: ['in_progress'], tone: 'primary' },
  { action: 'accept', label: 'Accept delivery', roles: ['client'], from: ['delivered'], tone: 'primary' },
  { action: 'cancel', label: 'Cancel order', roles: ['client', 'freelancer'], from: ['pending', 'in_progress'], tone: 'danger' }
];

const TIMELINE: { label: string; field: 'created_at' | 'started_at' | 'delivered_at' | 'completed_at' }[] = [
  { label: 'Placed', field: 'created_at' },
  { label: 'Started', field: 'started_at' },
  { label: 'Delivered', field: 'delivered_at' },
  { label: 'Completed', field: 'completed_at' }
];

function OrderDetailContent({ orderId }: { orderId: string }) {
  const { role, user } = useAuth();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filePath, setFilePath] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ order: OrderDetail }>(`/orders/${orderId}`);
      setOrder(data.order);
      setError(null);
    } catch {
      setError('This order could not be found or is not available.');
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (action: ActionDefinition['action']) => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await apiFetch(`/orders/${orderId}/transition`, {
        method: 'POST',
        body: { action, expected_updated_at: order?.updated_at }
      });
      setNotice('The order was updated.');
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'The action failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const addDeliverable = async () => {
    if (!filePath.trim()) return;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await apiFetch(`/orders/${orderId}/deliverables`, {
        method: 'POST',
        body: { file_path: filePath.trim(), note: note.trim() || undefined }
      });
      setFilePath('');
      setNote('');
      setNotice('Deliverable added.');
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'The deliverable could not be added.');
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-20 text-center">
        <Alert tone="error">{error}</Alert>
        <p className="mt-6 text-sm">
          <Link href="/dashboard/orders" className="font-semibold text-brand-600">
            Back to orders
          </Link>
        </p>
      </main>
    );
  }

  if (!order) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />
      </main>
    );
  }

  const viewerRole: 'client' | 'freelancer' = role === 'freelancer' ? 'freelancer' : 'client';
  const availableActions = ACTIONS.filter(
    (definition) =>
      definition.from.includes(order.status) && definition.roles.includes(viewerRole)
  );

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <nav className="mb-4 text-sm text-slate-500">
        <Link href="/dashboard/orders" className="hover:text-brand-600">
          Orders
        </Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">{order.gig.title}</span>
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Order · {order.gig.title}
        </h1>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            ORDER_STATUS_STYLES[order.status] ?? 'bg-slate-100 text-slate-600'
          }`}
        >
          {ORDER_STATUS_LABELS[order.status] ?? order.status}
        </span>
      </div>

      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Amount</p>
          <p className="mt-1 font-display text-xl font-bold text-slate-900">
            {formatMoney(order.amount_cents)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Platform fee {formatMoney(order.platform_fee_cents)} · shown before payment
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Timeline</p>
          <ul className="mt-2 space-y-1 text-xs text-slate-600">
            {TIMELINE.map((step) => (
              <li key={step.field}>
                {step.label}: {formatDate(order[step.field])}
              </li>
            ))}
            {order.cancelled_at ? <li>Cancelled: {formatDate(order.cancelled_at)}</li> : null}
          </ul>
        </div>
      </div>

      {notice ? <div className="mt-6"><Alert tone="success">{notice}</Alert></div> : null}
      {actionError ? <div className="mt-6"><Alert tone="error">{actionError}</Alert></div> : null}

      {availableActions.length > 0 ? (
        <div className="mt-6 flex flex-wrap gap-3">
          {availableActions.map((definition) => (
            <button
              key={definition.action}
              type="button"
              disabled={busy}
              onClick={() => void runAction(definition.action)}
              className={
                definition.tone === 'primary'
                  ? 'rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60'
                  : 'rounded-lg border border-red-200 px-5 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60'
              }
            >
              {definition.label}
            </button>
          ))}
        </div>
      ) : null}

      <section className="mt-10">
        <h2 className="font-display text-lg font-semibold text-slate-900">Deliverables</h2>
        {order.deliverables.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No deliverables yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {order.deliverables.map((deliverable) => (
              <li
                key={deliverable.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-card"
              >
                <p className="text-sm font-semibold text-slate-900">{deliverable.file_path}</p>
                {deliverable.note ? (
                  <p className="mt-1 text-sm text-slate-600">{deliverable.note}</p>
                ) : null}
                <p className="mt-1 text-xs text-slate-500">
                  Delivered {formatDate(deliverable.delivered_at)}
                </p>
              </li>
            ))}
          </ul>
        )}

        {viewerRole === 'freelancer' &&
        (order.status === 'in_progress' || order.status === 'delivered') ? (
          <form
            className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void addDeliverable();
            }}
          >
            <p className="text-sm font-semibold text-slate-900">Add a deliverable</p>
            <input
              type="text"
              value={filePath}
              onChange={(event) => setFilePath(event.target.value)}
              placeholder="File path (e.g. deliverables/final-design.zip)"
              className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
            />
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Note for the client (optional)"
              rows={2}
              className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !filePath.trim()}
              className="mt-3 rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
            >
              Add deliverable
            </button>
          </form>
        ) : null}
      </section>

      <OrderTrust orderId={orderId} orderStatus={order.status} userId={user?.id ?? ''} />
    </main>
  );
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <RequireAuth>
      <OrderDetailContent orderId={id} />
    </RequireAuth>
  );
}
