export const dynamic = 'force-dynamic';

/**
 * POST /api/stripe/webhook
 * Stripe 이벤트 수신 및 처리 (건별 RAB 충전 전용 — 구독 요금제 폐지)
 */

import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { adminDb } from '@/lib/firebaseAdmin';
import { RAB_EXCHANGE } from '@/types';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2024-06-20',
});

const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!;

export async function POST(req: NextRequest) {
  const body = await req.text();
  const signature = req.headers.get('stripe-signature') ?? '';

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
  } catch (err: any) {
    console.error('[Webhook] signature 검증 실패:', err.message);
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const meta = session.metadata ?? {};

        if (meta.type === 'rab_purchase') {
          const rabAmount = parseInt(meta.rabAmount || '0', 10);
          const krwAmount = parseInt(meta.krwAmount || '0', 10);
          const usdAmount = parseFloat(meta.usdAmount || '0');
          await grantRabFromPurchase(
            meta.userId,
            rabAmount,
            krwAmount,
            session.id,
            usdAmount
          );
        }
        break;
      }

      default:
        console.log(`[Webhook] 미처리 이벤트: ${event.type}`);
    }

    return NextResponse.json({ received: true });
  } catch (err: any) {
    console.error('[Webhook] 처리 오류:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/* ── RAB 구매 지급 ───────────────── */
async function grantRabFromPurchase(
  userId: string,
  rabAmount: number,
  krwAmount: number,
  sessionId: string,
  usdAmount?: number
) {
  const balRef = adminDb.collection('rab_balances').doc(userId);
  const balSnap = await balRef.get();
  const cur = balSnap.exists
    ? balSnap.data()!
    : { balance: 0, pendingBalance: 0, totalEarned: 0, totalSpent: 0 };

  const nextBalance = (cur.balance ?? 0) + rabAmount;

  await balRef.set({
    userId,
    balance: nextBalance,
    pendingBalance: cur.pendingBalance ?? 0,
    totalEarned: (cur.totalEarned ?? 0) + rabAmount,
    totalSpent: cur.totalSpent ?? 0,
    updatedAt: new Date(),
  });

  const priceDesc =
    usdAmount && usdAmount > 0
      ? `$${usdAmount.toFixed(2)} USD`
      : `₩${(krwAmount || 0).toLocaleString()}원`;

  await adminDb.collection('rab_transactions').add({
    userId,
    type: 'RAB_PURCHASE',
    amount: rabAmount,
    balanceAfter: nextBalance,
    status: 'confirmed',
    description: `RAB 구매: ${priceDesc} → +${rabAmount} RAB`,
    relatedCaseId: null,
    confirmedAt: null,
    createdAt: new Date(),
  });

  await adminDb.collection('payments').add({
    userId,
    type: 'rab_purchase',
    status: 'succeeded',
    amountKrw:
      krwAmount > 0
        ? krwAmount
        : Math.round((usdAmount || 0) * RAB_EXCHANGE.fxKrwPerUsd),
    amountRab: rabAmount,
    stripePaymentId: sessionId,
    description: `RAB ${rabAmount}개 구매 (${priceDesc})`,
    createdAt: new Date(),
  });
}
