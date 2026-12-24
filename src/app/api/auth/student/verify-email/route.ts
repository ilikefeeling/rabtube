export const dynamic = 'force-dynamic';

/**
 * GET /api/auth/student/verify-email?token=...&locale=ko
 * 치대·치전원 이메일 인증 링크 검증 → student_verified 자동 승인 (+1년 만료 설정)
 */

import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { adminDb } from '@/lib/firebaseAdmin';
import { isDentistVerified } from '@/lib/rbac';

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  const locale = req.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ko';
  const rawToken = String(req.nextUrl.searchParams.get('token') || '').trim();
  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    req.nextUrl.origin ||
    'https://www.rabtube.com'
  )
    .trim()
    .replace(/\/+$/, '');

  if (!rawToken || !/^[a-f0-9]{64}$/i.test(rawToken)) {
    return NextResponse.redirect(`${appUrl}/${locale}/dashboard/verify?student_error=invalid_token`);
  }

  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const tokenRef = adminDb.collection('student_email_tokens').doc(tokenHash);

  try {
    await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(tokenRef);
      if (!snap.exists) {
        throw new Error('INVALID_TOKEN');
      }
      const data = snap.data()!;
      if (data.usedAt) {
        throw new Error('TOKEN_ALREADY_USED');
      }
      const expiresAt: Date | null = data.expiresAt?.toDate ? data.expiresAt.toDate() : null;
      if (!expiresAt || expiresAt.getTime() < Date.now()) {
        throw new Error('TOKEN_EXPIRED');
      }

      const uid = String(data.uid || '');
      if (!uid) throw new Error('INVALID_TOKEN');

      const userRef = adminDb.collection('users').doc(uid);
      const userSnap = await tx.get(userRef);
      const userData = userSnap.exists ? userSnap.data()! : null;
      if (isDentistVerified(userData)) {
        throw new Error('ALREADY_DENTIST');
      }

      const now = new Date();
      const studentExpiresAt = new Date(now.getTime() + ONE_YEAR_MS);
      const tokenName = String(data.name || '').trim();
      const currentName = String(userData?.name || '').trim();
      const resolvedName =
        tokenName && (!currentName || currentName === '카카오 유저') ? tokenName : currentName;

      tx.update(tokenRef, { usedAt: now });
      tx.set(
        userRef,
        {
          ...(resolvedName ? { name: resolvedName } : {}),
          status: 'approved',
          memberTier: 'student_verified',
          verifiedEmailDomain: String(data.domain || ''),
          studentEmail: String(data.email || ''),
          studentSchoolName: String(data.schoolName || ''),
          studentGrade: String(data.grade || ''),
          studentVerifiedAt: now,
          studentExpiresAt,
          updatedAt: now,
        },
        { merge: true }
      );
    });

    return NextResponse.redirect(`${appUrl}/${locale}/dashboard/verify?student_verified=1`);
  } catch (err: any) {
    const code = String(err?.message || 'verify_failed').toLowerCase();
    return NextResponse.redirect(`${appUrl}/${locale}/dashboard/verify?student_error=${encodeURIComponent(code)}`);
  }
}

