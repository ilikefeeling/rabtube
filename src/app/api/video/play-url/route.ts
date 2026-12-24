export const dynamic = 'force-dynamic';

/**
 * POST /api/video/play-url
 * Cloudflare R2 저장 영상에 대한 단기 만료(15분) Signed GET URL 발급 API
 *
 * - 유료 영상 무단 URL 공유 방지: 만료 시간이 짧은 서명 URL을 로그인 회원에게만 발급
 * - 기존 Firebase Storage 영상은 그대로 하위 호환 반환
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb, adminStorage } from '@/lib/firebaseAdmin';
import { createR2PresignedPlayUrl, isR2Configured } from '@/lib/r2Server';
import { canAccessCase, canUploadCase } from '@/lib/rbac';
import { formatKrw, getCasePriceKrw } from '@/lib/settlementService';

async function createFirebaseSignedPlayUrl(storageKey: string, expiresInSec = 900): Promise<string> {
  const bucket = adminStorage.bucket();
  const [signedUrl] = await bucket.file(storageKey).getSignedUrl({
    version: 'v4',
    action: 'read',
    expires: Date.now() + expiresInSec * 1000,
  });
  return signedUrl;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const caseId = String(body.caseId || '').trim();
    const draftId = String(body.draftId || '').trim();

    if (!caseId && !draftId) {
      return NextResponse.json({ error: 'caseId 또는 draftId가 필요합니다.' }, { status: 400 });
    }

    // AI 안경·모바일 48시간 임시 초안 영상 URL 발급 (본인 또는 관리자 전용)
    if (draftId) {
      const authHeader = req.headers.get('authorization') || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
      }
      const decoded = await adminAuth.verifyIdToken(token);
      const draftSnap = await adminDb.collection('video_drafts').doc(draftId).get();
      if (!draftSnap.exists) {
        return NextResponse.json({ error: '초안을 찾을 수 없습니다.' }, { status: 404 });
      }
      const draftData = draftSnap.data()!;
      const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
      const userData = userSnap.exists ? userSnap.data()! : null;
      const isAdmin = userData?.role === 'admin';
      if (draftData.userId !== decoded.uid && !isAdmin) {
        return NextResponse.json({ error: '초안 접근 권한이 없습니다.' }, { status: 403 });
      }
      if (!canUploadCase(userData)) {
        return NextResponse.json({ error: '면허 인증 치과의사(dentist_verified)만 초안을 열람할 수 있습니다.' }, { status: 403 });
      }
      const expiresAtDate = draftData.expiresAt?.toDate ? draftData.expiresAt.toDate() : null;
      if (expiresAtDate && expiresAtDate.getTime() < Date.now()) {
        return NextResponse.json({ error: '48시간 보관 기간이 만료된 초안입니다.' }, { status: 410 });
      }
      if (draftData.storageProvider !== 'r2' || !draftData.storageKey) {
        const fbKey =
          draftData.storageKey ||
          (typeof draftData.videoUrl === 'string' && draftData.videoUrl.startsWith('firebase://')
            ? draftData.videoUrl.slice('firebase://'.length)
            : '');
        if (fbKey) {
          if (fbKey.includes('..') || fbKey.includes('\\') || !fbKey.startsWith(`drafts/${draftData.userId}/`)) {
            return NextResponse.json({ error: '유효하지 않은 초안 storageKey입니다.' }, { status: 403 });
          }
          const playUrl = await createFirebaseSignedPlayUrl(fbKey, 900);
          return NextResponse.json({ provider: 'firebase', playUrl, expiresInSec: 900 });
        }
        return NextResponse.json({ provider: 'firebase', playUrl: draftData.videoUrl || '' });
      }
      const draftKey = String(draftData.storageKey);
      if (
        draftKey.includes('..') ||
        draftKey.includes('\\') ||
        !draftKey.startsWith(`drafts/${draftData.userId}/`)
      ) {
        return NextResponse.json({ error: '유효하지 않은 초안 storageKey입니다.' }, { status: 403 });
      }
      if (!isR2Configured()) {
        return NextResponse.json({ error: 'R2 스토리지 미설정' }, { status: 503 });
      }
      const { playUrl, expiresInSec } = await createR2PresignedPlayUrl({
        key: draftKey,
        expiresInSec: 900,
      });
      return NextResponse.json({ provider: 'r2', playUrl, expiresInSec });
    }

    const caseSnap = await adminDb.collection('cases').doc(caseId).get();
    if (!caseSnap.exists) {
      return NextResponse.json({ error: '케이스를 찾을 수 없습니다.' }, { status: 404 });
    }
    const caseData = caseSnap.data()!;
    const priceKrw = getCasePriceKrw({ priceKrw: caseData.priceKrw, price: caseData.price });

    // 모든 임상 영상은 면허 인증 치과의사 또는 허용된 학생 전용 (본인·관리자 외 원화 결제 열람권 필수)
    {
      const authHeader = req.headers.get('authorization') || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        return NextResponse.json({ error: '치과의사 면허 인증 또는 학생 인증 로그인 후 시청할 수 있습니다.' }, { status: 401 });
      }
      const decoded = await adminAuth.verifyIdToken(token);
      const isOwner = caseData.userId === decoded.uid;
      const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
      const userData = userSnap.exists ? userSnap.data()! : null;
      const isAdmin = userData?.role === 'admin';

      const access = canAccessCase(userData, caseData, decoded.uid);
      if (!access.allowed) {
        const errorMsg =
          access.reason === 'STUDENT_EXPIRED'
            ? '치대·치전원 학생 인증 유효기간(1년)이 만료되었습니다. 재인증 후 시청해 주세요.'
            : access.reason === 'STUDENT_RESTRICTED'
              ? '치과의사 면허 인증 회원 전용 임상 영상입니다. (학생 공개 허용 영상만 열람 가능)'
              : access.reason === 'PRIVATE'
                ? '비공개 영상 접근 권한이 없습니다.'
                : '치과의사 면허 인증 또는 치대·치전원 학생 인증 완료 후 시청할 수 있습니다.';
        return NextResponse.json({ error: errorMsg, code: access.reason }, { status: 403 });
      }
      if (!isOwner && !isAdmin) {
        const unlockSnap = await adminDb.collection('video_unlocks').doc(`${decoded.uid}_${caseId}`).get();
        if (!unlockSnap.exists) {
          return NextResponse.json(
            { error: `영상 시청에는 ${formatKrw(priceKrw)} 원화 결제가 필요합니다.`, code: 'PAYMENT_REQUIRED', priceKrw },
            { status: 402 }
          );
        }
      }
    }

    // Firebase Storage 저장 영상: storageKey(또는 firebase://) 기반 15분 단기 V4 Signed URL 발급
    if (caseData.storageProvider !== 'r2' || !caseData.storageKey) {
      const fbKey =
        caseData.storageKey ||
        (typeof caseData.videoUrl === 'string' && caseData.videoUrl.startsWith('firebase://')
          ? caseData.videoUrl.slice('firebase://'.length)
          : '');
      if (fbKey) {
        if (fbKey.includes('..') || fbKey.includes('\\') || !fbKey.startsWith(`videos/${caseData.userId}/`)) {
          return NextResponse.json({ error: '유효하지 않은 영상 storageKey입니다.' }, { status: 403 });
        }
        const playUrl = await createFirebaseSignedPlayUrl(fbKey, 900);
        return NextResponse.json({
          provider: 'firebase',
          playUrl,
          expiresInSec: 900,
        });
      }
      return NextResponse.json({
        provider: 'firebase',
        playUrl: caseData.videoUrl || '',
      });
    }

    if (!isR2Configured()) {
      return NextResponse.json(
        { error: 'R2 스토리지 설정이 비활성화되어 영상을 불러올 수 없습니다.' },
        { status: 503 }
      );
    }

    const caseKey = String(caseData.storageKey);
    if (
      caseKey.includes('..') ||
      caseKey.includes('\\') ||
      !caseKey.startsWith(`videos/${caseData.userId}/`)
    ) {
      return NextResponse.json({ error: '유효하지 않은 영상 storageKey입니다.' }, { status: 403 });
    }

    const { playUrl, expiresInSec } = await createR2PresignedPlayUrl({
      key: caseKey,
      expiresInSec: 900, // 15분 단기 만료
    });

    return NextResponse.json({
      provider: 'r2',
      playUrl,
      expiresInSec,
    });
  } catch (err: any) {
    console.error('[R2 Play URL Error]', err);
    return NextResponse.json(
      { error: err?.message || '재생 URL 발급 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

