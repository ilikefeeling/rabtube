export const dynamic = 'force-dynamic';

/**
 * POST /api/video/delete
 * Cloudflare R2 저장 영상 삭제 API (소유자 또는 관리자 전용)
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { deleteR2Object, isR2Configured } from '@/lib/r2Server';
import { canUploadCase } from '@/lib/rbac';

export async function POST(req: NextRequest) {
  try {
    if (!isR2Configured()) {
      return NextResponse.json({ deleted: false, reason: 'R2 not configured' });
    }

    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '인증 토큰이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const body = await req.json();
    const storageKey = String(body.storageKey || '').trim();
    const caseId = String(body.caseId || '').trim();

    if (!storageKey) {
      return NextResponse.json({ deleted: false });
    }
    if (storageKey.includes('..') || storageKey.includes('\\') || storageKey.startsWith('/')) {
      return NextResponse.json({ error: '유효하지 않은 storageKey입니다.' }, { status: 400 });
    }

    // 치과의사 정회원(dentist_verified) 또는 관리자만 영상 삭제 허용 (학생 계정 403 차단)
    const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
    const userData = userSnap.exists ? userSnap.data()! : null;
    if (!canUploadCase(userData)) {
      return NextResponse.json(
        { error: '면허 인증 치과의사만 영상 파일을 삭제할 수 있습니다.' },
        { status: 403 }
      );
    }

    // 소유자(videos/{uid}/ 또는 drafts/{uid}/ 본인 경로) 또는 관리자 전용
    let isAllowed =
      storageKey.startsWith(`videos/${decoded.uid}/`) ||
      storageKey.startsWith(`drafts/${decoded.uid}/`) ||
      userData?.role === 'admin';

    if (!isAllowed) {
      return NextResponse.json({ error: '삭제 권한이 없습니다.' }, { status: 403 });
    }

    await deleteR2Object(storageKey);
    return NextResponse.json({ deleted: true });
  } catch (err: any) {
    console.error('[R2 Delete Error]', err);
    return NextResponse.json(
      { error: err?.message || 'R2 객체 삭제 실패' },
      { status: 500 }
    );
  }
}

