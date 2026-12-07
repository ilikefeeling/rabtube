export const dynamic = 'force-dynamic';

/**
 * POST /api/video/play-url
 * Cloudflare R2 저장 영상에 대한 단기 만료(15분) Signed GET URL 발급 API
 *
 * - 유료 영상 무단 URL 공유 방지: 만료 시간이 짧은 서명 URL을 로그인 회원에게만 발급
 * - 기존 Firebase Storage 영상은 그대로 하위 호환 반환
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { createR2PresignedPlayUrl, isR2Configured } from '@/lib/r2Server';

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
      if (draftData.userId !== decoded.uid) {
        const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
        if (!userSnap.exists || userSnap.data()?.role !== 'admin') {
          return NextResponse.json({ error: '초안 접근 권한이 없습니다.' }, { status: 403 });
        }
      }
      if (draftData.storageProvider !== 'r2' || !draftData.storageKey) {
        return NextResponse.json({ provider: 'firebase', playUrl: draftData.videoUrl || '' });
      }
      if (!isR2Configured()) {
        return NextResponse.json({ error: 'R2 스토리지 미설정' }, { status: 503 });
      }
      const { playUrl, expiresInSec } = await createR2PresignedPlayUrl({
        key: String(draftData.storageKey),
        expiresInSec: 900,
      });
      return NextResponse.json({ provider: 'r2', playUrl, expiresInSec });
    }

    const caseSnap = await adminDb.collection('cases').doc(caseId).get();
    if (!caseSnap.exists) {
      return NextResponse.json({ error: '케이스를 찾을 수 없습니다.' }, { status: 404 });
    }
    const caseData = caseSnap.data()!;

    // 기존 Firebase Storage 저장 영상은 하위 호환 그대로 반환
    if (caseData.storageProvider !== 'r2' || !caseData.storageKey) {
      return NextResponse.json({
        provider: 'firebase',
        playUrl: caseData.videoUrl || '',
      });
    }

    // 비공개·회원전용 R2 영상은 인증된 회원만 단기 Signed URL 발급
    if (caseData.visibility !== '전체공개') {
      const authHeader = req.headers.get('authorization') || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        return NextResponse.json({ error: '로그인이 필요한 영상입니다.' }, { status: 401 });
      }
      const decoded = await adminAuth.verifyIdToken(token);
      if (caseData.visibility === '비공개' && caseData.userId !== decoded.uid) {
        const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
        if (!userSnap.exists || userSnap.data()?.role !== 'admin') {
          return NextResponse.json({ error: '비공개 영상 접근 권한이 없습니다.' }, { status: 403 });
        }
      }
    }

    if (!isR2Configured()) {
      return NextResponse.json(
        { error: 'R2 스토리지 설정이 비활성화되어 영상을 불러올 수 없습니다.' },
        { status: 503 }
      );
    }

    const { playUrl, expiresInSec } = await createR2PresignedPlayUrl({
      key: String(caseData.storageKey),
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

