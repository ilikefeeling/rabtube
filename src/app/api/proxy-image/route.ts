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

    const bucket = (process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '').trim();

    // 멀티테넌트 Firebase/GCS 호스트는 RabTube 버킷 경로로 엄격히 고정
    if (parsed.hostname === 'firebasestorage.googleapis.com') {
      if (bucket && !parsed.pathname.startsWith(`/v0/b/${bucket}/o/`)) {
        return null;
      }
      return parsed;
    }
    if (parsed.hostname === 'storage.googleapis.com') {
      if (bucket && !parsed.pathname.startsWith(`/${bucket}/`)) {
        return null;
      }
      return parsed;
    }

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

async function readStreamWithLimit(body: ReadableStream<Uint8Array>, maxBytes: number): Promise<Uint8Array | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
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
    const res = await fetch(targetUrl.toString(), {
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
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

    if (!res.body) {
      return new NextResponse('Empty image response', { status: 502 });
    }

    // 스트리밍 바이트 상한 검증으로 Content-Length 없는 대용량 응답 OOM 차단
    const bytes = await readStreamWithLimit(res.body, MAX_IMAGE_BYTES);
    if (!bytes) {
      return new NextResponse('Image too large', { status: 413 });
    }

    return new NextResponse(Buffer.from(bytes), {
      headers: {
        'Content-Type': baseMime,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch {
    return new NextResponse('Error fetching image', { status: 500 });
  }
}
