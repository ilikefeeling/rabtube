import type { MetadataRoute } from 'next';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.rabtube.com')
  .trim()
  .replace(/\/+$/, '');

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  const bilingualRoutes: Array<{
    path: string;
    changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'];
    priority: number;
  }> = [
    { path: '', changeFrequency: 'daily', priority: 1.0 },
    { path: '/about', changeFrequency: 'weekly', priority: 0.9 },
    { path: '/terms', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/privacy', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/consent-guide', changeFrequency: 'monthly', priority: 0.6 },
    { path: '/settlement-policy', changeFrequency: 'monthly', priority: 0.6 },
  ];

  const entries: MetadataRoute.Sitemap = [];

  for (const route of bilingualRoutes) {
    const koUrl = `${SITE_URL}/ko${route.path}`;
    const enUrl = `${SITE_URL}/en${route.path}`;

    entries.push({
      url: koUrl,
      lastModified: now,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
      alternates: {
        languages: {
          ko: koUrl,
          en: enUrl,
        },
      },
    });

    entries.push({
      url: enUrl,
      lastModified: now,
      changeFrequency: route.changeFrequency,
      priority: Number(Math.max(0.3, route.priority - 0.1).toFixed(1)),
      alternates: {
        languages: {
          ko: koUrl,
          en: enUrl,
        },
      },
    });
  }

  entries.push({
    url: `${SITE_URL}/landing-v3.html`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.8,
  });

  return entries;
}

