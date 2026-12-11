'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { RequireAuth } from '@/components/require-auth';
import { Alert } from '@/components/ui';
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_STYLES,
  formatMoney,
  formatDate,
  type OrderListItem,
  type OrderStatus
} from '@/lib/orders';

const STATUS_FILTERS: (OrderStatus | 'all')[] = [
  'all',
  'pending',
  'in_progress',
  'delivered',
  'completed',
  'disputed',
  'cancelled'
];

function OrdersContent() {
  const { role } = useAuth();
  const viewRole: 'client' | 'freelancer' = role === 'freelancer' ? 'freelancer' : 'client';
  const [orders, setOrders] = useState<OrderListItem[] | null>(null);
  const [status, setStatus] = useState<OrderStatus | 'all'>('all');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams({ role: viewRole });
      if (status !== 'all') {
        query.set('status', status);
      }
      const data = await apiFetch<{ items: OrderListItem[]; total: number }>(
        `/me/orders?${query.toString()}`
      );
      setOrders(data.items);
      setError(null);
    } catch {
      setError('Your orders could not be loaded. Please try again.');
    }
  }, [viewRole, status]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          {viewRole === 'client' ? 'Your orders' : 'Orders for you'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {viewRole === 'client'
            ? 'Track the services you ordered from freelancers.'
            : 'Track incoming orders and deliver your work.'}
        </p>
      </header>

      <div className="mb-6 flex flex-wrap gap-2">
        {STATUS_FILTERS.map((filter) => (
          <button
            key={filter}
            type="button"
            onClick={() => setStatus(filter)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
              status === filter
                ? 'bg-brand-600 text-white'
                : 'bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:text-brand-600'
            }`}
          >
            {filter === 'all' ? 'All' : ORDER_STATUS_LABELS[filter]}
          </button>
        ))}
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {!orders && !error ? <div className="h-40 animate-pulse rounded-2xl bg-slate-100" /> : null}

      {orders && orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">No orders yet</h2>
          <p className="mt-2 text-sm text-slate-500">
            {viewRole === 'client'
              ? 'Explore services and place your first order.'
              : 'When a client orders one of your services, it appears here.'}
          </p>
          <div className="mt-6">
            <Link
              href={viewRole === 'client' ? '/gigs' : '/dashboard/gigs'}
              className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              {viewRole === 'client' ? 'Explore services' : 'Manage your services'}
            </Link>
          </div>
        </div>
      ) : null}

      {orders && orders.length > 0 ? (
        <ul className="space-y-4">
          {orders.map((order) => (
            <li key={order.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        ORDER_STATUS_STYLES[order.status] ?? 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {ORDER_STATUS_LABELS[order.status] ?? order.status}
                    </span>
                    <span className="text-xs text-slate-500">
                      with {order.counterparty.full_name ?? 'user'}
                    </span>
                  </div>
                  <p className="mt-2 font-semibold text-slate-900">{order.gig.title}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Placed {formatDate(order.created_at)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-slate-900">{formatMoney(order.amount_cents)}</p>
                  <Link
                    href={`/dashboard/orders/${order.id}`}
                    className="mt-2 inline-block rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-brand-400 hover:text-brand-600"
                  >
                    View order
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}

export default function OrdersPage() {
  return (
    <RequireAuth>
      <OrdersContent />
    </RequireAuth>
  );
}
