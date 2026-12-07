export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/check-duplicate
 * 전화번호 / CI 중복 가입 여부 확인 전용 API (boolean만 반환, 원문 열람 불가)
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const phoneNumber = typeof body.phoneNumber === 'string' ? body.phoneNumber.replace(/[^0-9]/g, '') : '';
    const ciValue = typeof body.ciValue === 'string' ? body.ciValue.trim() : '';

    if (!phoneNumber && !ciValue) {
      return NextResponse.json({ exists: false });
    }

    if (phoneNumber) {
      if (phoneNumber.length < 9 || phoneNumber.length > 13) {
        return NextResponse.json({ exists: false });
      }
      const snap = await adminDb.collection('phone_numbers').doc(phoneNumber).get();
      return NextResponse.json({ exists: snap.exists });
    }

    const snap = await adminDb.collection('ci_values').doc(ciValue).get();
    return NextResponse.json({ exists: snap.exists });
  } catch (err: any) {
    console.error('[Check Duplicate Error]', err);
    return NextResponse.json({ error: '중복 확인 중 오류가 발생했습니다.' }, { status: 500 });
  }
}

