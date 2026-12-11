import Link from 'next/link';

export const metadata = { title: 'Sign up' };

export default function SignUpPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center px-4 py-24 text-center">
      <h1 className="font-display text-3xl font-bold text-slate-900">Create your account</h1>
      <p className="mt-4 max-w-xl text-slate-600">
        Account creation with Supabase authentication is part of Phase 1 of the development
        roadmap and is not available yet.
      </p>
      <Link href="/" className="mt-8 text-sm font-semibold text-brand-600 hover:text-brand-700">
        ← Back to home
      </Link>
    </div>
  );
}
