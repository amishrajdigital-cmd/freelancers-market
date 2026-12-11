'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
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
    hourly_rate_cents: number | null;
    experience_level: 'entry' | 'intermediate' | 'expert' | null;
    languages: string[];
  };
  skills: { slug: string }[];
  completion: { percent: number; missing: string[] };
}

const AVAILABLE_SKILLS = [
  { slug: 'react', name: 'React' },
  { slug: 'nextjs', name: 'Next.js' },
  { slug: 'nodejs', name: 'Node.js' },
  { slug: 'typescript', name: 'TypeScript' },
  { slug: 'python', name: 'Python' },
  { slug: 'figma', name: 'Figma' },
  { slug: 'ui-ux-design', name: 'UI/UX Design' },
  { slug: 'copywriting', name: 'Copywriting' },
  { slug: 'seo', name: 'SEO' },
  { slug: 'video-editing', name: 'Video Editing' }
];

function OnboardingForm() {
  const { role, refreshUser } = useAuth();
  const router = useRouter();
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState({
    full_name: '',
    headline: '',
    bio: '',
    country: '',
    city: '',
    company_name: '',
    company_description: '',
    website: '',
    industry: '',
    hourly_rate: '',
    experience_level: 'intermediate' as 'entry' | 'intermediate' | 'expert',
    languages: ''
  });
  const [skills, setSkills] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<ProfileResponse>('/me/profile')
      .then((data) => {
        setForm((f) => ({
          ...f,
          full_name: data.profile.full_name ?? '',
          headline: data.profile.headline ?? '',
          bio: data.profile.bio ?? '',
          country: data.profile.country ?? '',
          city: data.profile.city ?? '',
          company_name: (data.profile as unknown as { company_name?: string }).company_name ?? '',
          company_description:
            (data.profile as unknown as { company_description?: string }).company_description ?? '',
          website: (data.profile as unknown as { website?: string }).website ?? '',
          industry: (data.profile as unknown as { industry?: string }).industry ?? '',
          hourly_rate: data.profile.hourly_rate_cents
            ? String(Math.round(data.profile.hourly_rate_cents / 100))
            : '',
          experience_level: data.profile.experience_level ?? 'intermediate',
          languages: data.profile.languages.join(', ')
        }));
        setSkills(data.skills.map((s) => s.slug));
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const patch: Record<string, unknown> = {
        full_name: form.full_name,
        country: form.country || undefined,
        city: form.city || undefined,
        languages: form.languages
          .split(',')
          .map((l) => l.trim())
          .filter(Boolean)
      };

      if (role === 'freelancer') {
        patch.headline = form.headline;
        patch.bio = form.bio;
        patch.experience_level = form.experience_level;
        patch.hourly_rate_cents = form.hourly_rate ? Math.round(Number(form.hourly_rate) * 100) : undefined;
      } else {
        patch.company_name = form.company_name || undefined;
        patch.company_description = form.company_description || undefined;
        patch.website = form.website || undefined;
        patch.industry = form.industry || undefined;
      }

      await apiFetch('/me/profile', { method: 'PUT', body: patch });
      if (role === 'freelancer' && skills.length > 0) {
        await apiFetch('/me/skills', { method: 'PUT', body: { skill_slugs: skills } });
      }
      await refreshUser();
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save your profile.');
    } finally {
      setPending(false);
    }
  }

  if (!loaded) {
    return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />;
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error ? <Alert tone="error">{error}</Alert> : null}

      <Field label="Full name">
        <input className={inputClass} value={form.full_name} onChange={(e) => set('full_name', e.target.value)} required minLength={2} />
      </Field>

      {role === 'freelancer' ? (
        <>
          <Field label="Professional headline">
            <input className={inputClass} value={form.headline} onChange={(e) => set('headline', e.target.value)} placeholder="e.g. Full-stack developer for marketplaces" maxLength={120} />
          </Field>
          <Field label="Bio" hint="At least 50 characters for a complete profile.">
            <textarea className={`${inputClass} min-h-28`} value={form.bio} onChange={(e) => set('bio', e.target.value)} maxLength={2000} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Hourly rate (₹)">
              <input className={inputClass} type="number" min="0" value={form.hourly_rate} onChange={(e) => set('hourly_rate', e.target.value)} />
            </Field>
            <Field label="Experience level">
              <select className={inputClass} value={form.experience_level} onChange={(e) => set('experience_level', e.target.value)}>
                <option value="entry">Entry</option>
                <option value="intermediate">Intermediate</option>
                <option value="expert">Expert</option>
              </select>
            </Field>
          </div>
          <Field label="Skills" hint="Pick up to 20 skills.">
            <div className="flex flex-wrap gap-2">
              {AVAILABLE_SKILLS.map((skill) => {
                const selected = skills.includes(skill.slug);
                return (
                  <button
                    key={skill.slug}
                    type="button"
                    onClick={() =>
                      setSkills((prev) =>
                        selected ? prev.filter((s) => s !== skill.slug) : [...prev, skill.slug]
                      )
                    }
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                      selected
                        ? 'border-brand-600 bg-brand-50 text-brand-700'
                        : 'border-slate-300 text-slate-600 hover:border-slate-400'
                    }`}
                  >
                    {skill.name}
                  </button>
                );
              })}
            </div>
          </Field>
        </>
      ) : (
        <>
          <Field label="Company name">
            <input className={inputClass} value={form.company_name} onChange={(e) => set('company_name', e.target.value)} maxLength={120} />
          </Field>
          <Field label="Company description">
            <textarea className={`${inputClass} min-h-24`} value={form.company_description} onChange={(e) => set('company_description', e.target.value)} maxLength={2000} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Website">
              <input className={inputClass} type="url" value={form.website} onChange={(e) => set('website', e.target.value)} placeholder="https://" />
            </Field>
            <Field label="Industry">
              <input className={inputClass} value={form.industry} onChange={(e) => set('industry', e.target.value)} maxLength={80} />
            </Field>
          </div>
        </>
      )}

      <div className="grid grid-cols-2 gap-4">
        <Field label="Country">
          <input className={inputClass} value={form.country} onChange={(e) => set('country', e.target.value)} maxLength={60} />
        </Field>
        <Field label="City">
          <input className={inputClass} value={form.city} onChange={(e) => set('city', e.target.value)} maxLength={60} />
        </Field>
      </div>

      <Field label="Languages" hint="Comma separated, e.g. English, Hindi">
        <input className={inputClass} value={form.languages} onChange={(e) => set('languages', e.target.value)} />
      </Field>

      <Button type="submit" full disabled={pending}>
        {pending ? 'Saving…' : 'Save and continue'}
      </Button>
    </form>
  );
}

export default function OnboardingPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
        Complete your profile
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        A complete profile builds trust and gets you hired — or helps you hire — faster.
      </p>
      <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-8 shadow-card">
        <RequireAuth>
          <OnboardingForm />
        </RequireAuth>
      </div>
    </div>
  );
}
