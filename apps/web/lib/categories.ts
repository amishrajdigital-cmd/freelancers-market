export interface Category {
  name: string;
  slug: string;
  description: string;
  icon: string;
}

export const categories: Category[] = [
  {
    name: 'Design & Creative',
    slug: 'design-creative',
    description: 'Brand identity, UI/UX, illustration and more.',
    icon: '🎨'
  },
  {
    name: 'Development & IT',
    slug: 'development-it',
    description: 'Web, mobile, backend and cloud engineering.',
    icon: '💻'
  },
  {
    name: 'Writing & Translation',
    slug: 'writing-translation',
    description: 'Copywriting, content and localization.',
    icon: '✍️'
  },
  {
    name: 'Digital Marketing',
    slug: 'digital-marketing',
    description: 'SEO, ads, social media and email.',
    icon: '📈'
  },
  {
    name: 'Video & Animation',
    slug: 'video-animation',
    description: 'Editing, motion graphics and explainers.',
    icon: '🎬'
  },
  {
    name: 'Music & Audio',
    slug: 'music-audio',
    description: 'Voice-over, mixing and sound design.',
    icon: '🎧'
  },
  {
    name: 'Business & Consulting',
    slug: 'business-consulting',
    description: 'Strategy, finance and operations support.',
    icon: '📊'
  },
  {
    name: 'Data & Analytics',
    slug: 'data-analytics',
    description: 'Dashboards, pipelines and machine learning.',
    icon: '🧠'
  }
];
