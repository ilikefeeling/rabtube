export const dynamic = 'force-dynamic';

/**
 * POST /api/video/unlock
 * 유료 임상 영상 열람권 검증 (원화 KRW 건당 직접결제 전용)
 * - 본인·관리자 또는 이미 결제 완료(video_unlocks/{uid}_{caseId})된 회원은 즉시 재생 허용
 * - 미결제 회원은 402 Payment Required + priceKrw를 반환해 원화 결제창(/api/payments/checkout)으로 안내
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { canAccessCase } from '@/lib/rbac';
import { getCasePriceKrw } from '@/lib/settlementService';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const viewerUid = decoded.uid;

    const body = await req.json();
    const caseId = String(body.caseId || '').trim();
    if (!caseId) {
      return NextResponse.json({ error: 'caseId가 필요합니다.' }, { status: 400 });
    }

    const [caseSnap, viewerUserSnap, unlockSnap] = await Promise.all([
      adminDb.collection('cases').doc(caseId).get(),
      adminDb.collection('users').doc(viewerUid).get(),
      adminDb.collection('video_unlocks').doc(`${viewerUid}_${caseId}`).get(),
    ]);

    if (!caseSnap.exists) {
      return NextResponse.json({ error: '영상을 찾을 수 없습니다.' }, { status: 404 });
    }

    const caseData = caseSnap.data()!;
    const viewerData = viewerUserSnap.exists ? viewerUserSnap.data()! : null;
    const isAdmin = viewerData?.role === 'admin';
    const isOwner = caseData.userId === viewerUid;

    const access = canAccessCase(viewerData, caseData, viewerUid);
    if (!access.allowed) {
      const errorMsg =
        access.reason === 'STUDENT_EXPIRED'
          ? '치대·치전원 학생 인증 유효기간(1년)이 만료되었습니다. 재인증 후 시청해 주세요.'
          : access.reason === 'STUDENT_RESTRICTED'
            ? '치과의사 면허 인증 회원 전용 임상 영상입니다. (학생 공개 허용 영상만 열람 가능)'
            : access.reason === 'PRIVATE'
              ? '비공개 영상 접근 권한이 없습니다.'
              : '치과의사 면허 인증 또는 치대·치전원 학생 인증 완료 후 영상을 시청할 수 있습니다.';
      return NextResponse.json({ error: errorMsg, code: access.reason }, { status: 403 });
    }
    if (isOwner || isAdmin) {
      return NextResponse.json({ unlocked: true, paid: false, priceKrw: 0 });
    }
    if (unlockSnap.exists) {
      return NextResponse.json({ unlocked: true, alreadyUnlocked: true, paid: false });
    }

    const priceKrw = getCasePriceKrw({ priceKrw: caseData.priceKrw, price: caseData.price });
    return NextResponse.json(
      {
        unlocked: false,
        requiresPayment: true,
        priceKrw,
        error: `이 임상 영상은 ₩${priceKrw.toLocaleString('ko-KR')} 건당 결제 후 영구 시청할 수 있습니다.`,
      },
      { status: 402 }
    );
  } catch (err: any) {
    console.error('[/api/video/unlock] 오류:', err);
    return NextResponse.json({ error: err?.message || '영상 열람권 확인 실패' }, { status: 500 });
  }
}
