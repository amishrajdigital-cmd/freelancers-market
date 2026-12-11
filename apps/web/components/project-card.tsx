'use client';

import Link from 'next/link';

export interface ProjectCardData {
  slug: string;
  title: string;
  description: string;
  budget_min_cents: number | null;
  budget_max_cents: number | null;
  deadline: string | null;
  created_at: string;
  client?: {
    full_name: string | null;
    is_verified?: boolean;
  };
  skills?: { id: string; name: string }[];
}

export function formatInr(cents: number): string {
  return `₹${(cents / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export function formatBudget(min: number | null, max: number | null): string {
  if (min !== null && max !== null) {
    return min === max ? formatInr(min) : `${formatInr(min)} – ${formatInr(max)}`;
  }
  if (min !== null) return `From ${formatInr(min)}`;
  if (max !== null) return `Up to ${formatInr(max)}`;
  return 'Budget flexible';
}

export function ProjectCard({ project }: { project: ProjectCardData }) {
  const name = project.client?.full_name ?? 'Client';
  return (
    <Link
      href={`/projects/${project.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lg"
    >
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-sm font-semibold text-slate-900 group-hover:text-brand-700">
            {project.title}
          </h3>
          {project.client?.is_verified ? (
            <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
              Verified client
            </span>
          ) : null}
        </div>
        <p className="line-clamp-2 text-xs text-slate-500">{project.description}</p>
        {project.skills && project.skills.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {project.skills.slice(0, 3).map((skill) => (
              <span
                key={skill.id}
                className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
              >
                {skill.name}
              </span>
            ))}
          </div>
        ) : null}
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-violet-100 text-[10px] font-bold text-violet-700">
            {name.slice(0, 1).toUpperCase()}
          </span>
          <span className="truncate">{name}</span>
        </div>
        <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3">
          <span className="text-xs text-slate-500">
            {project.deadline ? `Due ${project.deadline}` : 'No deadline'}
          </span>
          <span className="text-sm font-bold text-slate-900">
            {formatBudget(project.budget_min_cents, project.budget_max_cents)}
          </span>
        </div>
      </div>
    </Link>
  );
}

export function ProjectCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="space-y-3 p-4">
        <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
        <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
        <div className="h-4 w-1/3 animate-pulse rounded bg-slate-100" />
      </div>
    </div>
  );
}
