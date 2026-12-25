'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { RequireAuth } from '@/components/require-auth';
import { Alert } from '@/components/ui';
import { formatDate } from '@/lib/orders';
import {
  DISPUTE_STATUS_LABELS,
  REPORT_STATUS_LABELS,
  type Dispute,
  type Report,
  type ReportStatus
} from '@/lib/trust';

interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

type AdminDispute = Omit<Dispute, 'evidence'>;

function AdminTrustContent() {
  const { role, loading } = useAuth();
  const [reports, setReports] = useState<Report[]>([]);
  const [disputes, setDisputes] = useState<AdminDispute[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (role !== 'admin') return;
    try {
      const [reportData, disputeData] = await Promise.all([
        apiFetch<Paginated<Report>>('/admin/reports'),
        apiFetch<Paginated<AdminDispute>>('/admin/disputes')
      ]);
      setReports(reportData.items);
      setDisputes(disputeData.items);
      setError(null);
    } catch {
      setError('The moderation queues could not be loaded.');
    }
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  const moderateReport = async (reportId: string, status: Exclude<ReportStatus, 'open'>) => {
    setBusyId(reportId);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/admin/reports/${reportId}/moderate`, {
        method: 'POST',
        body: { status }
      });
      setNotice(`Report marked as ${REPORT_STATUS_LABELS[status].toLowerCase()}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The report could not be updated.');
    } finally {
      setBusyId(null);
    }
  };

  const resolveDispute = async (disputeId: string, outcome: 'resolved' | 'rejected') => {
    setBusyId(disputeId);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/admin/disputes/${disputeId}/resolve`, {
        method: 'POST',
        body: { outcome }
      });
      setNotice(`Dispute ${outcome}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The dispute could not be updated.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />
      </main>
    );
  }

  if (role !== 'admin') {
    return (
      <main className="mx-auto max-w-3xl px-4 py-20 text-center">
        <Alert tone="error">This area is restricted to admin accounts.</Alert>
        <p className="mt-6 text-sm">
          <Link href="/dashboard" className="font-semibold text-brand-600">
            Back to dashboard
          </Link>
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <nav className="mb-4 text-sm text-slate-500">
        <Link href="/dashboard" className="hover:text-brand-600">
          Dashboard
        </Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">Trust &amp; safety</span>
      </nav>
      <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
        Trust &amp; safety moderation
      </h1>

      {notice ? <div className="mt-6"><Alert tone="success">{notice}</Alert></div> : null}
      {error ? <div className="mt-6"><Alert tone="error">{error}</Alert></div> : null}

      <section className="mt-8">
        <h2 className="font-display text-lg font-semibold text-slate-900">Reports</h2>
        {reports.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No reports in the queue.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {reports.map((report) => (
              <li key={report.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {report.entity_type} · {REPORT_STATUS_LABELS[report.status]}
                  </p>
                  <p className="text-xs text-slate-500">{formatDate(report.created_at)}</p>
                </div>
                <p className="mt-1 text-sm text-slate-700">{report.reason}</p>
                {report.details ? <p className="mt-1 text-xs text-slate-500">{report.details}</p> : null}
                <p className="mt-1 break-all text-xs text-slate-400">{report.entity_id}</p>
                {['open', 'reviewing'].includes(report.status) ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(['reviewing', 'actioned', 'dismissed'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        disabled={busyId === report.id}
                        onClick={() => void moderateReport(report.id, status)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-brand-400 hover:text-brand-600 disabled:opacity-60"
                      >
                        {REPORT_STATUS_LABELS[status]}
                      </button>
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="font-display text-lg font-semibold text-slate-900">Disputes</h2>
        {disputes.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No disputes in the queue.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {disputes.map((dispute) => (
              <li key={dispute.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {DISPUTE_STATUS_LABELS[dispute.status]} · order {dispute.order_id.slice(0, 8)}
                  </p>
                  <p className="text-xs text-slate-500">{formatDate(dispute.created_at)}</p>
                </div>
                <p className="mt-1 text-sm text-slate-700">{dispute.reason}</p>
                {dispute.resolution ? (
                  <p className="mt-2 text-xs text-slate-500">Resolution: {dispute.resolution}</p>
                ) : null}
                {['open', 'under_review'].includes(dispute.status) ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === dispute.id}
                      onClick={() => void resolveDispute(dispute.id, 'resolved')}
                      className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
                    >
                      Resolve for completion
                    </button>
                    <button
                      type="button"
                      disabled={busyId === dispute.id}
                      onClick={() => void resolveDispute(dispute.id, 'rejected')}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-red-300 hover:text-red-600 disabled:opacity-60"
                    >
                      Reject dispute
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

export default function AdminTrustPage() {
  return (
    <RequireAuth>
      <AdminTrustContent />
    </RequireAuth>
  );
}
