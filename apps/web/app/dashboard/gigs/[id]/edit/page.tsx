'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch, ApiError } from '@/lib/api';
import { RequireAuth } from '@/components/require-auth';
import { Alert, Button, Field, inputClass } from '@/components/ui';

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

interface PackageForm {
  tier: 'basic' | 'standard' | 'premium';
  name: string;
  description: string;
  price: string;
  delivery_days: string;
  revisions: string;
  features: string;
}

interface OwnGigResponse {
  gig: {
    id: string;
    title: string;
    description: string;
    category_id: string | null;
    status: 'draft' | 'active' | 'paused' | 'removed';
    updated_at: string;
  };
  packages: {
    id: string;
    tier: 'basic' | 'standard' | 'premium';
    name: string;
    description: string;
    price_cents: number;
    delivery_days: number;
    revisions: number;
    features: string[];
  }[];
  skill_ids: string[];
}

const DESCRIPTION_MIN = 50;
const TITLE_MIN = 8;

function toForm(p: OwnGigResponse['packages'][number]): PackageForm {
  return {
    tier: p.tier,
    name: p.name,
    description: p.description,
    price: String(p.price_cents / 100),
    delivery_days: String(p.delivery_days),
    revisions: String(p.revisions),
    features: p.features.join('\n')
  };
}

const EMPTY_PACKAGE: PackageForm = {
  tier: 'premium',
  name: '',
  description: '',
  price: '',
  delivery_days: '7',
  revisions: '3',
  features: ''
};

