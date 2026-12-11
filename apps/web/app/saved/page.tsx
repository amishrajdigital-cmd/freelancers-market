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

function SavedGigsContent() {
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
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Saved services</h1>
        <p className="mt-1 text-sm text-slate-500">
          {data ? `${data.total} saved listing${data.total === 1 ? '' : 's'}` : 'Loading…'}
        </p>
      </header>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {!data && !error ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <GigCardSkeleton key={i} />
          ))}
        </div>
      ) : null}

      {data && data.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
    </main>
  );
}

export default function SavedGigsPage() {
  return (
    <RequireAuth>
      <SavedGigsContent />
    </RequireAuth>
  );
}
