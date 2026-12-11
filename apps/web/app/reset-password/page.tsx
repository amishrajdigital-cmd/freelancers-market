'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiFetch, ApiError } from '@/lib/api';
import { Alert, AuthCard, AuthFooter, Button, Field, inputClass } from '@/components/ui';

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    // Supabase reset links deliver the token either as a query param or in the
    // URL fragment (#access_token=...).
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    setToken(searchParams.get('token') ?? hash.get('access_token'));
  }, [searchParams]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    if (!token) {
      setError('This reset link is missing its token. Request a new reset email.');
      return;
    }
    setPending(true);
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        body: { password },
        accessToken: token
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Password reset failed.');
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard title="Choose a new password">
      {done ? (
        <div className="space-y-4">
          <Alert tone="success">Your password has been updated. You can sign in now.</Alert>
          <Link href="/signin" className="font-semibold text-brand-600 hover:text-brand-700">
            Continue to sign in →
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {error ? <Alert tone="error">{error}</Alert> : null}
          {!token ? (
            <Alert tone="info">
              No reset token found in this link.{' '}
              <Link href="/forgot-password" className="font-semibold underline">
                Request a new reset email
              </Link>
              .
            </Alert>
          ) : null}
          <Field label="New password" hint="Minimum 8 characters.">
            <input
              className={inputClass}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Confirm new password">
            <input
              className={inputClass}
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </Field>
          <Button type="submit" full disabled={pending || !token}>
            {pending ? 'Updating…' : 'Update password'}
          </Button>
        </form>
      )}
      <AuthFooter text="Back to" href="/signin" linkText="sign in" />
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-md px-4 py-16">
          <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
