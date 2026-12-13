'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { RequireAuth } from '@/components/require-auth';
import { Alert, ProgressBar } from '@/components/ui';

interface ProfileResponse {
  profile: {
    role: 'client' | 'freelancer';
    full_name: string | null;
    headline: string | null;
    bio: string | null;
    country: string | null;
    hourly_rate_cents: number | null;
    is_verified: boolean;
  };
  skills: { name: string }[];
  portfolio: { id: string; title: string }[];
  completion: { percent: number; missing: string[] };
}

const MISSING_LABELS: Record<string, string> = {
  full_name: 'Full name',
  profile_photo: 'Profile photo',
  headline: 'Headline',
  bio: 'Bio',
  hourly_rate: 'Hourly rate',
  experience_level: 'Experience level',
  languages: 'Languages',
  location: 'Location',
  skills: 'Skills',
  education: 'Education',
  portfolio: 'Portfolio',
  company_name: 'Company name',
  company_description: 'Company description',
  industry: 'Industry',
  website: 'Website'
};

const LINKS: Record<'client' | 'freelancer', { href: string; label: string; description: string }[]> = {
  client: [
    { href: '/projects/new', label: 'Post a project', description: 'Describe the work and receive proposals' },
    { href: '/dashboard/projects', label: 'My projects', description: 'Track proposals and hire freelancers' },
    { href: '/dashboard/orders', label: 'My orders', description: 'Track services you ordered and their deliveries' },
    { href: '/dashboard/messages', label: 'Messages', description: 'Chat with freelancers about your work' },
    { href: '/dashboard/notifications', label: 'Notifications', description: 'Order updates and new messages' },
    { href: '/settings/profile', label: 'Profile settings', description: 'Company details, location and website' },
    { href: '/gigs', label: 'Explore services', description: 'Find freelancers for your next project' },
    { href: '/saved', label: 'Saved items', description: 'Services and freelancers you bookmarked' },
    { href: '/onboarding', label: 'Complete onboarding', description: 'Finish your client profile' }
  ],
  freelancer: [
    { href: '/projects', label: 'Find projects', description: 'Browse open briefs and submit proposals' },
    { href: '/dashboard/proposals', label: 'My proposals', description: 'Track your bids and withdraw pending ones' },
    { href: '/dashboard/gigs', label: 'My services', description: 'Create, publish and manage your listings' },
    { href: '/dashboard/orders', label: 'Orders for you', description: 'Incoming orders and deliveries' },
    { href: '/dashboard/messages', label: 'Messages', description: 'Chat with clients about your work' },
    { href: '/dashboard/notifications', label: 'Notifications', description: 'Order updates and new messages' },
    { href: '/settings/profile', label: 'Profile settings', description: 'Skills, rates, education, portfolio' },
    { href: '/saved', label: 'Saved items', description: 'Services and freelancers you bookmarked' },
    { href: '/onboarding', label: 'Complete onboarding', description: 'Finish your freelancer profile' }
  ]
};

function DashboardContent() {
  const { user } = useAuth();
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<ProfileResponse>('/me/profile')
      .then(setData)
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : 'Could not load your profile.')
      );
  }, []);

  if (error) {
    return <Alert tone="error">{error}</Alert>;
  }
  if (!data) {
    return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />;
  }

  const role = data.profile.role;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              {data.profile.full_name ?? user?.email}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {role === 'freelancer'
                ? (data.profile.headline ?? 'Add a professional headline')
                : 'Client account'}{' '}
              {data.profile.is_verified ? '· ✓ Verified' : ''}
            </p>
          </div>
          <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-brand-700">
            {role}
          </span>
        </div>
        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between text-sm">
            <span className="font-medium text-slate-700">Profile completion</span>
            <span className="text-slate-500">{data.completion.percent}%</span>
          </div>
          <ProgressBar percent={data.completion.percent} />
          {data.completion.missing.length > 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              Missing:{' '}
              {data.completion.missing.map((m) => MISSING_LABELS[m] ?? m).join(', ')}.{' '}
              <Link href="/onboarding" className="font-medium text-brand-600 underline">
                Complete your profile
              </Link>
            </p>
          ) : (
            <p className="mt-2 text-sm text-emerald-600">Your profile is complete.</p>
          )}
        </div>
      </section>

      {role === 'freelancer' && data.skills.length > 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          <h3 className="font-semibold text-slate-900">Skills</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {data.skills.map((s) => (
              <span key={s.name} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                {s.name}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {LINKS[role].map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="group rounded-xl border border-slate-200 bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:border-brand-300"
          >
            <h3 className="font-semibold text-slate-900 group-hover:text-brand-700">{link.label}</h3>
            <p className="mt-1 text-sm text-slate-500">{link.description}</p>
          </Link>
        ))}
      </section>

      <section className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
        <h3 className="font-semibold text-slate-700">Marketplace is coming online phase by phase</h3>
        <p className="mx-auto mt-2 max-w-lg text-sm text-slate-500">
          Browsing gigs, posting projects, orders and messaging unlock as those phases ship.
          Your profile is the foundation — complete it now so you are ready on day one.
        </p>
      </section>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">Dashboard</h1>
      <div className="mt-8">
        <RequireAuth>
          <DashboardContent />
        </RequireAuth>
      </div>
    </div>
  );
}
