import { NextResponse } from 'next/server';

const ALLOWED_IMAGE_HOSTS = new Set([
  'firebasestorage.googleapis.com',
  'storage.googleapis.com',
  'lh3.googleusercontent.com',
  'k.kakaocdn.net',
  'img1.kakaocdn.net',
]);

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_RASTER_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

function isAllowedImageUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    const r2Host = process.env.R2_PUBLIC_BASE_URL
      ? new URL(process.env.R2_PUBLIC_BASE_URL).hostname
      : null;
    if (ALLOWED_IMAGE_HOSTS.has(parsed.hostname) || (r2Host && parsed.hostname === r2Host)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawUrl = searchParams.get('url');

  if (!rawUrl) {
    return new NextResponse('Missing url', { status: 400 });
  }

  const targetUrl = isAllowedImageUrl(rawUrl);
  if (!targetUrl) {
    return new NextResponse('Disallowed image URL', { status: 403 });
  }

  try {
    const res = await fetch(targetUrl.toString(), { redirect: 'error' });
    if (!res.ok) {
      return new NextResponse(`Failed to fetch image: ${res.statusText}`, { status: res.status });
    }

    const rawContentType = (res.headers.get('content-type') || '').toLowerCase();
    const baseMime = rawContentType.split(';')[0].trim();
    if (!ALLOWED_RASTER_MIMES.has(baseMime)) {
      return new NextResponse('Invalid content type', { status: 415 });
    }

    const declaredLen = Number(res.headers.get('content-length') || '0');
    if (declaredLen > MAX_IMAGE_BYTES) {
      return new NextResponse('Image too large', { status: 413 });
    }

    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_IMAGE_BYTES) {
      return new NextResponse('Image too large', { status: 413 });
    }

    return new NextResponse(buf, {
      headers: {
        'Content-Type': baseMime,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch {
    return new NextResponse('Error fetching image', { status: 500 });
  }
}