function EditGigContent({ gigId }: { gigId: string }) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [packages, setPackages] = useState<PackageForm[]>([]);
  const [status, setStatus] = useState<OwnGigResponse['gig']['status']>('draft');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch<OwnGigResponse>(`/me/gigs/${gigId}`),
      apiFetch<{ categories: Category[] }>('/categories'),
      apiFetch<{ skills: Skill[] }>('/skills')
    ])
      .then(([own, cats, sk]) => {
        setCategories(cats.categories);
        setSkills(sk.skills);
        setTitle(own.gig.title);
        setDescription(own.gig.description);
        setCategoryId(own.gig.category_id ?? '');
        setSelectedSkills(own.skill_ids);
        setPackages(own.packages.map(toForm));
        setStatus(own.gig.status);
      })
      .catch(() => setLoadError('This listing could not be loaded. It may not exist or belong to you.'));
  }, [gigId]);

  const setPackage = (index: number, patch: Partial<PackageForm>) =>
    setPackages((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));

  const toggleSkill = (id: string) =>
    setSelectedSkills((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : prev.length < 10 ? [...prev, id] : prev
    );

  const validate = (): string | null => {
    if (title.trim().length < TITLE_MIN) return `Title must be at least ${TITLE_MIN} characters.`;
    if (description.trim().length < DESCRIPTION_MIN)
      return `Description must be at least ${DESCRIPTION_MIN} characters.`;
    for (const p of packages) {
      const price = Number(p.price);
      if (!p.name.trim() || p.name.trim().length < 3) return 'Every package needs a name.';
      if (p.description.trim().length < 10) return 'Describe what each package includes.';
      if (!Number.isInteger(price) || price < 1) return 'Set a valid price (in rupees) for every package.';
    }
    return null;
  };

  const save = useCallback(async () => {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSaved(false);
    setSubmitting(true);
    try {
      const fresh = await apiFetch<OwnGigResponse>(`/me/gigs/${gigId}`);
      await apiFetch(`/gigs/${gigId}`, {
        method: 'PATCH',
        body: {
          title: title.trim(),
          description: description.trim(),
          category_id: categoryId || null,
          skill_ids: selectedSkills,
          expected_updated_at: fresh.gig.updated_at
        }
      });
      await apiFetch(`/gigs/${gigId}/packages`, {
        method: 'PUT',
        body: {
          packages: packages.map((p) => ({
            tier: p.tier,
            name: p.name.trim(),
            description: p.description.trim(),
            price_cents: Math.round(Number(p.price) * 100),
            delivery_days: Math.max(1, Number(p.delivery_days) || 1),
            revisions: Math.max(0, Number(p.revisions) || 0),
            features: p.features
              .split('\n')
              .map((f) => f.trim())
              .filter(Boolean)
              .slice(0, 10)
          }))
        }
      });
      const refreshed = await apiFetch<OwnGigResponse>(`/me/gigs/${gigId}`);
      setStatus(refreshed.gig.status);
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError('This listing changed while you were editing. Reload the page and try again.');
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Your changes could not be saved. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }, [categoryId, description, gigId, packages, selectedSkills, title]);

  if (loadError) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-20 text-center">
        <Alert tone="error">{loadError}</Alert>
        <p className="mt-6 text-sm">
          <Link href="/dashboard/gigs" className="font-semibold text-brand-600">Back to my services</Link>
        </p>
      </main>
    );
  }

  const usedTiers = new Set(packages.map((p) => p.tier));
  const availableTier = (['basic', 'standard', 'premium'] as const).find((t) => !usedTiers.has(t));

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <nav className="mb-4 text-sm text-slate-500">
        <Link href="/dashboard/gigs" className="hover:text-brand-600">My services</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">Edit</span>
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Edit service</h1>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-slate-600">
          {status}
        </span>
      </div>

      {!title && !loadError ? (
        <div className="mt-8 h-64 animate-pulse rounded-2xl bg-slate-100" />
      ) : (
        <div className="mt-8 space-y-8">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="font-display text-lg font-semibold text-slate-900">Overview</h2>
            <div className="mt-4 space-y-4">
              <Field label="Title">
                <input
                  className={inputClass}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={120}
                />
              </Field>
              <Field label="Description">
                <textarea
                  className={`${inputClass} min-h-36`}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={10000}
                />
                <p className="mt-1 text-xs text-slate-400">{description.trim().length}/{10000} characters (min {DESCRIPTION_MIN})</p>
              </Field>
              <Field label="Category">
                <select className={inputClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">No category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
              <div>
                <p className="mb-2 text-sm font-medium text-slate-700">Skills <span className="font-normal text-slate-400">(up to 10)</span></p>
                <div className="flex flex-wrap gap-2">
                  {skills.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleSkill(s.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        selectedSkills.includes(s.id)
                          ? 'border-brand-600 bg-brand-600 text-white'
                          : 'border-slate-200 text-slate-600 hover:border-brand-300 hover:text-brand-600'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="font-display text-lg font-semibold text-slate-900">Packages</h2>
            <p className="mt-1 text-sm text-slate-500">
              Replacing packages rewrites all tiers; the listing price follows your basic package.
            </p>
            <div className="mt-6 space-y-6">
              {packages.map((p, index) => (
                <div key={p.tier} className="rounded-xl border border-slate-200 p-4">
                  <p className="text-sm font-semibold capitalize text-slate-800">{p.tier} package</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="Name">
                      <input
                        className={inputClass}
                        value={p.name}
                        onChange={(e) => setPackage(index, { name: e.target.value })}
                        maxLength={80}
                      />
                    </Field>
                    <Field label="Price (₹)">
                      <input
                        className={inputClass}
                        type="number"
                        min={1}
                        value={p.price}
                        onChange={(e) => setPackage(index, { price: e.target.value })}
                      />
                    </Field>
                    <Field label="Delivery days">
                      <input
                        className={inputClass}
                        type="number"
                        min={1}
                        max={365}
                        value={p.delivery_days}
                        onChange={(e) => setPackage(index, { delivery_days: e.target.value })}
                      />
                    </Field>
                    <Field label="Revisions">
                      <input
                        className={inputClass}
                        type="number"
                        min={0}
                        max={20}
                        value={p.revisions}
                        onChange={(e) => setPackage(index, { revisions: e.target.value })}
                      />
                    </Field>
                  </div>
                  <div className="mt-3">
                    <Field label="What's included">
                      <textarea
                        className={`${inputClass} min-h-20`}
                        value={p.description}
                        onChange={(e) => setPackage(index, { description: e.target.value })}
                        maxLength={1000}
                      />
                    </Field>
                  </div>
                  <div className="mt-3">
                    <Field label="Features (one per line)">
                      <textarea
                        className={`${inputClass} min-h-16`}
                        value={p.features}
                        onChange={(e) => setPackage(index, { features: e.target.value })}
                      />
                    </Field>
                  </div>
                </div>
              ))}
            </div>
            {availableTier && (
              <button
                type="button"
                className="mt-4 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-brand-300 hover:text-brand-600"
                onClick={() => setPackages((prev) => [...prev, { ...EMPTY_PACKAGE, tier: availableTier }])}
              >
                + Add {availableTier} package
              </button>
            )}
          </section>

          {error ? <Alert tone="error">{error}</Alert> : null}
          {saved ? <Alert tone="success">Changes saved.</Alert> : null}

          <div className="flex items-center justify-end gap-3">
            <Link
              href="/dashboard/gigs"
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:border-brand-300 hover:text-brand-600"
            >
              Back
            </Link>
            <Button type="button" disabled={submitting || packages.length === 0} onClick={save}>
              {submitting ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </div>
      )}
    </main>
  );
}

export default function EditGigPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <RequireAuth>
      <EditGigContent gigId={id} />
    </RequireAuth>
  );
}
