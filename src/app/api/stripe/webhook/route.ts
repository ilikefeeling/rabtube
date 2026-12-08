export const dynamic = 'force-dynamic';

/**
 * POST /api/stripe/webhook
 * Stripe 이벤트 수신 및 처리 (건별 RAB 충전 전용 — 구독 요금제 폐지)
 */

import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { adminDb } from '@/lib/firebaseAdmin';
import { RAB_EXCHANGE } from '@/types';

export async function POST(req: NextRequest) {
  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!secretKey || !webhookSecret) {
    return NextResponse.json({ error: 'Stripe configuration missing' }, { status: 500 });
  }

  const stripe = new Stripe(secretKey, { apiVersion: '2024-06-20' });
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

        if (
          meta.type === 'rab_purchase' &&
          session.payment_status === 'paid' &&
          meta.userId
        ) {
          const rabAmount = parseInt(meta.rabAmount || '0', 10);
          const krwAmount = parseInt(meta.krwAmount || '0', 10);
          const usdAmount = parseFloat(meta.usdAmount || '0');
          if (Number.isInteger(rabAmount) && rabAmount > 0) {
            await grantRabFromPurchase(
              meta.userId,
              rabAmount,
              krwAmount,
              session.id,
              usdAmount
            );
          }
        }
        break;
      }

      default:
        break;
    }

    return NextResponse.json({ received: true });
  } catch (err: any) {
    console.error('[Webhook] 처리 오류:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/* ── RAB 구매 지급 (원자적 트랜잭션 + session.id 멱등성 보장) ── */
async function grantRabFromPurchase(
  userId: string,
  rabAmount: number,
  krwAmount: number,
  sessionId: string,
  usdAmount?: number
) {
  const paymentRef = adminDb.collection('payments').doc(sessionId);
  const balRef = adminDb.collection('rab_balances').doc(userId);
  const txRef = adminDb.collection('rab_transactions').doc(`stripe_${sessionId}`);

  await adminDb.runTransaction(async (t) => {
    const existingPayment = await t.get(paymentRef);
    if (existingPayment.exists) {
      // 이미 처리된 Stripe 세션 (재전송 시 중복 지급 방지)
      return;
    }

    const balSnap = await t.get(balRef);
    const cur = balSnap.exists
      ? balSnap.data()!
      : { balance: 0, purchasedBalance: 0, earnedBalance: 0, pendingBalance: 0, totalEarned: 0, totalSpent: 0 };

    const curBalance = Number(cur.balance ?? 0);
    const curEarned =
      typeof cur.earnedBalance === 'number'
        ? Math.max(0, Math.min(curBalance, cur.earnedBalance))
        : Math.max(0, Math.min(curBalance, Number(cur.totalEarned ?? 0)));
    const curPurchased =
      typeof cur.purchasedBalance === 'number'
        ? Math.max(0, cur.purchasedBalance)
        : Math.max(0, curBalance - curEarned);

    const nextPurchased = curPurchased + rabAmount;
    const nextBalance = nextPurchased + curEarned;

    // 카드 충전분은 purchasedBalance(출금 불가)에만 적립하여 카드깡 원천 차단
    t.set(balRef, {
      userId,
      balance: nextBalance,
      purchasedBalance: nextPurchased,
      earnedBalance: curEarned,
      pendingBalance: Number(cur.pendingBalance ?? 0),
      totalEarned: Number(cur.totalEarned ?? 0),
      totalSpent: Number(cur.totalSpent ?? 0),
      updatedAt: new Date(),
    });

    const priceDesc =
      usdAmount && usdAmount > 0
        ? `$${usdAmount.toFixed(2)} USD`
        : `₩${(krwAmount || 0).toLocaleString()}원`;

    t.set(txRef, {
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

    t.set(paymentRef, {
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
  });
}
