'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { RequireAuth } from '@/components/require-auth';
import { Alert } from '@/components/ui';

interface OwnProposal {
  id: string;
  cover_letter: string;
  bid_cents: number;
  delivery_days: number;
  status: string;
  created_at: string;
  project: {
    id: string;
    slug: string;
    title: string;
    status: string;
  };
}

const PROPOSAL_STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700',
  accepted: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-slate-100 text-slate-600',
  withdrawn: 'bg-slate-100 text-slate-600'
};

const PROPOSAL_STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  accepted: 'Accepted 🎉',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn'
};

function formatInr(cents: number): string {
  return `₹${(cents / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function MyProposalsContent() {
  const [proposals, setProposals] = useState<OwnProposal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ proposals: OwnProposal[] }>('/me/proposals');
      setProposals(data.proposals);
      setError(null);
    } catch {
      setError('Your proposals could not be loaded. Please try again.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const withdraw = async (proposalId: string) => {
    setNotice(null);
    setError(null);
    try {
      await apiFetch(`/proposals/${proposalId}/withdraw`, { method: 'POST' });
      setNotice('Your proposal has been withdrawn.');
      await load();
    } catch {
      setError('The proposal could not be withdrawn. Please try again.');
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">My proposals</h1>
        <p className="mt-1 text-sm text-slate-500">
          {proposals ? `${proposals.length} proposal${proposals.length === 1 ? '' : 's'}` : 'Loading…'}
        </p>
      </header>

      {notice ? <div className="mb-4"><Alert tone="success">{notice}</Alert></div> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      {!proposals && !error ? <div className="h-40 animate-pulse rounded-2xl bg-slate-100" /> : null}

      {proposals && proposals.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">No proposals yet</h2>
          <p className="mt-2 text-sm text-slate-500">
            Browse open projects and send your first proposal.
          </p>
          <div className="mt-6">
            <Link
              href="/projects"
              className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              Browse projects
            </Link>
          </div>
        </div>
      ) : null}

      {proposals && proposals.length > 0 ? (
        <ul className="space-y-4">
          {proposals.map((proposal) => (
            <li key={proposal.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${PROPOSAL_STATUS_STYLES[proposal.status] ?? 'bg-slate-100 text-slate-600'}`}>
                      {PROPOSAL_STATUS_LABELS[proposal.status] ?? proposal.status}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                      Project: {proposal.project.status.replace('_', ' ')}
                    </span>
                  </div>
                  <Link
                    href={`/projects/${proposal.project.slug}`}
                    className="mt-2 block font-semibold text-slate-900 transition hover:text-brand-700"
                  >
                    {proposal.project.title}
                  </Link>
                  <p className="mt-1 text-xs text-slate-500">
                    Submitted {new Date(proposal.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-slate-900">{formatInr(proposal.bid_cents)}</p>
                  <p className="text-xs text-slate-500">{proposal.delivery_days} days</p>
                </div>
              </div>
              <p className="mt-3 line-clamp-3 text-sm text-slate-600">{proposal.cover_letter}</p>
              {proposal.status === 'pending' ? (
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => void withdraw(proposal.id)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400"
                  >
                    Withdraw
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}

export default function MyProposalsPage() {
  return (
    <RequireAuth>
      <MyProposalsContent />
    </RequireAuth>
  );
}
