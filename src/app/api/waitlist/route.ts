export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import * as admin from 'firebase-admin';
import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';

const VALID_ROLES = new Set(['creator', 'learner', 'both']);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitize(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function formatKoreanPhone(digits: string): string {
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return digits;
}

/**
 * POST /api/waitlist
 * 랜딩페이지 사전 등록(Waitlist) 신청을 Firestore `waitlist` 컬렉션에 저장합니다.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();

    const role = sanitize(body?.role, 20);
    const name = sanitize(body?.name, 50);
    const org = sanitize(body?.org, 80);
    const email = sanitize(body?.email, 120).toLowerCase();
    const rawPhone = sanitize(body?.phone, 30);
    const phoneDigits = rawPhone.replace(/\D/g, '');
    const source = sanitize(body?.source, 50) || 'landing.html';
    const wantsAiGlasses = Boolean(body?.wantsAiGlasses);

    if (!VALID_ROLES.has(role)) {
      return NextResponse.json(
        { success: false, error: '참여 역할을 올바르게 선택해 주세요.' },
        { status: 400 }
      );
    }

    if (!name) {
      return NextResponse.json(
        { success: false, error: '성함을 입력해 주세요.' },
        { status: 400 }
      );
    }

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { success: false, error: '올바른 이메일 주소를 입력해 주세요.' },
        { status: 400 }
      );
    }

    if (phoneDigits.length < 10 || phoneDigits.length > 11) {
      return NextResponse.json(
        { success: false, error: '연락 가능한 휴대폰 번호를 정확히 입력해 주세요.' },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const col = db.collection('waitlist');
    const phone = formatKoreanPhone(phoneDigits);
    const userAgent = request.headers.get('user-agent')?.slice(0, 200) || '';
    const now = admin.firestore.FieldValue.serverTimestamp();

    // 동일 이메일 중복 신청 확인 → 최신 정보로 업데이트
    const existingSnap = await col.where('email', '==', email).limit(1).get();

    if (!existingSnap.empty) {
      const existingDoc = existingSnap.docs[0]!;
      await existingDoc.ref.update({
        role,
        name,
        org,
        phone,
        phoneDigits,
        source,
        wantsAiGlasses,
        updatedAt: now,
      });

      return NextResponse.json({
        success: true,
        id: existingDoc.id,
        alreadyRegistered: true,
      });
    }

    const docRef = await col.add({
      role,
      name,
      org,
      email,
      phone,
      phoneDigits,
      source,
      wantsAiGlasses,
      status: 'registered',
      userAgent,
      createdAt: now,
      updatedAt: now,
    });

    return NextResponse.json(
      {
        success: true,
        id: docRef.id,
        alreadyRegistered: false,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('[POST /api/waitlist] Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: '사전 등록 처리 중 일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
      },
      { status: 500 }
    );
  }
}

/**
 * GET /api/waitlist
 * 관리자 전용 사전 등록 목록 조회 API
 */
export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1]!;
    const decoded = await getAdminAuth().verifyIdToken(token);
    const db = getAdminDb();

    const userSnap = await db.collection('users').doc(decoded.uid).get();
    if (!userSnap.exists || userSnap.data()?.role !== 'admin') {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    const snap = await db
      .collection('waitlist')
      .orderBy('createdAt', 'desc')
      .limit(500)
      .get();

    const items = snap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        role: data.role,
        name: data.name,
        org: data.org || '',
        email: data.email,
        phone: data.phone,
        source: data.source || 'landing.html',
        wantsAiGlasses: Boolean(data.wantsAiGlasses),
        status: data.status || 'registered',
        createdAt: data.createdAt?.toDate?.()?.toISOString() ?? null,
        updatedAt: data.updatedAt?.toDate?.()?.toISOString() ?? null,
      };
    });

    return NextResponse.json({ success: true, count: items.length, items });
  } catch (error: any) {
    console.error('[GET /api/waitlist] Error:', error);
    return NextResponse.json({ success: false, error: 'Unauthorized or server error' }, { status: 401 });
  }
}

