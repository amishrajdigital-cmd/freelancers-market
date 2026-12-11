'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { ProjectCard, ProjectCardSkeleton, type ProjectCardData } from '@/components/project-card';
import { Alert, inputClass } from '@/components/ui';

interface Category {
  id: string;
  name: string;
  slug: string;
}

interface Skill {
  id: string;
  name: string;
  slug: string;
}

interface ListResponse {
  items: ProjectCardData[];
  total: number;
  page: number;
  page_size: number;
}

const SORTS = [
  { value: 'newest', label: 'Newest' },
  { value: 'budget_desc', label: 'Budget: high to low' },
  { value: 'budget_asc', label: 'Budget: low to high' },
  { value: 'relevance', label: 'Best match' }
];

export default function ExploreProjectsPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [skill, setSkill] = useState('');
  const [minBudget, setMinBudget] = useState('');
  const [maxBudget, setMaxBudget] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  useEffect(() => {
    Promise.all([
      apiFetch<{ categories: Category[] }>('/categories'),
      apiFetch<{ skills: Skill[] }>('/skills')
    ])
      .then(([c, s]) => {
        setCategories(c.categories);
        setSkills(s.skills);
      })
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ sort, page: String(page), page_size: '24' });
    if (q.trim()) params.set('q', q.trim());
    if (category) params.set('category', category);
    if (skill) params.set('skill', skill);
    if (minBudget) params.set('min_budget', String(Math.round(Number(minBudget) * 100)));
    if (maxBudget) params.set('max_budget', String(Math.round(Number(maxBudget) * 100)));
    try {
      setData(await apiFetch<ListResponse>(`/projects?${params.toString()}`));
    } catch {
      setError('Could not load projects. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [q, category, skill, minBudget, maxBudget, sort, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            Explore projects
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            One-off briefs from clients looking to hire. Submit a proposal with your bid.
          </p>
        </div>
        <Link
          href="/dashboard/proposals"
          className="text-sm font-semibold text-brand-600 transition hover:text-brand-700"
        >
          My proposals →
        </Link>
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
          placeholder="Search projects…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search projects"
        />
        <select className={`${inputClass} sm:w-52`} value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Sort results">
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-lg bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
        >
          Search
        </button>
      </form>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => { setCategory(''); setPage(1); }}
          className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${category === '' ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300'}`}
        >
          All categories
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => { setCategory(category === c.slug ? '' : c.slug); setPage(1); }}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${category === c.slug ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300'}`}
          >
            {c.name}
          </button>
        ))}
        <select className={`${inputClass} ml-auto w-auto py-1.5 text-xs`} value={skill} onChange={(e) => { setSkill(e.target.value); setPage(1); }} aria-label="Filter by skill">
          <option value="">Any skill</option>
          {skills.map((s) => (
            <option key={s.id} value={s.slug}>{s.name}</option>
          ))}
        </select>
        <input
          className={`${inputClass} w-28 py-1.5 text-xs`}
          placeholder="Min ₹"
          inputMode="numeric"
          value={minBudget}
          onChange={(e) => { setMinBudget(e.target.value.replace(/[^0-9]/g, '')); setPage(1); }}
          aria-label="Minimum budget in rupees"
        />
        <input
          className={`${inputClass} w-28 py-1.5 text-xs`}
          placeholder="Max ₹"
          inputMode="numeric"
          value={maxBudget}
          onChange={(e) => { setMaxBudget(e.target.value.replace(/[^0-9]/g, '')); setPage(1); }}
          aria-label="Maximum budget in rupees"
        />
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {loading
          ? Array.from({ length: 8 }, (_, i) => <ProjectCardSkeleton key={i} />)
          : data?.items.map((project) => <ProjectCard key={project.slug} project={project} />)}
      </div>

      {!loading && data && data.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-12 text-center">
          <p className="text-sm font-medium text-slate-700">No projects match your filters</p>
          <p className="mt-1 text-sm text-slate-500">Try widening your search or clearing filters.</p>
        </div>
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
          <span className="text-sm text-slate-600">
            Page {data.page} of {totalPages}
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

      <p className="mt-10 text-center text-sm text-slate-500">
        Prefer hiring for a defined package?{' '}
        <Link href="/gigs" className="font-semibold text-brand-600 hover:text-brand-700">
          Explore services
        </Link>
      </p>
    </main>
  );
}
