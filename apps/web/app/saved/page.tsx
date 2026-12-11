'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { RequireAuth } from '@/components/require-auth';
import { Alert } from '@/components/ui';
import { GigCard, GigCardSkeleton, type GigCardData } from '@/components/gig-card';

interface ListResponse {
  items: GigCardData[];
  total: number;
  page: number;
  page_size: number;
}

interface FreelancerListResponse {
  items: SavedFreelancer[];
  total: number;
  page: number;
  page_size: number;
}

interface SavedFreelancer {
  id: string;
  full_name: string | null;
  headline: string | null;
  avatar_url: string | null;
  country: string | null;
  hourly_rate_cents: number | null;
  is_verified: boolean;
}

type Tab = 'gigs' | 'freelancers';

function formatInr(cents: number): string {
  return `₹${(cents / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function SavedGigsPanel() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<ListResponse>(`/me/saved/gigs?page=${page}&page_size=24`));
      setError(null);
    } catch {
      setError('Your saved services could not be loaded. Please try again.');
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <>
      <p className="text-sm text-slate-500">
        {data ? `${data.total} saved service${data.total === 1 ? '' : 's'}` : 'Loading…'}
      </p>

      {error ? <div className="mt-4"><Alert tone="error">{error}</Alert></div> : null}

      {!data && !error ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <GigCardSkeleton key={i} />
          ))}
        </div>
      ) : null}

      {data && data.items.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">Nothing saved yet</h2>
          <p className="mt-2 text-sm text-slate-500">
            Save services while browsing to compare them later.
          </p>
          <div className="mt-6">
            <Link
              href="/gigs"
              className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              Explore services
            </Link>
          </div>
        </div>
      ) : null}

      {data && data.items.length > 0 ? (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((gig) => (
              <GigCard key={gig.slug} gig={gig} />
            ))}
          </div>
          <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-sm text-slate-500">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 disabled:opacity-40"
            >
              Next
            </button>
          </nav>
        </>
      ) : null}
    </>
  );
}

function SavedFreelancersPanel() {
  const [data, setData] = useState<FreelancerListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<FreelancerListResponse>(`/me/saved/freelancers?page=${page}&page_size=24`));
      setError(null);
    } catch {
      setError('Your saved freelancers could not be loaded. Please try again.');
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <>
      <p className="text-sm text-slate-500">
        {data ? `${data.total} saved freelancer${data.total === 1 ? '' : 's'}` : 'Loading…'}
      </p>

      {error ? <div className="mt-4"><Alert tone="error">{error}</Alert></div> : null}

      {!data && !error ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : null}

      {data && data.items.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">No freelancers saved yet</h2>
          <p className="mt-2 text-sm text-slate-500">
            Save freelancers while browsing to find them again later.
          </p>
          <div className="mt-6">
            <Link
              href="/freelancers"
              className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              Explore freelancers
            </Link>
          </div>
        </div>
      ) : null}

      {data && data.items.length > 0 ? (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((freelancer) => (
            <li key={freelancer.id}>
              <Link
                href={`/freelancers/${freelancer.id}`}
                className="flex h-full flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lg"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">
                    {(freelancer.full_name ?? 'F').slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {freelancer.full_name ?? 'Freelancer'}
                      {freelancer.is_verified ? (
                        <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Verified
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-slate-500">{freelancer.headline ?? ''}</p>
                  </div>
                </div>
                <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span>{freelancer.country ?? 'Remote'}</span>
                  <span className="font-semibold text-slate-900">
                    {freelancer.hourly_rate_cents !== null ? `${formatInr(freelancer.hourly_rate_cents)}/hr` : 'Rate on request'}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {data && totalPages > 1 ? (
        <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-sm text-slate-500">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 disabled:opacity-40"
          >
            Next
          </button>
        </nav>
      ) : null}
    </>
  );
}

export default function SavedPage() {
  const [tab, setTab] = useState<Tab>('gigs');

  return (
    <RequireAuth>
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <header className="mb-6">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Saved</h1>
        </header>

        <div className="mb-6 flex gap-2" role="tablist" aria-label="Saved item type">
          {(
            [
              { value: 'gigs', label: 'Services' },
              { value: 'freelancers', label: 'Freelancers' }
            ] as { value: Tab; label: string }[]
          ).map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={tab === option.value}
              onClick={() => setTab(option.value)}
              className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                tab === option.value
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {tab === 'gigs' ? <SavedGigsPanel /> : <SavedFreelancersPanel />}
      </main>
    </RequireAuth>
  );
}
