export const dynamic = 'force-dynamic';

/**
 * POST /api/video/upload-url
 * Cloudflare R2 직접 업로드를 위한 Presigned PUT URL 발급 API
 *
 * - R2 환경변수가 미설정인 경우 HTTP 200과 { provider: 'firebase', fallback: true }를 반환해
 *   클라이언트가 기존 Firebase Storage로 안전하게 폴백할 수 있도록 설계했습니다.
 * - 서버 측에서도 파일 크기 제한(기본 450MB / 예외 900MB) 및 승인 치과의사 권한을 검증합니다.
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { createR2PresignedUploadUrl, isR2Configured } from '@/lib/r2Server';
import { canUploadCase } from '@/lib/rbac';
import { VIDEO_LIMIT_POLICY } from '@/lib/videoGate';

export async function POST(req: NextRequest) {
  try {
    // 1. R2 환경변수 미설정 시 Firebase 안전 폴백 안내
    if (!isR2Configured()) {
      return NextResponse.json({
        provider: 'firebase',
        fallback: true,
        reason: 'R2 환경변수가 아직 설정되지 않아 Firebase Storage 폴백을 사용합니다.',
      });
    }

    // 2. Firebase ID 토큰 검증
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '인증 토큰이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const userId = decoded.uid;

    // 3. 승인된 치과의사(dentist_verified) 또는 관리자 권한 검증 (학생 계정 403 차단)
    const userSnap = await adminDb.collection('users').doc(userId).get();
    if (!userSnap.exists) {
      return NextResponse.json({ error: '회원 정보를 찾을 수 없습니다.' }, { status: 403 });
    }
    const userData = userSnap.data()!;
    if (!canUploadCase(userData)) {
      return NextResponse.json(
        { error: '면허 인증 치과의사(dentist_verified)만 임상 영상을 업로드할 수 있습니다. (학생 계정은 업로드 불가)' },
        { status: 403 }
      );
    }

    // 4. 파일 크기·형식 서버 측 게이트 검증
    const body = await req.json();
    const fileSize = Number(body.fileSize || 0);
    const contentType = String(body.contentType || 'video/mp4');
    const fileExt = String(body.fileExt || 'mp4')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const allowExtended30m = Boolean(body.allowExtended30m);

    if (!contentType.startsWith('video/')) {
      return NextResponse.json({ error: '영상 파일만 업로드할 수 있습니다.' }, { status: 400 });
    }

    const maxBytes = allowExtended30m
      ? VIDEO_LIMIT_POLICY.EXTENDED_MAX_SIZE_BYTES
      : VIDEO_LIMIT_POLICY.STANDARD_MAX_SIZE_BYTES;

    if (fileSize <= 0 || fileSize > maxBytes) {
      const limitLabel = allowExtended30m ? '900MB' : '450MB';
      return NextResponse.json(
        { error: `파일 크기가 허용 상한(${limitLabel})을 초과했습니다.` },
        { status: 400 }
      );
    }

    // 5. R2 Presigned PUT URL 발급 (videos/ 또는 48h 임시 drafts/)
    const safeExt = ['mp4', 'mov', 'webm', 'avi'].includes(fileExt) ? fileExt : 'mp4';
    const safePrefix = body.prefix === 'drafts' ? 'drafts' : 'videos';
    const key = `${safePrefix}/${userId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${safeExt}`;
    const { uploadUrl } = await createR2PresignedUploadUrl({
      key,
      contentType,
      contentLength: fileSize,
      expiresInSec: 900,
    });

    return NextResponse.json({
      provider: 'r2',
      fallback: false,
      uploadUrl,
      storageKey: key,
    });
  } catch (err: any) {
    console.error('[R2 Upload URL Error]', err);
    return NextResponse.json(
      { error: err?.message || '업로드 URL 발급 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

