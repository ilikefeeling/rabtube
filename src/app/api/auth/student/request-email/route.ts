export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/student/request-email
 * 치과대학·치전원 공식 이메일(.ac.kr) 화이트리스트 기반 학생 인증 링크 발송 API
 * - 15분 만료 일회용 SHA-256 해시 토큰을 student_email_tokens/{hash}에 저장 (원문 미보관)
 * - RESEND_API_KEY 설정 시 HTTP REST로 즉시 발송 (추가 패키지 0, 무료 티어 월 3,000건)
 */

import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { matchDentalSchoolDomain } from '@/lib/dentalSchoolDomains';
import { isDentistVerified, toDateOrNull } from '@/lib/rbac';

const TOKEN_TTL_MS = 15 * 60 * 1000; // 15분
const RESEND_COOLDOWN_MS = 60 * 1000; // 60초 재발송 쿨다운

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    const body = await req.json();

    const studentEmail = String(body.email || body.studentEmail || '').trim().toLowerCase();
    const studentName = String(body.name || '').trim().slice(0, 60);
    const studentGrade = String(body.grade || '').trim().slice(0, 40);
    const pledgeAgreed = body.pledgeAgreed === true;
    const locale = body.locale === 'en' ? 'en' : 'ko';

    if (!pledgeAgreed) {
      return NextResponse.json(
        { error: '치과대학·치전원 재학생 본인 확인 서약에 동의해 주세요.' },
        { status: 400 }
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(studentEmail)) {
      return NextResponse.json({ error: '올바른 대학 이메일 주소를 입력해 주세요.' }, { status: 400 });
    }

    const matchedSchool = matchDentalSchoolDomain(studentEmail);
    if (!matchedSchool) {
      return NextResponse.json(
        {
          error:
            '지원되는 국내 11개 치과대학·치전원 공식 도메인(.ac.kr)이 아닙니다. 해외 치대 등은 아래 재학증명서 수동 검토 트랙을 이용해 주세요.',
          code: 'DOMAIN_NOT_WHITELISTED',
        },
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

    const lastSent = toDateOrNull(userData?.lastStudentEmailSentAt);
    if (lastSent && Date.now() - lastSent.getTime() < RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - lastSent.getTime())) / 1000);
      return NextResponse.json(
        { error: `인증 메일은 1분에 1회만 요청할 수 있습니다. (${waitSec}초 후 다시 시도해 주세요.)` },
        { status: 429 }
      );
    }

    // 15분 만료 일회용 토큰 생성 (DB에는 SHA-256 해시만 저장)
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + TOKEN_TTL_MS);

    await Promise.all([
      adminDb.collection('student_email_tokens').doc(tokenHash).set({
        uid: decoded.uid,
        name: studentName,
        email: studentEmail,
        domain: matchedSchool.domain,
        schoolName: matchedSchool.schoolNameKo,
        grade: studentGrade || '재학생',
        pledgeAgreedAt: now,
        createdAt: now,
        expiresAt,
        usedAt: null,
      }),
      userRef.set({ lastStudentEmailSentAt: now }, { merge: true }),
    ]);

    const appUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      req.nextUrl.origin ||
      'https://www.rabtube.com'
    )
      .trim()
      .replace(/\/+$/, '');
    const verifyUrl = `${appUrl}/api/auth/student/verify-email?token=${rawToken}&locale=${locale}`;

    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    const mailFrom = (process.env.STUDENT_MAIL_FROM || 'RabTube <noreply@rabtube.com>').trim();

    if (resendKey) {
      const mailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          from: mailFrom,
          to: [studentEmail],
          subject: '[RabTube] 치대·치전원 학생 인증을 완료해 주세요 (15분 유효)',
          html: `
            <div style="font-family: sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
              <h2 style="color: #0f766e; margin-top: 0;">RabTube 치대·치전원 학생 인증</h2>
              <p><strong>${matchedSchool.schoolNameKo}</strong> 재학생 인증 요청이 접수되었습니다.</p>
              <p>아래 버튼을 클릭하면 <strong>전체 임상 영상 유료 열람 권한(1년 유효)</strong>이 즉시 활성화됩니다. (업로드·판매·정산·마켓플레이스는 면허 인증 치과의사 전용입니다.)</p>
              <div style="margin: 24px 0; text-align: center;">
                <a href="${verifyUrl}" style="display: inline-block; background: #0f766e; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold;">
                  학생 이메일 인증 완료하기
                </a>
              </div>
              <p style="font-size: 12px; color: #64748b;">본 링크는 15분간 1회만 유효합니다. 본인이 요청하지 않은 경우 이 메일을 무시해 주세요.</p>
            </div>
          `,
        }),
      });

      if (!mailRes.ok) {
        const errBody = await mailRes.text().catch(() => '');
        console.error('[StudentEmail] Resend 발송 실패:', mailRes.status, errBody);
        return NextResponse.json(
          { error: '인증 메일 발송 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' },
          { status: 502 }
        );
      }

      return NextResponse.json({
        sent: true,
        schoolName: matchedSchool.schoolNameKo,
        domain: matchedSchool.domain,
        expiresInMinutes: 15,
      });
    }

    if (process.env.NODE_ENV !== 'production') {
      console.log(`[StudentEmail DEV] Verify URL for ${studentEmail}: ${verifyUrl}`);
    }

    return NextResponse.json(
      {
        error:
          '현재 이메일 발송 환경(RESEND_API_KEY)이 설정되지 않았습니다. 아래 재학증명서 수동 검토 트랙을 이용하거나 관리자에게 문의해 주세요.',
        code: 'MAIL_NOT_CONFIGURED',
      },
      { status: 503 }
    );
  } catch (err: any) {
    console.error('[/api/auth/student/request-email] 오류:', err);
    return NextResponse.json(
      { error: err?.message || '학생 인증 메일 요청 처리 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

