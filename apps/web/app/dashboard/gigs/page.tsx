'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch, ApiError } from '@/lib/api';
import { RequireAuth } from '@/components/require-auth';
import { Alert, Button } from '@/components/ui';
import { formatPrice } from '@/components/gig-card';

interface OwnGig {
  id: string;
  slug: string;
  title: string;
  description: string;
  price_cents: number;
  delivery_days: number;
  revisions: number;
  status: 'draft' | 'active' | 'paused' | 'removed';
  avg_rating: number | null;
  review_count: number;
  created_at: string;
  updated_at: string;
}

interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

const STATUS_STYLES: Record<OwnGig['status'], string> = {
  draft: 'bg-slate-100 text-slate-600',
  active: 'bg-emerald-50 text-emerald-700',
  paused: 'bg-amber-50 text-amber-700',
  removed: 'bg-red-50 text-red-700'
};

function DashboardGigsContent() {
  const [data, setData] = useState<Paginated<OwnGig> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    apiFetch<Paginated<OwnGig>>('/me/gigs')
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch(() => setError('Your listings could not be loaded. Please try again.'));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const changeStatus = async (gig: OwnGig, status: OwnGig['status']) => {
    setBusyId(gig.id);
    setActionError(null);
    try {
      await apiFetch(`/gigs/${gig.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status, expected_updated_at: gig.updated_at })
      });
      load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setActionError('This listing changed recently. Refresh and try again.');
      } else if (err instanceof ApiError && err.status === 422) {
        setActionError('A listing needs at least one package before it can go live.');
      } else {
        setActionError('The change could not be saved. Please try again.');
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">My services</h1>
          <p className="mt-1 text-sm text-slate-500">
            {data ? `${data.total} listing${data.total === 1 ? '' : 's'}` : 'Loading…'}
          </p>
        </div>
        <Link href="/dashboard/gigs/new">
          <Button type="button">Create a new service</Button>
        </Link>
      </div>

      {error ? <div className="mt-6"><Alert tone="error">{error}</Alert></div> : null}
      {actionError ? <div className="mt-6"><Alert tone="error">{actionError}</Alert></div> : null}

      {!data && !error ? (
        <div className="mt-8 space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : null}

      {data && data.items.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">No services yet</h2>
          <p className="mt-2 text-sm text-slate-500">
            Publish your first service so clients can discover and hire you.
          </p>
          <div className="mt-6">
            <Link href="/dashboard/gigs/new">
              <Button type="button">Create your first service</Button>
            </Link>
          </div>
        </div>
      ) : null}

      {data && data.items.length > 0 ? (
        <ul className="mt-8 space-y-4">
          {data.items.map((gig) => (
            <li
              key={gig.id}
              className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${STATUS_STYLES[gig.status]}`}>
                    {gig.status}
                  </span>
                  {gig.review_count > 0 && gig.avg_rating !== null ? (
                    <span className="text-xs font-medium text-slate-500">
                      ★ {gig.avg_rating.toFixed(1)} ({gig.review_count})
                    </span>
                  ) : null}
                </div>
                <h2 className="mt-2 truncate font-display text-base font-semibold text-slate-900">
                  {gig.title}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  from {formatPrice(gig.price_cents)} · {gig.delivery_days}-day delivery
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/gigs/${gig.slug}`}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-brand-300 hover:text-brand-600"
                >
                  Preview
                </Link>
                <Link
                  href={`/dashboard/gigs/${gig.id}/edit`}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-brand-300 hover:text-brand-600"
                >
                  Edit
                </Link>
                {gig.status === 'active' ? (
                  <button
                    type="button"
                    disabled={busyId === gig.id}
                    onClick={() => changeStatus(gig, 'paused')}
                    className="rounded-lg border border-amber-200 px-3 py-1.5 text-xs font-medium text-amber-700 transition hover:bg-amber-50 disabled:opacity-50"
                  >
                    Pause
                  </button>
                ) : gig.status === 'paused' || gig.status === 'draft' ? (
                  <button
                    type="button"
                    disabled={busyId === gig.id}
                    onClick={() => changeStatus(gig, 'active')}
                    className="rounded-lg border border-emerald-200 px-3 py-1.5 text-xs font-medium text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
                  >
                    {gig.status === 'draft' ? 'Publish' : 'Activate'}
                  </button>
                ) : null}
                {gig.status !== 'removed' ? (
                  <button
                    type="button"
                    disabled={busyId === gig.id}
                    onClick={() => changeStatus(gig, 'removed')}
                    className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}

export default function DashboardGigsPage() {
  return (
    <RequireAuth>
      <DashboardGigsContent />
    </RequireAuth>
  );
}
