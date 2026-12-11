'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Alert, AuthCard, AuthFooter, Button, Field, inputClass } from '@/components/ui';

export default function SignUpPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'client' | 'freelancer'>('client');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [awaitingVerification, setAwaitingVerification] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const result = await register({ email, password, fullName, role });
      if (result.emailConfirmed) {
        router.push('/onboarding');
        return;
      }
      setAwaitingVerification(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed. Please try again.');
    } finally {
      setPending(false);
    }
  }

  if (awaitingVerification) {
    return (
      <AuthCard title="Verify your email" subtitle={`We sent a verification link to ${email}.`}>
        <Alert tone="info">
          Click the link in the email to activate your account, then sign in.
        </Alert>
        <div className="mt-6">
          <Link
            href="/signin"
            className="font-semibold text-brand-600 hover:text-brand-700"
          >
            Continue to sign in →
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Join as a client to hire, or as a freelancer to offer services."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        <Field label="I want to">
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ['client', 'Hire freelancers'],
                ['freelancer', 'Offer services']
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setRole(value)}
                className={`rounded-lg border px-4 py-3 text-sm font-medium transition ${
                  role === value
                    ? 'border-brand-600 bg-brand-50 text-brand-700'
                    : 'border-slate-300 text-slate-600 hover:border-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Full name">
          <input
            className={inputClass}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            minLength={2}
            maxLength={80}
            autoComplete="name"
          />
        </Field>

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

        <Field label="Password" hint="Minimum 8 characters.">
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

        <Button type="submit" full disabled={pending}>
          {pending ? 'Creating account…' : 'Create account'}
        </Button>
      </form>

      <AuthFooter text="Already have an account?" href="/signin" linkText="Sign in" />
      <p className="mt-3 text-center text-xs text-slate-500">
        By continuing you agree to our{' '}
        <Link href="/terms" className="underline">
          Terms
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="underline">
          Privacy Policy
        </Link>
        .
      </p>
    </AuthCard>
  );
}
