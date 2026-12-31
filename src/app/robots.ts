import type { MetadataRoute } from 'next';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.rabtube.com')
  .trim()
  .replace(/\/+$/, '');

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/ko',
          '/en',
          '/ko/about',
          '/en/about',
          '/ko/terms',
          '/en/terms',
          '/ko/privacy',
          '/en/privacy',
          '/ko/consent-guide',
          '/en/consent-guide',
          '/ko/settlement-policy',
          '/en/settlement-policy',
          '/landing-v3.html',
        ],
        disallow: [
          '/api/',
          '/ko/admin',
          '/en/admin',
          '/ko/my',
          '/en/my',
          '/ko/upload',
          '/en/upload',
          '/ko/edit',
          '/en/edit',
          '/ko/dashboard',
          '/en/dashboard',
          '/ko/settlements',
          '/en/settlements',
          '/ko/billing',
          '/en/billing',
          '/ko/points',
          '/en/points',
          '/ko/auth',
          '/en/auth',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}

