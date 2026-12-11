'use client';

import Link from 'next/link';

export interface GigCardData {
  slug: string;
  title: string;
  status?: string;
  price_cents: number;
  delivery_days: number;
  avg_rating: number | null;
  review_count: number;
  cover_image_path?: string | null;
  freelancer?: {
    full_name: string | null;
    avatar_url?: string | null;
    is_verified?: boolean;
  };
}

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  paused: 'Paused',
  removed: 'Unavailable'
};

function formatInr(cents: number): string {
  return `₹${(cents / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export function GigCard({ gig }: { gig: GigCardData }) {
  const name = gig.freelancer?.full_name ?? 'Freelancer';
  const unavailable = gig.status !== undefined && gig.status !== 'active';
  const statusLabel = gig.status ? STATUS_LABELS[gig.status] : undefined;
  const body = (
    <>
      <div className="flex h-36 items-center justify-center bg-gradient-to-br from-brand-50 to-violet-50 text-3xl font-semibold text-brand-300">
        {gig.title.slice(0, 2).toUpperCase()}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-sm font-semibold text-slate-900 group-hover:text-brand-700">
            {gig.title}
          </h3>
          {unavailable && statusLabel ? (
            <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
              {statusLabel}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-[10px] font-bold text-brand-700">
            {name.slice(0, 1).toUpperCase()}
          </span>
          <span className="truncate">{name}</span>
          {gig.freelancer?.is_verified ? (
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
              Verified
            </span>
          ) : null}
        </div>
        <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3">
          <span className="text-xs text-slate-500">
            {gig.review_count > 0 && gig.avg_rating !== null
              ? `★ ${gig.avg_rating.toFixed(1)} (${gig.review_count})`
              : 'New listing'}
          </span>
          <span className="text-sm font-bold text-slate-900">
            {formatInr(gig.price_cents)}
            <span className="ml-1 text-xs font-normal text-slate-400">
              · {gig.delivery_days}d
            </span>
          </span>
        </div>
      </div>
    </>
  );

  if (unavailable) {
    return (
      <div
        aria-disabled="true"
        className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white opacity-70 shadow-card"
      >
        {body}
      </div>
    );
  }

  return (
    <Link
      href={`/gigs/${gig.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lg"
    >
      {body}
    </Link>
  );
}

export function formatPrice(cents: number): string {
  return formatInr(cents);
}

export function GigCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="h-36 animate-pulse bg-slate-100" />
      <div className="space-y-3 p-4">
        <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
        <div className="h-4 w-1/3 animate-pulse rounded bg-slate-100" />
      </div>
    </div>
  );
}
