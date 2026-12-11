import Link from 'next/link';
import { categories } from '@/lib/categories';

const steps = [
  {
    title: 'Post or browse',
    body: 'Clients post a brief for their project; freelancers publish services with clear pricing and delivery times.'
  },
  {
    title: 'Match and agree',
    body: 'Freelancers send proposals, clients compare profiles, ratings and portfolios, then place an order.'
  },
  {
    title: 'Deliver with protection',
    body: 'Work moves through a tracked order lifecycle with secure payments, reviews and dispute support.'
  }
];

export default function HomePage() {
  return (
    <>
      <section className="relative overflow-hidden bg-slate-950">
        <div
          className="absolute inset-0 opacity-60"
          style={{
            background:
              'radial-gradient(60% 80% at 20% 20%, rgba(79,70,229,0.45) 0%, transparent 60%), radial-gradient(50% 70% at 85% 30%, rgba(124,58,237,0.4) 0%, transparent 60%)'
          }}
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-32">
          <span className="inline-flex items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100">
            Built for serious client–freelancer work
          </span>
          <h1 className="mt-6 max-w-3xl font-display text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
            Hire trusted freelancers.
            <span className="block bg-gradient-to-r from-indigo-300 via-violet-300 to-amber-300 bg-clip-text text-transparent">
              Deliver work that ships.
            </span>
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-slate-300">
            Freelancers Market connects clients with vetted professionals across eight
            categories — with transparent pricing, secure orders and reviews you can rely on.
          </p>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="rounded-lg bg-white px-6 py-3 text-center text-sm font-semibold text-slate-900 shadow-lg transition hover:bg-indigo-50"
            >
              Start hiring
            </Link>
            <Link
              href="/signup"
              className="rounded-lg border border-white/25 px-6 py-3 text-center text-sm font-semibold text-white transition hover:bg-white/10"
            >
              Offer your services
            </Link>
          </div>
          <dl className="mt-16 grid max-w-2xl grid-cols-3 gap-6 border-t border-white/10 pt-8">
            {[
              ['8', 'Categories'],
              ['100%', 'Secure orders'],
              ['24/7', 'Global talent']
            ].map(([value, label]) => (
              <div key={label}>
                <dt className="font-display text-2xl font-bold text-white sm:text-3xl">{value}</dt>
                <dd className="mt-1 text-sm text-slate-400">{label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section id="categories" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          Browse by category
        </h2>
        <p className="mt-3 max-w-2xl text-slate-600">
          Every service on the marketplace is reviewed before it goes live.
        </p>
        <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((category) => (
            <div
              key={category.slug}
              className="group rounded-xl border border-slate-200 bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:border-brand-300"
            >
              <span className="text-2xl" aria-hidden="true">
                {category.icon}
              </span>
              <h3 className="mt-3 font-semibold text-slate-900 group-hover:text-brand-700">
                {category.name}
              </h3>
              <p className="mt-1 text-sm text-slate-500">{category.description}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="how-it-works" className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            How it works
          </h2>
          <ol className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3">
            {steps.map((step, index) => (
              <li key={step.title} className="relative">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-600 font-display font-bold text-white">
                  {index + 1}
                </span>
                <h3 className="mt-4 text-lg font-semibold text-slate-900">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="trust" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="rounded-2xl bg-gradient-to-br from-brand-700 to-brand-950 px-8 py-14 text-center shadow-card">
          <h2 className="font-display text-3xl font-bold text-white">
            Ready to find your next freelancer?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-indigo-100">
            Create a free account to post a brief or publish your first service. Payments and
            order protection are built in from day one.
          </p>
          <Link
            href="/signup"
            className="mt-8 inline-block rounded-lg bg-amber-500 px-6 py-3 text-sm font-semibold text-slate-950 transition hover:bg-amber-400"
          >
            Create your account
          </Link>
        </div>
      </section>
    </>
  );
}
