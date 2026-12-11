'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch, ApiError } from '@/lib/api';
import { formatBudget } from '@/components/project-card';
import { Alert, Button, Field, inputClass } from '@/components/ui';
import { useAuth } from '@/lib/auth';

interface ProjectDetail {
  project: {
    id: string;
    title: string;
    slug: string;
    description: string;
    budget_min_cents: number | null;
    budget_max_cents: number | null;
    deadline: string | null;
    status: string;
    hired_freelancer_id: string | null;
    hired_at: string | null;
    created_at: string;
  };
  category: { id: string; name: string; slug: string } | null;
  skills: { id: string; name: string }[];
  client_id: string;
  is_owner: boolean;
  my_proposal: {
    id: string;
    status: string;
    bid_cents: number;
    delivery_days: number;
    created_at: string;
  } | null;
}

interface ProposalListItem {
  id: string;
  freelancer_id: string;
  cover_letter: string;
  bid_cents: number;
  delivery_days: number;
  status: string;
  created_at: string;
  freelancer: {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
    headline: string | null;
    country: string | null;
    is_verified: boolean;
  } | null;
}

const STATUS_STYLES: Record<string, string> = {
  open: 'bg-emerald-50 text-emerald-700',
  in_progress: 'bg-brand-50 text-brand-700',
  closed: 'bg-slate-100 text-slate-600',
  cancelled: 'bg-slate-100 text-slate-600'
};

const STATUS_LABELS: Record<string, string> = {
  open: 'Open for proposals',
  in_progress: 'In progress',
  closed: 'Closed',
  cancelled: 'Cancelled'
};

const PROPOSAL_STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn'
};

