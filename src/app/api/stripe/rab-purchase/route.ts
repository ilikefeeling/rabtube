export const dynamic = 'force-dynamic';

/**
 * POST /api/stripe/rab-purchase
 * RAB 토큰 직접 구매 세션 생성 (연속형 과금율 계산)
 */

import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { adminAuth } from '@/lib/firebaseAdmin';
import { calculateBilling, MIN_RAB, MAX_RAB } from '@/lib/billingService';

export async function POST(req: NextRequest) {
  try {
    const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    if (!secretKey) {
      return NextResponse.json({ error: 'Stripe 결제 설정이 비활성화되어 있습니다.' }, { status: 503 });
    }

    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }
    const decoded = await adminAuth.verifyIdToken(token);
    const userId = decoded.uid;

    const { rabAmount, email } = await req.json();
    const parsedRab = Number(rabAmount);

    if (!Number.isInteger(parsedRab) || parsedRab < MIN_RAB || parsedRab > MAX_RAB) {
      return NextResponse.json(
        { error: `구매 수량은 ${MIN_RAB.toLocaleString()}~${MAX_RAB.toLocaleString()} RAB 사이 정수여야 합니다.` },
        { status: 400 }
      );
    }

    const billing = calculateBilling(parsedRab);
    const unitAmountCents = Math.round(billing.price * 100);
    if (unitAmountCents < 50) {
      return NextResponse.json({ error: '최소 결제 금액은 $0.50 이상이어야 합니다.' }, { status: 400 });
    }

    const stripe = new Stripe(secretKey, { apiVersion: '2024-06-20' });
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.rabtube.com').trim().replace(/\/+$/, '');
    const customerEmail = decoded.email || (typeof email === 'string' && email.includes('@') ? email : undefined);

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      ...(customerEmail ? { customer_email: customerEmail } : {}),
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: `RabTube RAB 토큰 ${billing.rab.toLocaleString()}개`,
              description: `RAB 토큰 ${billing.rab.toLocaleString()}개 구매 ($${billing.price} USD)`,
            },
            unit_amount: unitAmountCents,
          },
          quantity: 1,
        },
      ],
      metadata: {
        userId,
        type: 'rab_purchase',
        usdAmount: String(billing.price),
        rabAmount: String(billing.rab),
      },
      success_url: `${appUrl}/points?purchase=success&rab=${billing.rab}`,
      cancel_url: `${appUrl}/points?purchase=canceled`,
      locale: 'ko',
    });

    return NextResponse.json({ url: session.url });
  } catch (err: any) {
    console.error('[RAB Purchase]', err);
    return NextResponse.json({ error: err.message || '결제 세션 생성 실패' }, { status: 500 });
  }
}
