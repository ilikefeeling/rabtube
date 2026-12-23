export const dynamic = 'force-dynamic';

/**
 * POST /api/payments/confirm
 * PG 결제 승인 검증 및 멱등적 후처리 (토스페이먼츠 / 포트원 / Stripe 공통)
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { getActivePaymentGateway } from '@/lib/paymentGateway';
import { fulfillKrwPayment, OutOfStockFulfillmentError } from '@/lib/paymentFulfillment';
import type { PaymentProvider } from '@/types';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const body = await req.json();
    const orderId = String(body.orderId || '').trim();
    const paymentKey = body.paymentKey ? String(body.paymentKey).trim() : undefined;
    const providerTxId = body.providerTxId ? String(body.providerTxId).trim() : undefined;

    if (!orderId) {
      return NextResponse.json({ error: 'orderId가 필요합니다.' }, { status: 400 });
    }

    const paySnap = await adminDb.collection('payments').doc(orderId).get();
    if (!paySnap.exists) {
      return NextResponse.json({ error: '주문 정보를 찾을 수 없습니다.' }, { status: 404 });
    }

    const pay = paySnap.data()!;
    if (pay.userId !== decoded.uid) {
      return NextResponse.json({ error: '본인의 결제 건만 승인 확인할 수 있습니다.' }, { status: 403 });
    }

    if (pay.status === 'paid') {
      return NextResponse.json({
        confirmed: true,
        alreadyPaid: true,
        itemType: pay.itemType,
        itemId: pay.itemId,
      });
    }

    const storedProviderTxId = pay.providerTxId ? String(pay.providerTxId).trim() : undefined;
    if (storedProviderTxId && providerTxId && providerTxId !== storedProviderTxId) {
      return NextResponse.json(
        { error: '결제 거래 식별자(providerTxId)가 주문 정보와 일치하지 않습니다.' },
        { status: 400 }
      );
    }

    const gateway = getActivePaymentGateway(pay.provider as PaymentProvider);
    const verified = await gateway.confirmPayment({
      orderId,
      paymentKey,
      providerTxId: storedProviderTxId || providerTxId || undefined,
      expectedGrossKrw: Number(pay.grossKrw || 0),
    });

    if (!verified.paid) {
      return NextResponse.json({ error: '결제가 아직 완료되지 않았습니다.' }, { status: 402 });
    }

    try {
      const result = await fulfillKrwPayment({
        orderId,
        providerTxId: verified.providerTxId,
        method: verified.method,
        receiptUrl: verified.receiptUrl,
        paidAmountKrw: verified.paidAmountKrw,
      });

      return NextResponse.json({
        confirmed: true,
        ...result,
      });
    } catch (fulfillErr: any) {
      if (fulfillErr instanceof OutOfStockFulfillmentError) {
        let refunded = false;
        try {
          await gateway.cancelPayment({
            providerTxId: verified.providerTxId,
            reason: fulfillErr.message,
          });
          refunded = true;
        } catch (cancelErr) {
          console.error('[/api/payments/confirm] 재고 소진 자동 환불 실패:', cancelErr);
        }
        await adminDb.collection('payments').doc(orderId).update({
          status: refunded ? 'refunded' : 'cancelled',
          refundedAt: refunded ? new Date() : null,
          memo: `${fulfillErr.message} (${refunded ? '자동 환불 완료' : '환불 확인 필요'})`,
          updatedAt: new Date(),
        }).catch(() => {});
        return NextResponse.json(
          {
            error: refunded
              ? `${fulfillErr.message} 결제가 자동으로 취소(환불)되었습니다.`
              : `${fulfillErr.message} 자동 환불 처리 확인이 필요합니다. 고객센터로 문의해 주세요.`,
            refunded,
          },
          { status: 409 }
        );
      }
      throw fulfillErr;
    }
  } catch (err: any) {
    console.error('[/api/payments/confirm] 오류:', err);
    return NextResponse.json({ error: err?.message || '결제 승인 처리 실패' }, { status: 500 });
  }
}