function formatInr(cents: number): string {
  return `₹${(cents / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export default function ProjectDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { user } = useAuth();
  const [data, setData] = useState<ProjectDetail | null>(null);
  const [proposals, setProposals] = useState<ProposalListItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [coverLetter, setCoverLetter] = useState('');
  const [bid, setBid] = useState('');
  const [deliveryDays, setDeliveryDays] = useState('14');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await apiFetch<ProjectDetail>(`/projects/${slug}`);
      setData(detail);
      if (detail.is_owner) {
        const list = await apiFetch<{ proposals: ProposalListItem[] }>(
          `/projects/${detail.project.id}/proposals`
        );
        setProposals(list.proposals);
      }
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404
        ? 'This project does not exist or is no longer available.'
        : 'Could not load this project. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load, user]);

  const submitProposal = async () => {
    if (!data) return;
    setSubmitting(true);
    setActionError(null);
    setNotice(null);
    try {
      await apiFetch(`/projects/${data.project.id}/proposals`, {
        method: 'POST',
        body: {
          cover_letter: coverLetter.trim(),
          bid_cents: Math.round(Number(bid) * 100),
          delivery_days: Number(deliveryDays)
        }
      });
      setNotice('Your proposal has been submitted.');
      setCoverLetter('');
      setBid('');
      await load();
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Could not submit your proposal. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const act = async (fn: () => Promise<unknown>, successMessage: string) => {
    setActionError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(successMessage);
      await load();
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'The action failed. Please try again.'
      );
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="h-96 animate-pulse rounded-2xl bg-slate-100" />
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <Alert tone="error">{error ?? 'Project not found.'}</Alert>
        <p className="mt-4 text-center text-sm">
          <Link href="/projects" className="font-semibold text-brand-600 hover:text-brand-700">
            ← Back to projects
          </Link>
        </p>
      </main>
    );
  }

  const { project, is_owner: isOwner } = data;
  const canPropose = !isOwner && project.status === 'open' && !data.my_proposal;

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <p className="mb-4 text-sm">
        <Link href="/projects" className="font-semibold text-brand-600 hover:text-brand-700">
          ← All projects
        </Link>
      </p>

      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLES[project.status] ?? 'bg-slate-100 text-slate-600'}`}>
            {STATUS_LABELS[project.status] ?? project.status}
          </span>
          {data.category ? (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
              {data.category.name}
            </span>
          ) : null}
        </div>
        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          {project.title}
        </h1>
        <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Budget</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {formatBudget(project.budget_min_cents, project.budget_max_cents)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Deadline</dt>
            <dd className="mt-1 text-slate-700">{project.deadline ?? 'Flexible'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Posted</dt>
            <dd className="mt-1 text-slate-700">
              {new Date(project.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            </dd>
          </div>
        </dl>
        {data.skills.length > 0 ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {data.skills.map((skill) => (
              <span key={skill.id} className="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
                {skill.name}
              </span>
            ))}
          </div>
        ) : null}
      </header>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
        <h2 className="font-display text-lg font-semibold text-slate-900">Project brief</h2>
        <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">
          {project.description}
        </p>
      </section>

      {notice ? <div className="mt-4"><Alert tone="success">{notice}</Alert></div> : null}
      {actionError ? <div className="mt-4"><Alert tone="error">{actionError}</Alert></div> : null}

      {isOwner ? (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Proposals ({proposals?.length ?? 0})
            </h2>
            <div className="flex flex-wrap gap-2">
              {project.status === 'open' ? (
                <>
                  <button
                    type="button"
                    onClick={() => void act(
                      () => apiFetch(`/projects/${project.id}/status`, { method: 'POST', body: { status: 'closed' } }),
                      'Project closed. Freelancers can no longer submit proposals.'
                    )}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400"
                  >
                    Close project
                  </button>
                  <button
                    type="button"
                    onClick={() => void act(
                      () => apiFetch(`/projects/${project.id}/status`, { method: 'POST', body: { status: 'cancelled' } }),
                      'Project cancelled.'
                    )}
                    className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 transition hover:border-red-300"
                  >
                    Cancel project
                  </button>
                </>
              ) : project.status === 'closed' ? (
                <button
                  type="button"
                  onClick={() => void act(
                    () => apiFetch(`/projects/${project.id}/status`, { method: 'POST', body: { status: 'open' } }),
                    'Project reopened for proposals.'
                  )}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400"
                >
                  Reopen project
                </button>
              ) : null}
            </div>
          </div>

          {proposals && proposals.length > 0 ? (
            <ul className="mt-6 space-y-4">
              {proposals.map((proposal) => (
                <li key={proposal.id} className="rounded-xl border border-slate-200 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">
                        {(proposal.freelancer?.full_name ?? 'F').slice(0, 1).toUpperCase()}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {proposal.freelancer?.full_name ?? 'Freelancer'}
                          {proposal.freelancer?.is_verified ? (
                            <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              Verified
                            </span>
                          ) : null}
                        </p>
                        <p className="text-xs text-slate-500">{proposal.freelancer?.headline ?? ''}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-slate-900">{formatInr(proposal.bid_cents)}</p>
                      <p className="text-xs text-slate-500">{proposal.delivery_days} days</p>
                    </div>
                  </div>
                  <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{proposal.cover_letter}</p>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {proposal.status === 'pending' && project.status === 'open' ? (
                      <>
                        <Button
                          onClick={() => void act(
                            () => apiFetch(`/proposals/${proposal.id}/accept`, { method: 'POST', body: {} }),
                            'Proposal accepted. The freelancer has been hired and other proposals were declined.'
                          )}
                        >
                          Accept &amp; hire
                        </Button>
                        <button
                          type="button"
                          onClick={() => void act(
                            () => apiFetch(`/proposals/${proposal.id}/reject`, { method: 'POST' }),
                            'Proposal declined.'
                          )}
                          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400"
                        >
                          Decline
                        </button>
                      </>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                        {PROPOSAL_STATUS_LABELS[proposal.status] ?? proposal.status}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
              <p className="text-sm font-medium text-slate-700">No proposals yet</p>
              <p className="mt-1 text-sm text-slate-500">
                Freelancers will appear here as they submit their bids.
              </p>
            </div>
          )}
        </section>
      ) : data.my_proposal ? (
        <section className="mt-6 rounded-2xl border border-brand-100 bg-brand-50 p-6 text-center sm:p-8">
          <h2 className="font-display text-base font-semibold text-brand-800">Your proposal</h2>
          <p className="mt-1 text-sm text-brand-700">
            Status:{' '}
            <strong>{PROPOSAL_STATUS_LABELS[data.my_proposal.status] ?? data.my_proposal.status}</strong>
            {' · '}Bid {formatInr(data.my_proposal.bid_cents)} · {data.my_proposal.delivery_days} days
          </p>
          {data.my_proposal.status === 'pending' ? (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => void act(
                  () => apiFetch(`/proposals/${data.my_proposal!.id}/withdraw`, { method: 'POST' }),
                  'Your proposal has been withdrawn.'
                )}
                className="rounded-lg border border-brand-300 px-5 py-2.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-100"
              >
                Withdraw proposal
              </button>
            </div>
          ) : null}
        </section>
      ) : canPropose && user ? (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
          <h2 className="font-display text-lg font-semibold text-slate-900">Submit a proposal</h2>
          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submitProposal();
            }}
          >
            <Field label="Cover letter" hint={`Explain why you are the right fit (50–5000 characters). Currently ${coverLetter.trim().length}.`}>
              <textarea
                className={`${inputClass} min-h-32`}
                value={coverLetter}
                onChange={(e) => setCoverLetter(e.target.value)}
                required
                minLength={50}
                maxLength={5000}
              />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Your bid (₹)">
                <input
                  className={inputClass}
                  inputMode="numeric"
                  value={bid}
                  onChange={(e) => setBid(e.target.value.replace(/[^0-9]/g, ''))}
                  required
                  aria-label="Your bid in rupees"
                />
              </Field>
              <Field label="Delivery days">
                <input
                  className={inputClass}
                  inputMode="numeric"
                  value={deliveryDays}
                  onChange={(e) => setDeliveryDays(e.target.value.replace(/[^0-9]/g, ''))}
                  required
                  aria-label="Delivery days"
                />
              </Field>
            </div>
            <Button type="submit" full disabled={submitting}>
              {submitting ? 'Submitting…' : 'Submit proposal'}
            </Button>
          </form>
        </section>
      ) : !user && project.status === 'open' ? (
        <section className="mt-6 rounded-2xl border border-brand-100 bg-brand-50 p-6 text-center">
          <p className="text-sm text-brand-800">
            <Link href="/signin" className="font-semibold underline">
              Sign in
            </Link>{' '}
            as a freelancer to submit a proposal.
          </p>
        </section>
      ) : null}
    </main>
  );
}
