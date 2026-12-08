/**
 * Stripe 결제 서비스 (건별 RAB 직접 충전 전용 — 구독 요금제 폐지)
 */

import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  Timestamp,
} from 'firebase/firestore';
import { db, auth } from './firebase';
import type { PaymentRecord } from '@/types';

const COL = {
  PAYMENTS: 'payments',
} as const;

/* ─────────────────────────────────────
   RAB 직접 구매 ($0.01988 / RAB)
───────────────────────────────────── */

export async function createRabPurchaseSession(
  userId: string,
  rabAmount: number,
  email: string,
  idToken?: string
): Promise<string> {
  const token = idToken || (await auth.currentUser?.getIdToken());
  if (!token) throw new Error('로그인이 필요합니다.');

  const res = await fetch('/api/stripe/rab-purchase', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ userId, rabAmount, email }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'RAB 구매 세션 생성 실패');
  }
  const { url } = await res.json();
  return url;
}

/* ─────────────────────────────────────
   결제 내역 조회
───────────────────────────────────── */

export async function getPaymentHistory(
  userId: string,
  count = 20
): Promise<PaymentRecord[]> {
  const q = query(
    collection(db, COL.PAYMENTS),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc'),
    limit(count)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({
    ...d.data(),
    id: d.id,
    createdAt: (d.data().createdAt as Timestamp)?.toDate() ?? new Date(),
  })) as PaymentRecord[];
}
