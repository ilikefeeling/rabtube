export const dynamic = 'force-dynamic';

/**
 * POST /api/stripe/webhook
 * Stripe 원화(KRW) 건당 직접결제 Webhook 수신 및 멱등적 후처리
 */

import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { fulfillKrwPayment } from '@/lib/paymentFulfillment';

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

        await fulfillKrwPayment({
          orderId: meta.orderId,
          providerTxId: piId || session.id,
          method: '신용/체크카드',
          receiptUrl,
          paidAmountKrw: Number(session.amount_total ?? 0),
        });
      }
    }

    return NextResponse.json({ received: true });
  } catch (err: any) {
    console.error('[Webhook] 처리 오류:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
