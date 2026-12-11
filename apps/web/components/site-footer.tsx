import Link from 'next/link';
import { Logo } from './logo';

export function SiteFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <Logo className="h-7 w-7" />
            <span className="font-display font-semibold text-slate-900">
              Freelancers&nbsp;Market
            </span>
          </div>
          <p className="text-sm text-slate-500">
            © {new Date().getFullYear()} Freelancers Market. All rights reserved.
          </p>
          <nav className="flex gap-6 text-sm text-slate-500">
            <Link href="/#trust" className="transition hover:text-brand-600">
              Trust &amp; safety
            </Link>
            <Link href="/terms" className="transition hover:text-brand-600">
              Terms
            </Link>
            <Link href="/privacy" className="transition hover:text-brand-600">
              Privacy
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
