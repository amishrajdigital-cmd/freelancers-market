'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { Alert, inputClass } from '@/components/ui';

interface Skill {
  id: string;
  name: string;
  slug: string;
}

interface FreelancerItem {
  id: string;
  full_name: string | null;
  headline: string | null;
  avatar_url: string | null;
  hourly_rate_cents: number | null;
  is_verified: boolean;
  city: string | null;
  country: string | null;
  skills: Skill[];
}

interface ListResponse {
  items: FreelancerItem[];
  total: number;
  page: number;
  page_size: number;
}

function formatRate(cents: number): string {
  return `₹${(cents / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}/hr`;
}

export default function FreelancersPage() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [skill, setSkill] = useState('');
  const [skills, setSkills] = useState<Skill[]>([]);
  const [page, setPage] = useState(1);

  useEffect(() => {
    apiFetch<{ skills: Skill[] }>('/skills')
      .then((s) => setSkills(s.skills))
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ page: String(page), page_size: '24' });
    if (q.trim()) params.set('q', q.trim());
    if (skill) params.set('skill', skill);
    try {
      setData(await apiFetch<ListResponse>(`/freelancers?${params.toString()}`));
    } catch {
      setError('Could not load freelancers. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [q, skill, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">Explore freelancers</h1>
        <p className="mt-2 text-sm text-slate-600">Find verified professionals by skill and specialism.</p>
      </header>

      <form
        className="mb-6 flex flex-col gap-3 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          void load();
        }}
      >
        <input
          className={`${inputClass} sm:flex-1`}
          placeholder="Search freelancers…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search freelancers"
        />
        <select
          className={`${inputClass} sm:w-48`}
          value={skill}
          onChange={(e) => {
            setSkill(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by skill"
        >
          <option value="">All skills</option>
          {skills.map((s) => (
            <option key={s.id} value={s.slug}>{s.name}</option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-lg bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
        >
          Search
        </button>
      </form>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : null}

      {!loading && !error && data && data.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">No freelancers found</h2>
          <p className="mt-2 text-sm text-slate-500">Try a different search term or clear the skill filter.</p>
        </div>
      ) : null}

      {!loading && data && data.items.length > 0 ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((f) => (
              <Link
                key={f.id}
                href={`/freelancers/${f.id}`}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lg"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700">
                    {(f.full_name ?? 'F').slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {f.full_name ?? 'Freelancer'}
                      {f.is_verified ? (
                        <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Verified
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-slate-500">{f.headline ?? 'Freelancer'}</p>
                  </div>
                </div>
                {f.skills.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {f.skills.slice(0, 3).map((s) => (
                      <span key={s.id} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                        {s.name}
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="mt-auto flex items-center justify-between text-xs text-slate-500">
                  <span>
                    {[f.city, f.country].filter(Boolean).join(', ') || 'Remote'}
                  </span>
                  {f.hourly_rate_cents !== null ? (
                    <span className="font-semibold text-slate-900">{formatRate(f.hourly_rate_cents)}</span>
                  ) : null}
                </div>
              </Link>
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
