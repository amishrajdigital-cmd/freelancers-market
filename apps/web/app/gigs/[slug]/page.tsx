'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { formatPrice } from '@/components/gig-card';
import { Alert } from '@/components/ui';
import { useAuth } from '@/lib/auth';

interface Package {
  id: string;
  tier: 'basic' | 'standard' | 'premium';
  name: string;
  description: string;
  price_cents: number;
  delivery_days: number;
  revisions: number;
  features: string[];
}

interface GigDetail {
  gig: {
    id: string;
    title: string;
    slug: string;
    description: string;
    price_cents: number;
    delivery_days: number;
    revisions: number;
    status: string;
    avg_rating: number | null;
    review_count: number;
  };
  packages: Package[];
  freelancer_id: string;
  is_owner: boolean;
}

interface FreelancerPublic {
  profile: {
    id: string;
    full_name: string | null;
    headline: string | null;
    is_verified: boolean;
    city: string | null;
    country: string | null;
    hourly_rate_cents: number | null;
  };
}

export default function GigDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [data, setData] = useState<GigDetail | null>(null);
  const [seller, setSeller] = useState<FreelancerPublic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedTier, setSelectedTier] = useState<'basic' | 'standard' | 'premium'>('basic');
  const [saveState, setSaveState] = useState<'idle' | 'saved' | 'error'>('idle');
  const [ordering, setOrdering] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportMessage, setReportMessage] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const router = useRouter();
  const { user, role } = useAuth();

  const placeOrder = async () => {
    if (!data || !pkg) return;
    setOrdering(true);
    setOrderError(null);
    try {
      const result = await apiFetch<{ order: { id: string } }>('/orders', {
        method: 'POST',
        body: { gig_id: data.gig.id, package_id: pkg.id }
      });
      router.push(`/dashboard/orders/${result.order.id}`);
    } catch (err) {
      setOrderError(
        err instanceof Error ? err.message : 'The order could not be placed. Please try again.'
      );
    } finally {
      setOrdering(false);
    }
  };

  const submitReport = async () => {
    if (!data || reportReason.trim().length < 3) return;
    setReportBusy(true);
    setReportMessage(null);
    setReportError(null);
    try {
      await apiFetch('/reports', {
        method: 'POST',
        body: {
          entity_type: 'gig',
          entity_id: data.gig.id,
          reason: reportReason.trim(),
          details: reportDetails.trim() || undefined
        }
      });
      setReportReason('');
      setReportDetails('');
      setReportMessage('Thanks — the trust & safety team will review your report.');
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'The report could not be submitted.');
    } finally {
      setReportBusy(false);
    }
  };

  useEffect(() => {
    apiFetch<GigDetail>(`/gigs/${slug}`)
      .then((d) => {
        setData(d);
        return apiFetch<FreelancerPublic>(`/freelancers/${d.freelancer_id}`);
      })
      .then((f) => setSeller(f))
      .catch(() => setError('This listing could not be found or is not available.'));
  }, [slug]);

  if (error) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-20 text-center">
        <Alert tone="error">{error}</Alert>
        <p className="mt-6 text-sm">
          <Link href="/gigs" className="font-semibold text-brand-600">Back to explore</Link>
        </p>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        <div className="h-8 w-2/3 animate-pulse rounded bg-slate-100" />
        <div className="mt-6 h-64 animate-pulse rounded-2xl bg-slate-100" />
      </main>
    );
  }

  const pkg = data.packages.find((p) => p.tier === selectedTier) ?? data.packages[0];

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <nav className="mb-4 text-sm text-slate-500">
        <Link href="/gigs" className="hover:text-brand-600">Services</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">{data.gig.title}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {data.gig.title}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-500">
            {data.gig.review_count > 0 && data.gig.avg_rating !== null ? (
              <span className="font-medium text-slate-700">
                ★ {data.gig.avg_rating.toFixed(1)} ({data.gig.review_count} reviews)
              </span>
            ) : (
              <span>New listing</span>
            )}
            <span>· {data.gig.delivery_days}-day delivery</span>
            <span>· {data.gig.revisions} revision{data.gig.revisions === 1 ? '' : 's'}</span>
          </div>

          <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="font-display text-lg font-semibold text-slate-900">About this service</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">
              {data.gig.description}
            </p>
          </section>

          {user && !data.is_owner ? (
            <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
              <h2 className="font-display text-lg font-semibold text-slate-900">Report this listing</h2>
              {reportMessage ? <p className="mt-3 text-sm text-emerald-700">{reportMessage}</p> : null}
              {reportError ? <p className="mt-3 text-sm text-red-600">{reportError}</p> : null}
              <form
                className="mt-3 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitReport();
                }}
              >
                <input
                  type="text"
                  value={reportReason}
                  onChange={(event) => setReportReason(event.target.value)}
                  placeholder="Reason (e.g. spam, misleading content)"
                  minLength={3}
                  maxLength={500}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
                />
                <textarea
                  value={reportDetails}
                  onChange={(event) => setReportDetails(event.target.value)}
                  placeholder="Additional details (optional)"
                  rows={3}
                  maxLength={2000}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={reportBusy || reportReason.trim().length < 3}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-red-300 hover:text-red-600 disabled:opacity-60"
                >
                  Submit report
                </button>
              </form>
            </section>
          ) : null}
        </div>

        <aside className="space-y-6">
          {data.packages.length > 1 ? (
            <div className="flex rounded-lg border border-slate-200 p-1">
              {(['basic', 'standard', 'premium'] as const)
                .filter((tier) => data.packages.some((p) => p.tier === tier))
                .map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setSelectedTier(tier)}
                    className={`flex-1 rounded-md py-1.5 text-xs font-semibold capitalize transition ${selectedTier === tier ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-brand-600'}`}
                  >
                    {tier}
                  </button>
                ))}
            </div>
          ) : null}

          {pkg ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-semibold capitalize text-slate-700">{pkg.tier} package</span>
                <span className="font-display text-2xl font-bold text-slate-900">
                  {formatPrice(pkg.price_cents)}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600">{pkg.description}</p>
              <ul className="mt-4 space-y-1.5 text-sm text-slate-600">
                <li>⏱ {pkg.delivery_days}-day delivery</li>
                <li>🔄 {pkg.revisions} revision{pkg.revisions === 1 ? '' : 's'}</li>
                {pkg.features.map((f) => (
                  <li key={f}>✓ {f}</li>
                ))}
              </ul>
              {data.is_owner ? (
                <p className="mt-5 rounded-lg bg-brand-50 px-4 py-2.5 text-center text-xs font-medium text-brand-700">
                  This is your listing — manage it from{' '}
                  <Link href="/dashboard/gigs" className="underline">your dashboard</Link>.
                </p>
              ) : user ? (
                <div className="mt-5 space-y-2">
                  {orderError ? <p className="text-xs text-red-600">{orderError}</p> : null}
                  <button
                    type="button"
                    disabled={ordering || role !== 'client'}
                    onClick={() => void placeOrder()}
                    className="w-full rounded-lg bg-brand-600 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {ordering
                      ? 'Placing order…'
                      : role === 'client'
                        ? `Continue with ${formatPrice(pkg.price_cents)}`
                        : 'Freelancer accounts cannot place orders'}
                  </button>
                  <button
                    type="button"
                    className="w-full rounded-lg border border-slate-200 py-2 text-xs font-medium text-slate-600 transition hover:border-brand-300 hover:text-brand-600"
                    onClick={() => {
                      apiFetch(`/gigs/${data.gig.id}/save`, { method: 'POST' })
                        .then(() => setSaveState('saved'))
                        .catch(() => setSaveState('error'));
                    }}
                  >
                    {saveState === 'saved' ? 'Saved to favourites ✓' : 'Save to favourites'}
                  </button>
                  {saveState === 'error' ? (
                    <p className="text-xs text-red-600">Could not save this listing.</p>
                  ) : null}
                </div>
              ) : (
                <p className="mt-5 text-center text-xs text-slate-500">
                  <Link href="/signin" className="font-semibold text-brand-600">Sign in</Link> to order or save
                </p>
              )}
            </div>
          ) : null}

          {seller ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700">
                  {(seller.profile.full_name ?? 'F').slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {seller.profile.full_name ?? 'Freelancer'}
                    {seller.profile.is_verified ? (
                      <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">Verified</span>
                    ) : null}
                  </p>
                  <p className="text-xs text-slate-500">{seller.profile.headline ?? 'Freelancer'}</p>
                </div>
              </div>
              <Link
                href={`/freelancers/${seller.profile.id}`}
                className="mt-4 block rounded-lg border border-slate-200 py-2 text-center text-xs font-medium text-slate-600 transition hover:border-brand-300 hover:text-brand-600"
              >
                View profile
              </Link>
            </div>
          ) : null}
        </aside>
      </div>
    </main>
  );
}
