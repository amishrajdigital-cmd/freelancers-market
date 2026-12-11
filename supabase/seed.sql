-- freelancers-market — seed data (dev/local only)

insert into public.categories (name, slug) values
  ('Design & Creative', 'design-creative'),
  ('Development & IT', 'development-it'),
  ('Writing & Translation', 'writing-translation'),
  ('Digital Marketing', 'digital-marketing'),
  ('Video & Animation', 'video-animation'),
  ('Music & Audio', 'music-audio'),
  ('Business & Consulting', 'business-consulting'),
  ('Data & Analytics', 'data-analytics')
on conflict (slug) do nothing;

insert into public.skills (name, slug) values
  ('React', 'react'),
  ('Next.js', 'nextjs'),
  ('Node.js', 'nodejs'),
  ('TypeScript', 'typescript'),
  ('Python', 'python'),
  ('Figma', 'figma'),
  ('UI/UX Design', 'ui-ux-design'),
  ('Copywriting', 'copywriting'),
  ('SEO', 'seo'),
  ('Video Editing', 'video-editing'),
  ('Data Analysis', 'data-analysis'),
  ('Machine Learning', 'machine-learning')
on conflict (slug) do nothing;
