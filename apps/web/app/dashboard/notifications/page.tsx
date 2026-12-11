'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { RequireAuth } from '@/components/require-auth';
import { Alert } from '@/components/ui';
import { formatDate, notificationLabel, type NotificationItem } from '@/lib/orders';

function notificationHref(payload: Record<string, unknown>): string | null {
  if (typeof payload.order_id === 'string') {
    return `/dashboard/orders/${payload.order_id}`;
  }
  if (typeof payload.conversation_id === 'string') {
    return '/dashboard/messages';
  }
  return null;
}

function NotificationsContent() {
  const [notifications, setNotifications] = useState<NotificationItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ items: NotificationItem[] }>('/me/notifications');
      setNotifications(data.items);
      setError(null);
    } catch {
      setError('Your notifications could not be loaded. Please try again.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markRead = async (ids?: string[]) => {
    setNotice(null);
    try {
      await apiFetch('/me/notifications/read', { method: 'POST', body: ids ? { ids } : {} });
      await load();
      setNotice(ids ? 'Notification marked as read.' : 'All notifications marked as read.');
    } catch {
      setError('The notifications could not be updated. Please try again.');
    }
  };

  const unread = notifications?.filter((notification) => !notification.read_at).length ?? 0;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {notifications ? `${unread} unread` : 'Loading…'}
          </p>
        </div>
        {unread > 0 ? (
          <button
            type="button"
            onClick={() => void markRead()}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-brand-400 hover:text-brand-600"
          >
            Mark all as read
          </button>
        ) : null}
      </header>

      {notice ? <div className="mb-4"><Alert tone="success">{notice}</Alert></div> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      {!notifications && !error ? (
        <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
      ) : null}

      {notifications && notifications.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Nothing here yet
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            Order updates and messages will show up here.
          </p>
        </div>
      ) : null}

      {notifications && notifications.length > 0 ? (
        <ul className="space-y-3">
          {notifications.map((notification) => {
            const href = notificationHref(notification.payload);
            const body = (
              <div
                className={`flex items-start justify-between gap-4 rounded-2xl border bg-white p-4 shadow-card ${
                  notification.read_at ? 'border-slate-200' : 'border-brand-200 bg-brand-50/40'
                }`}
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {notificationLabel(notification.type)}
                    {notification.read_at ? null : (
                      <span className="ml-2 inline-block h-2 w-2 rounded-full bg-brand-500" />
                    )}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatDate(notification.created_at)}
                  </p>
                </div>
                {href ? (
                  <span className="text-xs font-semibold text-brand-600">View →</span>
                ) : null}
              </div>
            );
            return (
              <li key={notification.id}>
                {href ? (
                  <Link href={href} onClick={() => void markRead([notification.id])}>
                    {body}
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="w-full text-left"
                    onClick={() => void markRead([notification.id])}
                  >
                    {body}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </main>
  );
}

export default function NotificationsPage() {
  return (
    <RequireAuth>
      <NotificationsContent />
    </RequireAuth>
  );
}
