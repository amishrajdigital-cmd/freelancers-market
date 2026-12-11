'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { GigCard, GigCardSkeleton, type GigCardData } from '@/components/gig-card';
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
  items: GigCardData[];
  total: number;
  page: number;
  page_size: number;
}

const SORTS = [
  { value: 'rating', label: 'Top rated' },
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' }
];

export default function ExploreGigsPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [skill, setSkill] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [sort, setSort] = useState('rating');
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
    if (maxPrice) params.set('max_price', String(Math.round(Number(maxPrice) * 100)));
    if (minRating) params.set('min_rating', minRating);
    try {
      setData(await apiFetch<ListResponse>(`/gigs?${params.toString()}`));
    } catch {
      setError('Could not load listings. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [q, category, skill, maxPrice, minRating, sort, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          Explore services
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Browse verified freelance services across categories.
        </p>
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
          placeholder="Search services…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search services"
        />
        <select className={`${inputClass} sm:w-48`} value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Sort results">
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

      <div className="mb-6 flex flex-wrap gap-2">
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
          className={`${inputClass} w-32 py-1.5 text-xs`}
          placeholder="Max ₹"
          inputMode="numeric"
          value={maxPrice}
          onChange={(e) => { setMaxPrice(e.target.value.replace(/[^0-9]/g, '')); setPage(1); }}
          aria-label="Maximum price in rupees"
        />
        <select className={`${inputClass} w-auto py-1.5 text-xs`} value={minRating} onChange={(e) => { setMinRating(e.target.value); setPage(1); }} aria-label="Minimum rating">
          <option value="">Any rating</option>
          <option value="4.5">4.5★ & up</option>
          <option value="4">4★ & up</option>
          <option value="3">3★ & up</option>
        </select>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {loading
          ? Array.from({ length: 8 }, (_, i) => <GigCardSkeleton key={i} />)
          : data?.items.map((gig) => <GigCard key={gig.slug} gig={gig} />)}
      </div>

      {!loading && data && data.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-12 text-center">
          <p className="text-sm font-medium text-slate-700">No services match your filters</p>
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
        Looking for talent instead?{' '}
        <Link href="/freelancers" className="font-semibold text-brand-600 hover:text-brand-700">
          Explore freelancers
        </Link>
      </p>
    </main>
  );
}
