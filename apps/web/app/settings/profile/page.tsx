'use client';

import { useEffect, useState } from 'react';
import { apiFetch, ApiError } from '@/lib/api';
import { RequireAuth } from '@/components/require-auth';
import { Alert, Button, Field, inputClass } from '@/components/ui';

interface ProfileResponse {
  profile: {
    role: 'client' | 'freelancer';
    full_name: string | null;
    headline: string | null;
    bio: string | null;
    country: string | null;
    city: string | null;
    company_name: string | null;
    company_description: string | null;
    website: string | null;
    industry: string | null;
    hourly_rate_cents: number | null;
    experience_level: 'entry' | 'intermediate' | 'expert' | null;
    languages: string[];
    availability: 'available' | 'limited' | 'unavailable';
  };
  skills: { slug: string; name: string }[];
  education: {
    id: string;
    school: string;
    degree: string | null;
    start_year: number | null;
    end_year: number | null;
  }[];
  portfolio: { id: string; title: string; project_url: string | null }[];
  completion: { percent: number; missing: string[] };
}

function SettingsContent() {
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [education, setEducation] = useState<ProfileResponse['education']>([]);
  const [portfolio, setPortfolio] = useState<ProfileResponse['portfolio']>([]);
  const [newEducation, setNewEducation] = useState({ school: '', degree: '' });
  const [newPortfolio, setNewPortfolio] = useState({ title: '', project_url: '' });
  const [status, setStatus] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [pending, setPending] = useState(false);

  async function reload() {
    const data = await apiFetch<ProfileResponse>('/me/profile');
    setData(data);
    setEducation(data.education);
    setPortfolio(data.portfolio);
    setForm({
      full_name: data.profile.full_name ?? '',
      headline: data.profile.headline ?? '',
      bio: data.profile.bio ?? '',
      country: data.profile.country ?? '',
      city: data.profile.city ?? '',
      company_name: data.profile.company_name ?? '',
      company_description: data.profile.company_description ?? '',
      website: data.profile.website ?? '',
      industry: data.profile.industry ?? '',
      hourly_rate: data.profile.hourly_rate_cents
        ? String(Math.round(data.profile.hourly_rate_cents / 100))
        : '',
      experience_level: data.profile.experience_level ?? 'intermediate',
      languages: data.profile.languages.join(', '),
      availability: data.profile.availability
    });
  }

  useEffect(() => {
    reload().catch(() => setStatus({ tone: 'error', message: 'Could not load your profile.' }));
  }, []);

  function set(key: string, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setStatus(null);
    try {
      const patch: Record<string, unknown> = {
        full_name: form.full_name,
        bio: form.bio || undefined,
        country: form.country || undefined,
        city: form.city || undefined,
        languages: (form.languages ?? '').split(',').map((l) => l.trim()).filter(Boolean),
        availability: form.availability
      };
      if (data?.profile.role === 'freelancer') {
        patch.headline = form.headline || undefined;
        patch.experience_level = form.experience_level;
        patch.hourly_rate_cents = form.hourly_rate
          ? Math.round(Number(form.hourly_rate) * 100)
          : undefined;
      } else {
        patch.company_name = form.company_name || undefined;
        patch.company_description = form.company_description || undefined;
        patch.website = form.website || undefined;
        patch.industry = form.industry || undefined;
      }
      await apiFetch('/me/profile', { method: 'PUT', body: patch });
      await reload();
      setStatus({ tone: 'success', message: 'Profile saved.' });
    } catch (err) {
      setStatus({ tone: 'error', message: err instanceof ApiError ? err.message : 'Save failed.' });
    } finally {
      setPending(false);
    }
  }

  async function addEducation(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/me/education', {
        method: 'POST',
        body: { school: newEducation.school, degree: newEducation.degree || undefined }
      });
      setNewEducation({ school: '', degree: '' });
      await reload();
    } catch (err) {
      setStatus({ tone: 'error', message: err instanceof ApiError ? err.message : 'Save failed.' });
    }
  }

  async function addPortfolio(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/me/portfolio', {
        method: 'POST',
        body: {
          title: newPortfolio.title,
          project_url: newPortfolio.project_url || undefined
        }
      });
      setNewPortfolio({ title: '', project_url: '' });
      await reload();
    } catch (err) {
      setStatus({ tone: 'error', message: err instanceof ApiError ? err.message : 'Save failed.' });
    }
  }

  async function remove(kind: 'education' | 'portfolio', id: string) {
    try {
      await apiFetch(`/me/${kind}/${id}`, { method: 'DELETE' });
      await reload();
    } catch (err) {
      setStatus({ tone: 'error', message: err instanceof ApiError ? err.message : 'Delete failed.' });
    }
  }

  if (!data) {
    return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />;
  }

  return (
    <div className="space-y-8">
      {status ? <Alert tone={status.tone}>{status.message}</Alert> : null}

      <form onSubmit={saveProfile} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
        <h2 className="font-display text-lg font-semibold text-slate-900">Profile details</h2>
        <Field label="Full name">
          <input className={inputClass} value={form.full_name ?? ''} onChange={(e) => set('full_name', e.target.value)} minLength={2} required />
        </Field>
        {data.profile.role === 'freelancer' ? (
          <>
            <Field label="Headline">
              <input className={inputClass} value={form.headline ?? ''} onChange={(e) => set('headline', e.target.value)} maxLength={120} />
            </Field>
            <Field label="Bio">
              <textarea className={`${inputClass} min-h-28`} value={form.bio ?? ''} onChange={(e) => set('bio', e.target.value)} maxLength={2000} />
            </Field>
            <div className="grid grid-cols-3 gap-4">
              <Field label="Hourly rate (₹)">
                <input className={inputClass} type="number" min="0" value={form.hourly_rate ?? ''} onChange={(e) => set('hourly_rate', e.target.value)} />
              </Field>
              <Field label="Experience">
                <select className={inputClass} value={form.experience_level ?? 'intermediate'} onChange={(e) => set('experience_level', e.target.value)}>
                  <option value="entry">Entry</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="expert">Expert</option>
                </select>
              </Field>
              <Field label="Availability">
                <select className={inputClass} value={form.availability ?? 'available'} onChange={(e) => set('availability', e.target.value)}>
                  <option value="available">Available</option>
                  <option value="limited">Limited</option>
                  <option value="unavailable">Unavailable</option>
                </select>
              </Field>
            </div>
          </>
        ) : (
          <>
            <Field label="Company name">
              <input className={inputClass} value={form.company_name ?? ''} onChange={(e) => set('company_name', e.target.value)} maxLength={120} />
            </Field>
            <Field label="Company description">
              <textarea className={`${inputClass} min-h-24`} value={form.company_description ?? ''} onChange={(e) => set('company_description', e.target.value)} maxLength={2000} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Website">
                <input className={inputClass} type="url" value={form.website ?? ''} onChange={(e) => set('website', e.target.value)} placeholder="https://" />
              </Field>
              <Field label="Industry">
                <input className={inputClass} value={form.industry ?? ''} onChange={(e) => set('industry', e.target.value)} maxLength={80} />
              </Field>
            </div>
          </>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field label="Country">
            <input className={inputClass} value={form.country ?? ''} onChange={(e) => set('country', e.target.value)} maxLength={60} />
          </Field>
          <Field label="City">
            <input className={inputClass} value={form.city ?? ''} onChange={(e) => set('city', e.target.value)} maxLength={60} />
          </Field>
        </div>
        <Field label="Languages" hint="Comma separated">
          <input className={inputClass} value={form.languages ?? ''} onChange={(e) => set('languages', e.target.value)} />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save profile'}
        </Button>
      </form>

      {data.profile.role === 'freelancer' ? (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="font-display text-lg font-semibold text-slate-900">Education</h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {education.map((e) => (
                <li key={e.id} className="flex items-center justify-between py-2 text-sm">
                  <span>
                    <span className="font-medium text-slate-800">{e.school}</span>
                    {e.degree ? <span className="text-slate-500"> · {e.degree}</span> : null}
                  </span>
                  <button type="button" onClick={() => void remove('education', e.id)} className="text-xs font-medium text-red-600 hover:underline">
                    Remove
                  </button>
                </li>
              ))}
              {education.length === 0 ? <li className="py-2 text-sm text-slate-500">No education added yet.</li> : null}
            </ul>
            <form onSubmit={addEducation} className="mt-4 flex flex-wrap items-end gap-3">
              <div className="min-w-40 flex-1">
                <Field label="School">
                  <input className={inputClass} value={newEducation.school} onChange={(e) => setNewEducation((s) => ({ ...s, school: e.target.value }))} minLength={2} required />
                </Field>
              </div>
              <div className="min-w-40 flex-1">
                <Field label="Degree">
                  <input className={inputClass} value={newEducation.degree} onChange={(e) => setNewEducation((s) => ({ ...s, degree: e.target.value }))} maxLength={120} />
                </Field>
              </div>
              <Button>Add</Button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="font-display text-lg font-semibold text-slate-900">Portfolio</h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {portfolio.map((p) => (
                <li key={p.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="font-medium text-slate-800">{p.title}</span>
                  <button type="button" onClick={() => void remove('portfolio', p.id)} className="text-xs font-medium text-red-600 hover:underline">
                    Remove
                  </button>
                </li>
              ))}
              {portfolio.length === 0 ? <li className="py-2 text-sm text-slate-500">No portfolio items yet.</li> : null}
            </ul>
            <form onSubmit={addPortfolio} className="mt-4 flex flex-wrap items-end gap-3">
              <div className="min-w-40 flex-1">
                <Field label="Project title">
                  <input className={inputClass} value={newPortfolio.title} onChange={(e) => setNewPortfolio((s) => ({ ...s, title: e.target.value }))} minLength={3} required />
                </Field>
              </div>
              <div className="min-w-40 flex-1">
                <Field label="Project URL">
                  <input className={inputClass} type="url" value={newPortfolio.project_url} onChange={(e) => setNewPortfolio((s) => ({ ...s, project_url: e.target.value }))} placeholder="https://" />
                </Field>
              </div>
              <Button>Add</Button>
            </form>
            <p className="mt-3 text-xs text-slate-500">
              Image uploads to Supabase Storage are wired in a later step; you can reference an
              external project URL for now.
            </p>
          </section>
        </>
      ) : null}
    </div>
  );
}

export default function ProfileSettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">Profile settings</h1>
      <div className="mt-8">
        <RequireAuth>
          <SettingsContent />
        </RequireAuth>
      </div>
    </div>
  );
}
