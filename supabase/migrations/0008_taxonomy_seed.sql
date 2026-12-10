-- 0008 — Taxonomy seed (categories + skills)
--
-- Remediation of the Phase 4 frontend audit finding F-03: no migration seeded
-- the taxonomy, so a fresh database rendered empty category/skill filters and
-- freelancer onboarding failed with UNKNOWN_SKILL (the API's PUT /me/skills
-- rejects slugs that do not exist). The slugs below match the lists the
-- frontend already ships: apps/web/lib/categories.ts (8 categories) and the
-- onboarding skill picker in apps/web/app/onboarding/page.tsx (10 skills).
-- Idempotent: re-running on any environment is a no-op (ON CONFLICT DO NOTHING).
-- Category descriptions live in the frontend (apps/web/lib/categories.ts);
-- the categories table stores only name/slug.

insert into public.categories (id, name, slug)
values
  (gen_random_uuid(), 'Design & Creative', 'design-creative'),
  (gen_random_uuid(), 'Development & IT', 'development-it'),
  (gen_random_uuid(), 'Writing & Translation', 'writing-translation'),
  (gen_random_uuid(), 'Digital Marketing', 'digital-marketing'),
  (gen_random_uuid(), 'Video & Animation', 'video-animation'),
  (gen_random_uuid(), 'Music & Audio', 'music-audio'),
  (gen_random_uuid(), 'Business & Consulting', 'business-consulting'),
  (gen_random_uuid(), 'Data & Analytics', 'data-analytics')
on conflict (slug) do nothing;

insert into public.skills (id, name, slug)
values
  (gen_random_uuid(), 'React', 'react'),
  (gen_random_uuid(), 'Next.js', 'nextjs'),
  (gen_random_uuid(), 'Node.js', 'nodejs'),
  (gen_random_uuid(), 'TypeScript', 'typescript'),
  (gen_random_uuid(), 'Python', 'python'),
  (gen_random_uuid(), 'Figma', 'figma'),
  (gen_random_uuid(), 'UI/UX Design', 'ui-ux-design'),
  (gen_random_uuid(), 'Copywriting', 'copywriting'),
  (gen_random_uuid(), 'SEO', 'seo'),
  (gen_random_uuid(), 'Video Editing', 'video-editing')
on conflict (slug) do nothing;
