export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/student/submit-manual
 * 해외 치대 등 .ac.kr 도메인 미매칭 학생의 재학증명서 수동 검토 신청 API
 * - 검토 완료(승인·반려) 즉시 관리자 파기 API(/api/admin/purge-student-doc)로 원본 자동 삭제
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { isDentistVerified } from '@/lib/rbac';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const body = await req.json();

    const name = String(body.name || '').trim().slice(0, 60);
    const schoolName = String(body.schoolName || '').trim().slice(0, 100);
    const grade = String(body.grade || '').trim().slice(0, 40);
    const studentDocUrl = String(body.studentDocUrl || body.docUrl || '').trim();
    const pledgeAgreed = body.pledgeAgreed === true;

    if (!pledgeAgreed) {
      return NextResponse.json(
        { error: '치대·치전원 재학생 본인 확인 및 민감정보 마스킹 안내에 동의해 주세요.' },
        { status: 400 }
      );
    }
    if (!name || !schoolName || !studentDocUrl) {
      return NextResponse.json(
        { error: '성명, 소속 치과대학명, 재학증명서 파일을 모두 입력해 주세요.' },
        { status: 400 }
      );
    }
    const expectedPathEncoded = `student_docs%2F${encodeURIComponent(decoded.uid)}%2F`;
    if (
      !studentDocUrl.startsWith('https://firebasestorage.googleapis.com/') ||
      !studentDocUrl.includes(expectedPathEncoded)
    ) {
      return NextResponse.json(
        { error: '유효하지 않은 재학증명서 파일 경로입니다. 다시 업로드해 주세요.' },
        { status: 400 }
      );
    }

    const userRef = adminDb.collection('users').doc(decoded.uid);
    const userSnap = await userRef.get();
    const userData = userSnap.exists ? userSnap.data()! : null;
    if (isDentistVerified(userData)) {
      return NextResponse.json(
        { error: '이미 치과의사 면허 정회원으로 승인된 계정입니다.' },
        { status: 400 }
      );
    }

    const now = new Date();
    await userRef.set(
      {
        name,
        status: 'pending',
        memberTier: 'unverified',
        studentSchoolName: schoolName,
        studentGrade: grade || '재학생',
        studentDocUrl,
        studentSubmittedAt: now,
        updatedAt: now,
      },
      { merge: true }
    );

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[/api/auth/student/submit-manual] 오류:', err);
    return NextResponse.json(
      { error: err?.message || '재학증명서 검토 신청 처리 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

