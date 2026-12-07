export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/purge-license
 * 정회원 승인 완료 시 치과의사 면허증 사본 이미지/PDF 자동 파기 API (개인정보 최소 보관 원칙)
 *
 * - 면허번호(licenseNumber)는 워터마크·신원 확인용으로 유지하고,
 *   원본 면허증 스캔 파일(licenses/{userId}/*)과 licenseUrl만 즉시 파기합니다.
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb, adminStorage } from '@/lib/firebaseAdmin';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '관리자 인증이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const adminSnap = await adminDb.collection('users').doc(decoded.uid).get();
    if (!adminSnap.exists || adminSnap.data()?.role !== 'admin') {
      return NextResponse.json({ error: '관리자 권한이 필요합니다.' }, { status: 403 });
    }

    const body = await req.json();
    const targetUserId = String(body.userId || '').trim();
    if (!targetUserId || targetUserId.includes('/') || targetUserId.includes('..')) {
      return NextResponse.json({ error: '유효하지 않은 userId입니다.' }, { status: 400 });
    }

    let deletedFiles = 0;
    try {
      const bucket = adminStorage.bucket();
      const [files] = await bucket.getFiles({ prefix: `licenses/${targetUserId}/` });
      for (const f of files) {
        await f.delete().catch(() => {});
        deletedFiles++;
      }
    } catch (storageErr) {
      console.warn('[Purge License] Storage cleanup warning:', storageErr);
    }

    await adminDb.collection('users').doc(targetUserId).set(
      {
        licenseUrl: '',
        licensePurgedAt: new Date(),
        licensePurgedBy: decoded.uid,
      },
      { merge: true }
    );

    return NextResponse.json({
      purged: true,
      deletedFiles,
    });
  } catch (err: any) {
    console.error('[Purge License Error]', err);
    return NextResponse.json(
      { error: err?.message || '면허증 사본 파기 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

