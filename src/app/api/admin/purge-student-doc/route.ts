export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/purge-student-doc
 * 관리자 전용: 해외 치대 등 예외 트랙 학생 재학증명서 승인/반려 처리 + 원본 사본 즉시 자동 파기
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb, adminStorage } from '@/lib/firebaseAdmin';

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const adminSnap = await adminDb.collection('users').doc(decoded.uid).get();
    if (!adminSnap.exists || adminSnap.data()?.role !== 'admin') {
      return NextResponse.json({ error: '관리자 권한이 필요합니다.' }, { status: 403 });
    }

    const body = await req.json();
    const targetUserId = String(body.userId || '').trim();
    const decision = body.decision === 'approve' ? 'approve' : body.decision === 'reject' ? 'reject' : 'purge_only';
    const rejectionReason = String(body.rejectionReason || '').trim().slice(0, 300);

    if (!targetUserId || targetUserId.includes('/') || targetUserId.includes('..')) {
      return NextResponse.json({ error: '유효하지 않은 사용자 ID입니다.' }, { status: 400 });
    }

    // 1. Storage student_docs/{targetUserId}/* 원본 파일 즉시 파기
    let deletedCount = 0;
    try {
      const bucket = adminStorage.bucket();
      const [files] = await bucket.getFiles({ prefix: `student_docs/${targetUserId}/` });
      await Promise.all(
        files.map(async (f) => {
          await f.delete().catch(() => {});
          deletedCount += 1;
        })
      );
    } catch (storageErr) {
      console.warn('[purge-student-doc] Storage cleanup warning:', storageErr);
    }

    // 2. Firestore 상태 반영 및 사본 URL 삭제
    const now = new Date();
    const updatePayload: Record<string, any> = {
      studentDocUrl: '',
      studentDocPurgedAt: now,
      studentDocPurgedBy: decoded.uid,
      updatedAt: now,
    };

    if (decision === 'approve') {
      updatePayload.status = 'approved';
      updatePayload.memberTier = 'student_verified';
      updatePayload.studentVerifiedAt = now;
      updatePayload.studentExpiresAt = new Date(now.getTime() + ONE_YEAR_MS);
    } else if (decision === 'reject') {
      updatePayload.status = 'rejected';
      updatePayload.memberTier = 'unverified';
      if (rejectionReason) updatePayload.rejectionReason = rejectionReason;
    }

    await adminDb.collection('users').doc(targetUserId).set(updatePayload, { merge: true });

    return NextResponse.json({
      success: true,
      deletedFiles: deletedCount,
      decision,
    });
  } catch (err: any) {
    console.error('[/api/admin/purge-student-doc] 오류:', err);
    return NextResponse.json(
      { error: err?.message || '학생 재학증명서 파기 처리 실패' },
      { status: 500 }
    );
  }
}

