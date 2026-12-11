'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Alert } from './ui';
import { useAuth } from '@/lib/auth';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 sm:px-6">
        <Alert tone="info">
          You need to sign in to view this page.{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => router.push('/signin')}
          >
            Go to sign in
          </button>
        </Alert>
      </div>
    );
  }

  return <>{children}</>;
}
