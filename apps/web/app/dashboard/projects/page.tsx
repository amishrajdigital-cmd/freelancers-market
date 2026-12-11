'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { RequireAuth } from '@/components/require-auth';
import { Alert } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatBudget } from '@/components/project-card';

interface ProjectRecord {
  id: string;
  slug: string;
  title: string;
  status: string;
  budget_min_cents: number | null;
  budget_max_cents: number | null;
  deadline: string | null;
  hired_freelancer_id: string | null;
  created_at: string;
}

interface ListResponse {
  items: ProjectRecord[];
  total: number;
  page: number;
  page_size: number;
}

const STATUS_STYLES: Record<string, string> = {
  open: 'bg-emerald-50 text-emerald-700',
  in_progress: 'bg-brand-50 text-brand-700',
  closed: 'bg-slate-100 text-slate-600',
  cancelled: 'bg-slate-100 text-slate-600'
};

const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  in_progress: 'In progress',
  closed: 'Closed',
  cancelled: 'Cancelled'
};

function MyProjectsContent() {
  const { role } = useAuth();
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<ListResponse>(`/me/projects?page=${page}&page_size=24`));
      setError(null);
    } catch {
      setError('Your projects could not be loaded. Please try again.');
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">My projects</h1>
          <p className="mt-1 text-sm text-slate-500">
            {data ? `${data.total} project${data.total === 1 ? '' : 's'}` : 'Loading…'}
          </p>
        </div>
        <Link
          href="/projects/new"
          className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
        >
          Post a project
        </Link>
      </header>

      {role === 'freelancer' ? (
        <Alert tone="info">
          You are signed in as a freelancer — this page lists client projects.{' '}
          <Link href="/dashboard/proposals" className="font-semibold underline">
            View your proposals
          </Link>
          .
        </Alert>
      ) : null}

      {error ? <Alert tone="error">{error}</Alert> : null}

      {!data && !error ? <div className="h-40 animate-pulse rounded-2xl bg-slate-100" /> : null}

      {data && data.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">No projects yet</h2>
          <p className="mt-2 text-sm text-slate-500">
            Post your first project to start receiving proposals from freelancers.
          </p>
          <div className="mt-6">
            <Link
              href="/projects/new"
              className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              Post a project
            </Link>
          </div>
        </div>
      ) : null}

      {data && data.items.length > 0 ? (
        <ul className="space-y-4">
          {data.items.map((project) => (
            <li key={project.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[project.status] ?? 'bg-slate-100 text-slate-600'}`}>
                      {STATUS_LABELS[project.status] ?? project.status}
                    </span>
                    {project.hired_freelancer_id ? (
                      <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-700">
                        Freelancer hired
                      </span>
                    ) : null}
                  </div>
                  <Link
                    href={`/projects/${project.slug}`}
                    className="mt-2 block font-semibold text-slate-900 transition hover:text-brand-700"
                  >
                    {project.title}
                  </Link>
                  <p className="mt-1 text-xs text-slate-500">
                    Posted {new Date(project.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    {project.deadline ? ` · Due ${project.deadline}` : ''}
                  </p>
                </div>
                <span className="text-sm font-bold text-slate-900">
                  {formatBudget(project.budget_min_cents, project.budget_max_cents)}
                </span>
              </div>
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
    </main>
  );
}

export default function MyProjectsPage() {
  return (
    <RequireAuth>
      <MyProjectsContent />
    </RequireAuth>
  );
}
