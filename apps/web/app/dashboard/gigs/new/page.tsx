'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiFetch, ApiError } from '@/lib/api';
import { RequireAuth } from '@/components/require-auth';
import { useAuth } from '@/lib/auth';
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

const TIERS: PackageForm['tier'][] = ['basic', 'standard', 'premium'];

const EMPTY_PACKAGE: Record<PackageForm['tier'], PackageForm> = {
  basic: { tier: 'basic', name: '', description: '', price: '', delivery_days: '3', revisions: '1', features: '' },
  standard: { tier: 'standard', name: '', description: '', price: '', delivery_days: '5', revisions: '2', features: '' },
  premium: { tier: 'premium', name: '', description: '', price: '', delivery_days: '7', revisions: '3', features: '' }
};

const DESCRIPTION_MIN = 50;
const TITLE_MIN = 8;

function NewGigContent() {
  const router = useRouter();
  const { role } = useAuth();
  const [categories, setCategories] = useState<Category[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [packages, setPackages] = useState<Record<PackageForm['tier'], PackageForm>>(EMPTY_PACKAGE);
  const [enabledTiers, setEnabledTiers] = useState<PackageForm['tier'][]>(['basic']);
  const [status, setStatus] = useState<'draft' | 'active'>('draft');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch<{ categories: Category[] }>('/categories'),
      apiFetch<{ skills: Skill[] }>('/skills')
    ])
      .then(([c, s]) => {
        setCategories(c.categories);
        setSkills(s.skills);
      })
      .catch(() => setError('Categories and skills could not be loaded.'));
  }, []);

  if (role === 'client') {
    return (
      <main className="mx-auto max-w-3xl px-4 py-20 text-center">
        <Alert tone="info">
          Services can only be published by freelancer accounts. Switch your account role from settings to sell
          services.
        </Alert>
      </main>
    );
  }

  const setPackage = (tier: PackageForm['tier'], patch: Partial<PackageForm>) =>
    setPackages((prev) => ({ ...prev, [tier]: { ...prev[tier], ...patch } }));

  const toggleSkill = (id: string) =>
    setSelectedSkills((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : prev.length < 10 ? [...prev, id] : prev
    );

  const validate = (): string | null => {
    if (title.trim().length < TITLE_MIN) return `Title must be at least ${TITLE_MIN} characters.`;
    if (description.trim().length < DESCRIPTION_MIN)
      return `Description must be at least ${DESCRIPTION_MIN} characters.`;
    const basic = packages.basic;
    const basicPrice = Number(basic.price);
    if (!basic.name.trim() || basic.name.trim().length < 3) return 'Give the basic package a name.';
    if (basic.description.trim().length < 10) return 'Describe what the basic package includes.';
    if (!Number.isInteger(basicPrice) || basicPrice < 1) return 'Set a valid basic package price in rupees.';
    for (const tier of enabledTiers) {
      const p = packages[tier];
      const price = Number(p.price);
      if (!p.name.trim() || p.description.trim().length < 10 || !Number.isInteger(price) || price < 1) {
        return `Complete the ${tier} package: name, description and a valid price are required.`;
      }
    }
    return null;
  };

  const submit = async () => {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        category_id: categoryId || undefined,
        skill_ids: selectedSkills.length > 0 ? selectedSkills : undefined,
        status,
        packages: enabledTiers.map((tier) => {
          const p = packages[tier];
          return {
            tier,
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
          };
        })
      };
      const created = await apiFetch<{ gig: { id: string; slug: string } }>('/gigs', {
        method: 'POST',
        body: payload
      });
      router.push(`/dashboard/gigs?created=${created.gig.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Your service could not be created. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <nav className="mb-4 text-sm text-slate-500">
        <Link href="/dashboard/gigs" className="hover:text-brand-600">My services</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">New service</span>
      </nav>
      <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Create a new service</h1>
      <p className="mt-1 text-sm text-slate-500">
        Describe what you offer, set your packages, and publish when ready.
      </p>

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
                placeholder="I will build a responsive React website for your business"
              />
            </Field>
            <Field label="Description">
              <textarea
                className={`${inputClass} min-h-36`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={10000}
                placeholder="Explain your approach, what buyers receive, and what makes your work stand out…"
              />
              <p className="mt-1 text-xs text-slate-400">{description.trim().length}/{10000} characters (min {DESCRIPTION_MIN})</p>
            </Field>
            <Field label="Category">
              <select className={inputClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Select a category</option>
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
          <p className="mt-1 text-sm text-slate-500">A basic package is required; add standard and premium tiers if you offer them.</p>
          <div className="mt-4 flex gap-2">
            {TIERS.map((tier) => {
              const enabled = enabledTiers.includes(tier);
              const locked = tier === 'basic';
              return (
                <button
                  key={tier}
                  type="button"
                  disabled={locked}
                  onClick={() =>
                    setEnabledTiers((prev) => (enabled ? prev.filter((t) => t !== tier) : [...prev, tier]))
                  }
                  className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize transition ${
                    enabled ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 text-slate-600'
                  } ${locked ? 'cursor-not-allowed opacity-70' : ''}`}
                >
                  {tier}{locked ? ' (required)' : ''}
                </button>
              );
            })}
          </div>
          <div className="mt-6 space-y-6">
            {enabledTiers.map((tier) => {
              const p = packages[tier];
              return (
                <div key={tier} className="rounded-xl border border-slate-200 p-4">
                  <p className="text-sm font-semibold capitalize text-slate-800">{tier} package</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="Name">
                      <input
                        className={inputClass}
                        value={p.name}
                        onChange={(e) => setPackage(tier, { name: e.target.value })}
                        maxLength={80}
                        placeholder={tier === 'basic' ? 'Landing page build' : 'Full site build'}
                      />
                    </Field>
                    <Field label="Price (₹)">
                      <input
                        className={inputClass}
                        type="number"
                        min={1}
                        value={p.price}
                        onChange={(e) => setPackage(tier, { price: e.target.value })}
                        placeholder="2500"
                      />
                    </Field>
                    <Field label="Delivery days">
                      <input
                        className={inputClass}
                        type="number"
                        min={1}
                        max={365}
                        value={p.delivery_days}
                        onChange={(e) => setPackage(tier, { delivery_days: e.target.value })}
                      />
                    </Field>
                    <Field label="Revisions">
                      <input
                        className={inputClass}
                        type="number"
                        min={0}
                        max={20}
                        value={p.revisions}
                        onChange={(e) => setPackage(tier, { revisions: e.target.value })}
                      />
                    </Field>
                  </div>
                  <div className="mt-3">
                    <Field label="What's included">
                      <textarea
                        className={`${inputClass} min-h-20`}
                        value={p.description}
                        onChange={(e) => setPackage(tier, { description: e.target.value })}
                        maxLength={1000}
                        placeholder="Describe exactly what the buyer receives…"
                      />
                    </Field>
                  </div>
                  <div className="mt-3">
                    <Field label="Features (one per line)">
                      <textarea
                        className={`${inputClass} min-h-16`}
                        value={p.features}
                        onChange={(e) => setPackage(tier, { features: e.target.value })}
                        placeholder={'Source code included\nResponsive design'}
                      />
                    </Field>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          <h2 className="font-display text-lg font-semibold text-slate-900">Visibility</h2>
          <div className="mt-3 flex gap-4">
            {(['draft', 'active'] as const).map((s) => (
              <label key={s} className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="radio"
                  name="status"
                  checked={status === s}
                  onChange={() => setStatus(s)}
                  className="accent-brand-600"
                />
                {s === 'draft' ? 'Save as draft' : 'Publish immediately'}
              </label>
            ))}
          </div>
        </section>

        {error ? <Alert tone="error">{error}</Alert> : null}

        <div className="flex items-center justify-end gap-3">
          <Link
            href="/dashboard/gigs"
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:border-brand-300 hover:text-brand-600"
          >
            Cancel
          </Link>
          <Button type="button" disabled={submitting} onClick={submit}>
            {submitting ? 'Creating…' : 'Create service'}
          </Button>
        </div>
      </div>
    </main>
  );
}

export default function NewGigPage() {
  return (
    <RequireAuth>
      <NewGigContent />
    </RequireAuth>
  );
}
