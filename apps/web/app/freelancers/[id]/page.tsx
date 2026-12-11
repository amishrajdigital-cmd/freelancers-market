'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { Alert } from '@/components/ui';
import { useAuth } from '@/lib/auth';

interface FreelancerProfileResponse {
  profile: {
    id: string;
    full_name: string | null;
    headline: string | null;
    bio: string | null;
    avatar_url: string | null;
    country: string | null;
    city: string | null;
    hourly_rate_cents: number | null;
    experience_level: string | null;
    languages: string[] | null;
    availability: string | null;
    is_verified: boolean;
    member_since: string;
  };
  skills: { id: string; name: string }[];
  education: { id: string; institution: string; degree: string | null }[];
  portfolio: { id: string; title: string; description: string | null }[];
  completion: { percent: number };
}

function formatRate(cents: number): string {
  return `₹${(cents / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}/hr`;
}

export default function FreelancerProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  const [data, setData] = useState<FreelancerProfileResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<FreelancerProfileResponse>(`/freelancers/${id}`)
      .then(setData)
      .catch(() => setError('This profile could not be found or is not available.'));
  }, [id]);

  const toggleSave = async () => {
    if (!user || saveBusy) return;
    setSaveBusy(true);
    setSaveError(null);
    try {
      if (saved) {
        await apiFetch(`/freelancers/${id}/save`, { method: 'DELETE' });
        setSaved(false);
      } else {
        await apiFetch(`/freelancers/${id}/save`, { method: 'POST' });
        setSaved(true);
      }
    } catch {
      setSaveError('Could not update your saved freelancers. Please try again.');
    } finally {
      setSaveBusy(false);
    }
  };

  if (error) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-20 text-center">
        <Alert tone="error">{error}</Alert>
        <p className="mt-6 text-sm">
          <Link href="/freelancers" className="font-semibold text-brand-600">Back to freelancers</Link>
        </p>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10">
        <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
        <div className="mt-6 h-64 animate-pulse rounded-2xl bg-slate-100" />
      </main>
    );
  }

  const p = data.profile;

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <nav className="mb-4 text-sm text-slate-500">
        <Link href="/freelancers" className="hover:text-brand-600">Freelancers</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">{p.full_name ?? 'Profile'}</span>
      </nav>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-100 font-display text-3xl font-bold text-brand-700">
            {(p.full_name ?? 'F').slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {p.full_name ?? 'Freelancer'}
              {p.is_verified ? (
                <span className="ml-3 rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                  Verified
                </span>
              ) : null}
            </h1>
            <p className="mt-1 text-sm text-slate-600">{p.headline ?? 'Freelancer'}</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
              {p.hourly_rate_cents !== null ? <span>{formatRate(p.hourly_rate_cents)}</span> : null}
              {p.experience_level ? <span className="capitalize">{p.experience_level.replace('_', ' ')}</span> : null}
              {p.city || p.country ? <span>{[p.city, p.country].filter(Boolean).join(', ')}</span> : null}
              {p.availability ? <span className="capitalize">{p.availability.replace('_', ' ')}</span> : null}
              <span>Member since {new Date(p.member_since).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</span>
            </div>
          </div>
          {user ? (
            <div className="shrink-0">
              <button
                type="button"
                onClick={() => void toggleSave()}
                disabled={saveBusy}
                aria-pressed={saved}
                className={`rounded-lg border px-4 py-2 text-sm font-semibold transition disabled:opacity-60 ${
                  saved
                    ? 'border-brand-600 bg-brand-600 text-white hover:bg-brand-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-brand-400'
                }`}
              >
                {saved ? '★ Saved' : '☆ Save freelancer'}
              </button>
              {saveError ? <p className="mt-2 text-xs text-red-600">{saveError}</p> : null}
            </div>
          ) : null}
        </div>
        {p.bio ? (
          <p className="mt-6 whitespace-pre-line border-t border-slate-100 pt-5 text-sm leading-relaxed text-slate-600">
            {p.bio}
          </p>
        ) : null}
      </section>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {data.skills.length > 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="font-display text-lg font-semibold text-slate-900">Skills</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {data.skills.map((s) => (
                <span key={s.id} className="rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700">
                  {s.name}
                </span>
              ))}
            </div>
          </section>
        ) : null}

        {p.languages && p.languages.length > 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="font-display text-lg font-semibold text-slate-900">Languages</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {p.languages.map((l) => (
                <span key={l} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                  {l}
                </span>
              ))}
            </div>
          </section>
        ) : null}

        {data.portfolio.length > 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card md:col-span-2">
            <h2 className="font-display text-lg font-semibold text-slate-900">Portfolio</h2>
            <ul className="mt-3 space-y-3">
              {data.portfolio.map((item) => (
                <li key={item.id} className="rounded-xl border border-slate-100 p-4">
                  <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                  {item.description ? (
                    <p className="mt-1 text-sm text-slate-600">{item.description}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {data.education.length > 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card md:col-span-2">
            <h2 className="font-display text-lg font-semibold text-slate-900">Education</h2>
            <ul className="mt-3 space-y-2">
              {data.education.map((e) => (
                <li key={e.id} className="text-sm text-slate-600">
                  <span className="font-medium text-slate-900">{e.institution}</span>
                  {e.degree ? ` — ${e.degree}` : ''}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      <section className="mt-6 rounded-2xl border border-brand-100 bg-brand-50 p-6 text-center">
        <h2 className="font-display text-base font-semibold text-brand-800">Want to work with {p.full_name?.split(' ')[0] ?? 'this freelancer'}?</h2>
        <p className="mt-1 text-sm text-brand-700">Browse their services, or post a project and invite proposals.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Link
            href="/gigs"
            className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            Browse services
          </Link>
          <Link
            href="/projects"
            className="rounded-lg border border-brand-300 px-5 py-2.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-100"
          >
            Browse projects
          </Link>
        </div>
      </section>
    </main>
  );
}
