'use client';

import Link from 'next/link';
import { Logo } from './logo';
import { Button } from './ui';
import { useAuth } from '@/lib/auth';

export function SiteHeader() {
  const { user, role, loading, logout } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo />
          <span className="font-display text-lg font-semibold tracking-tight text-slate-900">
            Freelancers&nbsp;Market
          </span>
        </Link>

        <nav className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex">
          <Link href="/gigs" className="transition hover:text-brand-600">
            Services
          </Link>
          <Link href="/projects" className="transition hover:text-brand-600">
            Projects
          </Link>
          <Link href="/freelancers" className="transition hover:text-brand-600">
            Freelancers
          </Link>
          <Link href="/#how-it-works" className="transition hover:text-brand-600">
            How it works
          </Link>
          <Link href="/#trust" className="transition hover:text-brand-600">
            Trust &amp; safety
          </Link>
        </nav>

        <div className="flex items-center gap-3">
          {loading ? (
            <span className="h-9 w-24 animate-pulse rounded-lg bg-slate-100" aria-hidden="true" />
          ) : user ? (
            <>
              <Link
                href="/dashboard"
                className="hidden text-sm font-medium text-slate-700 transition hover:text-brand-600 sm:block"
              >
                Dashboard
              </Link>
              <Link
                href="/saved"
                className="hidden text-sm font-medium text-slate-700 transition hover:text-brand-600 sm:block"
              >
                Saved
              </Link>
              <Link
                href="/settings/profile"
                className="hidden text-sm font-medium text-slate-700 transition hover:text-brand-600 sm:block"
              >
                Settings
              </Link>
              {role === 'admin' ? (
                <>
                  <Link
                    href="/admin"
                    className="hidden text-sm font-medium text-slate-700 transition hover:text-brand-600 sm:block"
                  >
                    Admin
                  </Link>
                  <Link
                    href="/admin/trust"
                    className="hidden text-sm font-medium text-slate-700 transition hover:text-brand-600 sm:block"
                  >
                    Moderation
                  </Link>
                </>
              ) : null}
              <Button onClick={() => void logout()}>Sign out</Button>
            </>
          ) : (
            <>
              <Link
                href="/signin"
                className="hidden text-sm font-medium text-slate-700 transition hover:text-brand-600 sm:block"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
              >
                Get started
              </Link>
            </>
          )}
        </div>
      </div>
      {user && role ? (
        <div className="border-t border-slate-100 bg-slate-50/80">
          <p className="mx-auto max-w-6xl px-4 py-1.5 text-xs text-slate-500 sm:px-6">
            Signed in as {user.email ?? user.id} · {role} account
          </p>
        </div>
      ) : null}
    </header>
  );
}
