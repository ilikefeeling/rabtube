export const dynamic = 'force-dynamic';

/**
 * POST /api/stripe/webhook
 * Stripe 원화(KRW) 건당 직접결제 Webhook 수신 및 멱등적 후처리
 */

import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { adminDb } from '@/lib/firebaseAdmin';
import { fulfillKrwPayment, OutOfStockFulfillmentError } from '@/lib/paymentFulfillment';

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
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const meta = session.metadata ?? {};

      if (
        meta.type === 'krw_direct_payment' &&
        session.payment_status === 'paid' &&
        meta.orderId
      ) {
        let receiptUrl: string | null = null;
        const piId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
        if (piId) {
          try {
            const pi = await stripe.paymentIntents.retrieve(piId, { expand: ['latest_charge'] });
            const ch = pi.latest_charge as Stripe.Charge | null;
            receiptUrl = ch?.receipt_url ?? null;
          } catch {
            receiptUrl = null;
          }
        }

        try {
          await fulfillKrwPayment({
            orderId: meta.orderId,
            providerTxId: piId || session.id,
            method: '신용/체크카드',
            receiptUrl,
            paidAmountKrw: Number(session.amount_total ?? 0),
          });
        } catch (fulfillErr: any) {
          if (fulfillErr instanceof OutOfStockFulfillmentError && piId) {
            let refunded = false;
            try {
              await stripe.refunds.create({ payment_intent: piId });
              refunded = true;
            } catch (refundErr) {
              console.error('[Webhook] 재고 소진 자동 환불 실패:', refundErr);
            }
            await adminDb.collection('payments').doc(meta.orderId).update({
              status: refunded ? 'refunded' : 'cancelled',
              refundedAt: refunded ? new Date() : null,
              memo: `${fulfillErr.message} (${refunded ? 'Webhook 자동 환불 완료' : '환불 확인 필요'})`,
              updatedAt: new Date(),
            }).catch(() => {});
          } else {
            throw fulfillErr;
          }
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (err: any) {
    console.error('[Webhook] 처리 오류:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
