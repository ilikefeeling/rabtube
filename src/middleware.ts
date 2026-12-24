import { NextRequest, NextResponse } from 'next/server';
import createMiddleware from 'next-intl/middleware';

const intlMiddleware = createMiddleware({
  locales: ['ko', 'en'],
  defaultLocale: 'ko',
  localePrefix: 'always',
});

const ROOT_LEGAL_PATHS = new Set([
  '/terms',
  '/privacy',
  '/consent-guide',
  '/settlement-policy',
]);

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (ROOT_LEGAL_PATHS.has(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = `/ko${pathname}`;
    return NextResponse.redirect(url, 307);
  }
  return intlMiddleware(request);
}

export const config = {
  // Skip all paths that should not be internationalized
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
