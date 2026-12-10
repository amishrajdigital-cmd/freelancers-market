'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Alert, AuthCard, AuthFooter, Button, Field, inputClass } from '@/components/ui';

export default function SignInPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await login(email, password);
      router.push('/dashboard');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ACCOUNT_DEACTIVATED') {
        setError('This account has been deactivated.');
      } else if (err instanceof ApiError && err.code === 'ACCOUNT_SUSPENDED') {
        setError('This account has been suspended. Contact support.');
      } else {
        setError('Invalid email or password.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard title="Sign in" subtitle="Welcome back to Freelancers Market.">
      <form onSubmit={onSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        <Field label="Email">
          <input
            className={inputClass}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
        </Field>

        <Field label="Password">
          <input
            className={inputClass}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
        </Field>

        <div className="text-right">
          <Link href="/forgot-password" className="text-sm font-medium text-brand-600 hover:text-brand-700">
            Forgot password?
          </Link>
        </div>

        <Button type="submit" full disabled={pending}>
          {pending ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <AuthFooter text="New to Freelancers Market?" href="/signup" linkText="Create an account" />
    </AuthCard>
  );
}
