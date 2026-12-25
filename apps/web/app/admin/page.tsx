'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { RequireAuth } from '@/components/require-auth';
import { Alert } from '@/components/ui';
import { formatDate, formatMoney } from '@/lib/orders';
import {
  ADMIN_ROLE_LABELS,
  ADMIN_STATUS_LABELS,
  type AdminMetrics,
  type AdminUser,
  type AdminUserRole,
  type AdminUserStatus,
  type AuditLog
} from '@/lib/admin';

interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

function UserRow({
  user,
  currentUserId,
  onSaved
}: {
  user: AdminUser;
  currentUserId: string;
  onSaved: () => Promise<void>;
}) {
  const [role, setRole] = useState<AdminUserRole>(user.role);
  const [status, setStatus] = useState<AdminUserStatus>(user.status);
  const [verified, setVerified] = useState(user.is_verified);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSelf = user.id === currentUserId;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/admin/users/${user.id}`, {
        method: 'PATCH',
        body: { role, status, is_verified: verified }
      });
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The user could not be updated.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">{user.full_name ?? 'Unnamed user'}</p>
          <p className="break-all text-xs text-slate-400">{user.id}</p>
        </div>
        {user.is_verified ? (
          <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
            Verified
          </span>
        ) : null}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-medium text-slate-600">
          Role
          <select
            value={role}
            disabled={isSelf || busy}
            onChange={(event) => setRole(event.target.value as AdminUserRole)}
            className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none disabled:bg-slate-50"
          >
            {(Object.keys(ADMIN_ROLE_LABELS) as AdminUserRole[]).map((value) => (
              <option key={value} value={value}>
                {ADMIN_ROLE_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600">
          Status
          <select
            value={status}
            disabled={isSelf || busy}
            onChange={(event) => setStatus(event.target.value as AdminUserStatus)}
            className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none disabled:bg-slate-50"
          >
            {(Object.keys(ADMIN_STATUS_LABELS) as AdminUserStatus[]).map((value) => (
              <option key={value} value={value}>
                {ADMIN_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-end gap-2 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={verified}
            disabled={busy}
            onChange={(event) => setVerified(event.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          Verified badge
        </label>
      </div>
      {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void save()}
        className="mt-3 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
      >
        Save changes
      </button>
      {isSelf ? (
        <p className="mt-2 text-xs text-slate-400">You cannot demote or deactivate your own account.</p>
      ) : null}
    </li>
  );
}

function MetricCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold text-slate-900">{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

function AdminDashboard() {
  const { role, user: currentUser, loading } = useAuth();
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (role !== 'admin') return;
    try {
      const [metricsData, userData, logData] = await Promise.all([
        apiFetch<AdminMetrics>('/admin/metrics'),
        apiFetch<Paginated<AdminUser>>('/admin/users'),
        apiFetch<Paginated<AuditLog>>('/admin/audit-logs')
      ]);
      setMetrics(metricsData);
      setUsers(userData.items);
      setLogs(logData.items);
      setError(null);
    } catch {
      setError('The admin dashboard could not be loaded.');
    }
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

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

  const onUserSaved = async () => {
    setNotice('User updated and audit log written.');
    await load();
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <nav className="mb-4 text-sm text-slate-500">
        <Link href="/dashboard" className="hover:text-brand-600">
          Dashboard
        </Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">Admin</span>
      </nav>
      <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
        Admin dashboard
      </h1>

      {notice ? <div className="mt-6"><Alert tone="success">{notice}</Alert></div> : null}
      {error ? <div className="mt-6"><Alert tone="error">{error}</Alert></div> : null}

      {metrics ? (
        <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <MetricCard
            label="Users"
            value={String(metrics.users.total)}
            hint={`${metrics.users.clients} clients · ${metrics.users.freelancers} freelancers · ${metrics.users.admins} admins`}
          />
          <MetricCard
            label="Active gigs"
            value={String(metrics.gigs.active)}
            hint={`${metrics.gigs.total} listings total`}
          />
          <MetricCard
            label="Orders"
            value={String(metrics.orders.total)}
            hint={`${metrics.orders.completed} completed · ${metrics.orders.disputed} disputed`}
          />
          <MetricCard
            label="Completed order value"
            value={formatMoney(metrics.orders.completed_value_cents)}
            hint="Order value, before payment wiring"
          />
          <MetricCard
            label="Average rating"
            value={metrics.reviews.avg_rating === null ? '—' : metrics.reviews.avg_rating.toFixed(2)}
            hint={`${metrics.reviews.total} reviews`}
          />
          <MetricCard
            label="Open trust items"
            value={String(metrics.trust.open_reports + metrics.trust.open_disputes)}
            hint={`${metrics.trust.open_reports} reports · ${metrics.trust.open_disputes} disputes`}
          />
        </section>
      ) : null}

      <section className="mt-10">
        <h2 className="font-display text-lg font-semibold text-slate-900">User management</h2>
        {users.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No users found.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {users.map((user) => (
              <UserRow
                key={`${user.id}-${user.updated_at}`}
                user={user}
                currentUserId={currentUser?.id ?? ''}
                onSaved={onUserSaved}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="font-display text-lg font-semibold text-slate-900">Audit logs</h2>
        {logs.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No audit events yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {logs.map((log) => (
              <li key={log.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{log.action}</p>
                  <p className="text-xs text-slate-500">{formatDate(log.created_at)}</p>
                </div>
                <p className="mt-1 break-all text-xs text-slate-500">
                  {log.entity_type} · {log.entity_id ?? '—'} · actor {log.actor_id ?? 'system'}
                </p>
                {Object.keys(log.details ?? {}).length > 0 ? (
                  <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                    {JSON.stringify(log.details, null, 2)}
                  </pre>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

export default function AdminPage() {
  return (
    <RequireAuth>
      <AdminDashboard />
    </RequireAuth>
  );
}
