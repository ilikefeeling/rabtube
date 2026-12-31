import type { Metadata } from 'next';
import { DM_Sans, DM_Serif_Display } from 'next/font/google';
import '../globals.css';
import { AuthProvider } from '@/lib/AuthContext';
import { NextIntlClientProvider } from 'next-intl';
import ClientAppLayout from '@/components/layout/ClientAppLayout';
import GoogleAnalytics from '@/components/GoogleAnalytics';

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const dmSerif = DM_Serif_Display({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-serif',
  display: 'swap',
});

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.rabtube.com')
  .trim()
  .replace(/\/+$/, '');

export async function generateMetadata({
  params: { locale },
}: {
  params: { locale: string };
}): Promise<Metadata> {
  const isEn = locale === 'en';
  const currentLocale = isEn ? 'en' : 'ko';
  const canonicalUrl = `${SITE_URL}/${currentLocale}`;
  const ogImageUrl = `${SITE_URL}/images/og-image-dental.png`;

  const title = isEn
    ? 'RabTube | Closed Clinical Dental Video Archive & 70% KRW Royalties'
    : '랩튜브 (RabTube) | 치과의사·치대생 폐쇄형 임상 영상 아카이브 · 순매출 70% 원화 정산';
  const description = isEn
    ? 'Turn clinical dental procedures into lasting royalties. On-device AI face blur, two-tier RBAC for licensed dentists & dental students, and direct KRW pay-per-case settlement (70% to creators).'
    : '치과의사 면허·치대생 인증 폐쇄형 임상 영상 플랫폼. 온디바이스 AI 얼굴 블러 편집, 업로드 ₩0 무료, 원화 건당 직접결제 및 순매출 70% 크리에이터 원화 정산을 지원합니다.';

  const naverCode = (process.env.NEXT_PUBLIC_NAVER_SITE_VERIFICATION || '').trim();
  const bingCode = (process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION || '').trim();
  const otherVerification: Record<string, string> = {};
  if (naverCode) otherVerification['naver-site-verification'] = naverCode;
  if (bingCode) otherVerification['msvalidate.01'] = bingCode;

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
      languages: {
        ko: `${SITE_URL}/ko`,
        en: `${SITE_URL}/en`,
      },
    },
    manifest: '/site.webmanifest',
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: 'any' },
        { url: '/favicon-96x96.png', sizes: '96x96', type: 'image/png' },
      ],
      apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: isEn ? 'RabTube' : 'RabTube (랩튜브)',
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: isEn
            ? 'RabTube — Closed Clinical Dental Video Platform'
            : '치과의사를 위한 임상 영상 수익화 플랫폼, 랩튜브',
        },
      ],
      locale: isEn ? 'en_US' : 'ko_KR',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImageUrl],
    },
    ...(Object.keys(otherVerification).length > 0
      ? { verification: { other: otherVerification } }
      : {}),
  };
}

// Force Next.js App Router to generate individual static layouts for both ko and en
export function generateStaticParams() {
  return [{ locale: 'ko' }, { locale: 'en' }];
}

export default async function RootLayout({
  children,
  params: { locale },
}: {
  children: React.ReactNode;
  params: { locale: string };
}) {
  const isEn = locale === 'en';
  const currentLocale = isEn ? 'en' : 'ko';

  let messages;
  try {
    messages = (await import(`../../../messages/${currentLocale}.json`)).default;
  } catch {
    messages = (await import('../../../messages/ko.json')).default;
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: 'RabTube',
        url: SITE_URL,
        logo: `${SITE_URL}/web-app-manifest-512x512.png`,
      },
      {
        '@type': 'WebSite',
        name: isEn ? 'RabTube' : 'RabTube (랩튜브)',
        url: `${SITE_URL}/${currentLocale}`,
        inLanguage: isEn ? 'en' : 'ko',
      },
      {
        '@type': 'WebApplication',
        name: isEn
          ? 'RabTube — Clinical Dental Video Archive'
          : '랩튜브 (RabTube) — 치과 임상 영상 아카이브',
        url: `${SITE_URL}/${currentLocale}`,
        description: isEn
          ? 'Closed clinical dental video platform with on-device AI face blur and 70% KRW creator settlement.'
          : '치과의사 면허·치대생 2단계 인증 폐쇄형 임상 영상 플랫폼. 온디바이스 AI 비식별화 및 순매출 70% 원화 정산 지원.',
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web',
        image: `${SITE_URL}/images/og-image-dental.png`,
      },
    ],
  };

  return (
    <html lang={currentLocale}>
      <head>
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          as="style"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd),
          }}
        />
      </head>
      <body
        suppressHydrationWarning
        className={`${dmSans.variable} ${dmSerif.variable} font-sans bg-[#EDF2F7] text-[#0B1F3A] antialiased selection:bg-teal-100 selection:text-teal-950`}
      >
        <GoogleAnalytics />
        <NextIntlClientProvider locale={currentLocale} messages={messages}>
          <AuthProvider>
            <ClientAppLayout>{children}</ClientAppLayout>
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
