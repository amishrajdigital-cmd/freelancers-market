'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, ApiError } from '@/lib/api';
import { RequireAuth } from '@/components/require-auth';
import { Alert, Button, Field, inputClass } from '@/components/ui';
import { useAuth } from '@/lib/auth';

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

function NewProjectContent() {
  const { role } = useAuth();
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [budgetMin, setBudgetMin] = useState('');
  const [budgetMax, setBudgetMax] = useState('');
  const [deadline, setDeadline] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  if (role === 'freelancer') {
    return (
      <Alert tone="info">
        Projects are posted by clients looking to hire.{' '}
        <button type="button" className="font-semibold underline" onClick={() => router.push('/projects')}>
          Browse open projects
        </button>{' '}
        to submit a proposal instead.
      </Alert>
    );
  }

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiFetch<{ project: { slug: string } }>('/projects', {
        method: 'POST',
        body: {
          title: title.trim(),
          description: description.trim(),
          ...(categoryId ? { category_id: categoryId } : {}),
          ...(selectedSkills.length > 0 ? { skill_ids: selectedSkills } : {}),
          ...(budgetMin ? { budget_min_cents: Math.round(Number(budgetMin) * 100) } : {}),
          ...(budgetMax ? { budget_max_cents: Math.round(Number(budgetMax) * 100) } : {}),
          ...(deadline ? { deadline } : {}),
          status: 'open'
        }
      });
      router.push(`/projects/${result.project.slug}`);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not publish your project. Please try again.'
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {error ? <Alert tone="error">{error}</Alert> : null}

        <Field label="Project title" hint="8–120 characters.">
          <input
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            minLength={8}
            maxLength={120}
            placeholder="Build a SaaS analytics dashboard"
          />
        </Field>

        <Field label="Project brief" hint="Describe the work, deliverables and requirements (50–10000 characters).">
          <textarea
            className={`${inputClass} min-h-40`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            minLength={50}
            maxLength={10000}
            placeholder="What needs to be built, for whom, and what does success look like?"
          />
        </Field>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Category">
            <select className={inputClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Select a category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Deadline (optional)">
            <input
              className={inputClass}
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </Field>
        </div>

        <Field label="Skills (optional, up to 10)">
          <div className="flex flex-wrap gap-2">
            {skills.map((s) => {
              const selected = selectedSkills.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    setSelectedSkills((current) =>
                      selected
                        ? current.filter((id) => id !== s.id)
                        : current.length < 10
                          ? [...current, s.id]
                          : current
                    )
                  }
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${selected ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300'}`}
                >
                  {s.name}
                </button>
              );
            })}
          </div>
        </Field>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Budget minimum (₹, optional)">
            <input
              className={inputClass}
              inputMode="numeric"
              value={budgetMin}
              onChange={(e) => setBudgetMin(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="25000"
            />
          </Field>
          <Field label="Budget maximum (₹, optional)">
            <input
              className={inputClass}
              inputMode="numeric"
              value={budgetMax}
              onChange={(e) => setBudgetMax(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="100000"
            />
          </Field>
        </div>

        <Button type="submit" full disabled={submitting}>
          {submitting ? 'Publishing…' : 'Publish project'}
        </Button>
      </form>
    </div>
  );
}

export default function NewProjectPage() {
  return (
    <RequireAuth>
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <header className="mb-8">
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            Post a project
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Describe the work and receive proposals from freelancers.
          </p>
        </header>
        <NewProjectContent />
      </main>
    </RequireAuth>
  );
}
