/**
 * PaymentGateway 어댑터 인터페이스 (원화 KRW 건당 직접결제 전용)
 * - 국내 PG(토스페이먼츠 / 포트원) 및 해외(Stripe) 교체가 가능한 어댑터 패턴
 * - 우선순위: TOSS_SECRET_KEY → PORTONE_API_SECRET → STRIPE_SECRET_KEY
 */

import Stripe from 'stripe';
import type { KrwPaymentItemType, PaymentProvider } from '@/types';

export interface CreateCheckoutParams {
  orderId: string;
  userId: string;
  userEmail?: string;
  itemType: KrwPaymentItemType;
  itemId: string;
  itemTitle: string;
  grossKrw: number;
  successUrl: string;
  cancelUrl: string;
  metadata?: Record<string, string>;
}

export interface CreateCheckoutResult {
  provider: PaymentProvider;
  checkoutUrl?: string;
  clientKey?: string;
  orderId: string;
  grossKrw: number;
  providerSessionId?: string;
}

export interface ConfirmPaymentParams {
  orderId: string;
  paymentKey?: string;     // Toss Payments
  providerTxId?: string;   // PortOne / Stripe session_id
  expectedGrossKrw: number;
}

export interface ConfirmPaymentResult {
  paid: boolean;
  provider: PaymentProvider;
  providerTxId: string;
  method: string;
  receiptUrl?: string | null;
  paidAmountKrw: number;
}

export interface CancelPaymentParams {
  providerTxId: string;
  reason: string;
  cancelAmountKrw?: number;
}

export interface PaymentGatewayAdapter {
  readonly provider: PaymentProvider;
  createCheckout(params: CreateCheckoutParams): Promise<CreateCheckoutResult>;
  confirmPayment(params: ConfirmPaymentParams): Promise<ConfirmPaymentResult>;
  cancelPayment(params: CancelPaymentParams): Promise<{ cancelled: boolean }>;
}

/* ── 1. 토스페이먼츠(Toss Payments) 어댑터 ── */
export class TossPaymentsAdapter implements PaymentGatewayAdapter {
  readonly provider: PaymentProvider = 'toss';
  private secretKey: string;
  private clientKey: string;

  constructor(secretKey: string, clientKey: string) {
    this.secretKey = secretKey.trim();
    this.clientKey = clientKey.trim();
  }

  private authHeader() {
    return 'Basic ' + Buffer.from(`${this.secretKey}:`).toString('base64');
  }

  async createCheckout(params: CreateCheckoutParams): Promise<CreateCheckoutResult> {
    // 토스페이먼츠는 클라이언트 결제위젯/결제창에서 clientKey + orderId로 결제 시작 후 /api/payments/confirm 호출
    return {
      provider: 'toss',
      clientKey: this.clientKey,
      orderId: params.orderId,
      grossKrw: params.grossKrw,
    };
  }

  async confirmPayment(params: ConfirmPaymentParams): Promise<ConfirmPaymentResult> {
    if (!params.paymentKey) {
      throw new Error('토스페이먼츠 paymentKey가 필요합니다.');
    }
    const res = await fetch('https://api.tosspayments.com/v1/payments/confirm', {
      method: 'POST',
      headers: {
        Authorization: this.authHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        paymentKey: params.paymentKey,
        orderId: params.orderId,
        amount: params.expectedGrossKrw,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.message || '토스페이먼츠 결제 승인 실패');
    }
    return {
      paid: data.status === 'DONE',
      provider: 'toss',
      providerTxId: String(data.paymentKey || params.paymentKey),
      method: String(data.method || '카드'),
      receiptUrl: data.receipt?.url ?? null,
      paidAmountKrw: Number(data.totalAmount ?? params.expectedGrossKrw),
    };
  }

  async cancelPayment(params: CancelPaymentParams): Promise<{ cancelled: boolean }> {
    const res = await fetch(
      `https://api.tosspayments.com/v1/payments/${encodeURIComponent(params.providerTxId)}/cancel`,
      {
        method: 'POST',
        headers: {
          Authorization: this.authHeader(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          cancelReason: params.reason,
          ...(params.cancelAmountKrw ? { cancelAmount: params.cancelAmountKrw } : {}),
        }),
      }
    );
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data?.message || '토스페이먼츠 결제 취소 실패');
    }
    return { cancelled: true };
  }
}

/* ── 2. 포트원(PortOne V2) 어댑터 ── */
export class PortOneAdapter implements PaymentGatewayAdapter {
  readonly provider: PaymentProvider = 'portone';
  private apiSecret: string;

  constructor(apiSecret: string) {
    this.apiSecret = apiSecret.trim();
  }

  async createCheckout(params: CreateCheckoutParams): Promise<CreateCheckoutResult> {
    return {
      provider: 'portone',
      orderId: params.orderId,
      grossKrw: params.grossKrw,
    };
  }

  async confirmPayment(params: ConfirmPaymentParams): Promise<ConfirmPaymentResult> {
    // 포트원 V2는 주문번호(orderId)를 paymentId로 직접 조회해 타 주문 거래 재사용(리플레이)을 차단
    const txId = params.orderId;
    if (params.providerTxId && params.providerTxId !== params.orderId) {
      throw new Error('포트원 결제 ID가 주문번호와 일치하지 않습니다.');
    }
    const res = await fetch(`https://api.portone.io/payments/${encodeURIComponent(txId)}`, {
      headers: { Authorization: `PortOne ${this.apiSecret}` },
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.message || '포트원 결제 조회 실패');
    }
    if (String(data?.id || '') !== params.orderId) {
      throw new Error('포트원 결제 주문번호 불일치');
    }
    if (data?.currency && String(data.currency).toUpperCase() !== 'KRW') {
      throw new Error('원화(KRW) 결제가 아닙니다.');
    }
    const paidAmt = Number(data?.amount?.total ?? 0);
    if (paidAmt !== params.expectedGrossKrw) {
      throw new Error(`결제 금액 불일치 (요청 ₩${params.expectedGrossKrw}, 결제 ₩${paidAmt})`);
    }
    return {
      paid: data.status === 'PAID',
      provider: 'portone',
      providerTxId: String(data.id || txId),
      method: String(data?.method?.type || '카드'),
      receiptUrl: data?.receiptUrl ?? null,
      paidAmountKrw: paidAmt,
    };
  }

  async cancelPayment(params: CancelPaymentParams): Promise<{ cancelled: boolean }> {
    const res = await fetch(
      `https://api.portone.io/payments/${encodeURIComponent(params.providerTxId)}/cancel`,
      {
        method: 'POST',
        headers: {
          Authorization: `PortOne ${this.apiSecret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          reason: params.reason,
          ...(params.cancelAmountKrw ? { amount: params.cancelAmountKrw } : {}),
        }),
      }
    );
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data?.message || '포트원 결제 취소 실패');
    }
    return { cancelled: true };
  }
}

/* ── 3. Stripe 원화(KRW) 직접결제 어댑터 (현재 샌드박스 즉시 테스트 가능) ── */
export class StripeKrwAdapter implements PaymentGatewayAdapter {
  readonly provider: PaymentProvider = 'stripe';
  private stripe: Stripe;

  constructor(secretKey: string) {
    this.stripe = new Stripe(secretKey.trim(), { apiVersion: '2024-06-20' });
  }

  async createCheckout(params: CreateCheckoutParams): Promise<CreateCheckoutResult> {
    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      customer_email: params.userEmail || undefined,
      line_items: [
        {
          price_data: {
            currency: 'krw',
            unit_amount: Math.round(params.grossKrw), // KRW is a zero-decimal currency in Stripe
            product_data: {
              name: params.itemTitle,
              description:
                params.itemType === 'video'
                  ? 'RabTube 치과 임상 영상 건당 열람권 (VAT 포함)'
                  : 'RabTube 치과 마켓플레이스 원화 직접결제 (VAT 포함)',
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        type: 'krw_direct_payment',
        orderId: params.orderId,
        userId: params.userId,
        itemType: params.itemType,
        itemId: params.itemId,
        grossKrw: String(params.grossKrw),
        ...(params.metadata || {}),
      },
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
    });

    return {
      provider: 'stripe',
      checkoutUrl: session.url ?? undefined,
      orderId: params.orderId,
      grossKrw: params.grossKrw,
      providerSessionId: session.id,
    };
  }

  async confirmPayment(params: ConfirmPaymentParams): Promise<ConfirmPaymentResult> {
    if (!params.providerTxId) {
      throw new Error('Stripe session_id가 필요합니다.');
    }
    const session = await this.stripe.checkout.sessions.retrieve(params.providerTxId, {
      expand: ['payment_intent.latest_charge'],
    });
    if (session.metadata?.type !== 'krw_direct_payment' || session.metadata?.orderId !== params.orderId) {
      throw new Error('Stripe 결제 세션의 주문번호가 일치하지 않습니다.');
    }
    if ((session.currency || '').toLowerCase() !== 'krw') {
      throw new Error('원화(KRW) 결제가 아닙니다.');
    }
    const paidAmt = Number(session.amount_total ?? 0);
    if (paidAmt !== params.expectedGrossKrw) {
      throw new Error(`결제 금액 불일치 (요청 ₩${params.expectedGrossKrw}, 결제 ₩${paidAmt})`);
    }
    const pi = session.payment_intent as Stripe.PaymentIntent | null;
    const latestCharge = pi?.latest_charge as Stripe.Charge | null;
    return {
      paid: session.payment_status === 'paid',
      provider: 'stripe',
      providerTxId: String(pi?.id || session.id),
      method: '신용/체크카드',
      receiptUrl: latestCharge?.receipt_url ?? null,
      paidAmountKrw: paidAmt,
    };
  }

  async cancelPayment(params: CancelPaymentParams): Promise<{ cancelled: boolean }> {
    await this.stripe.refunds.create({
      payment_intent: params.providerTxId,
      ...(params.cancelAmountKrw ? { amount: params.cancelAmountKrw } : {}),
    });
    return { cancelled: true };
  }
}

export function getActivePaymentGateway(preferred?: PaymentProvider): PaymentGatewayAdapter {
  const tossSecret = (process.env.TOSS_SECRET_KEY || '').trim();
  const tossClient = (process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY || '').trim();
  const portoneSecret = (process.env.PORTONE_API_SECRET || '').trim();
  const stripeSecret = (process.env.STRIPE_SECRET_KEY || '').trim();

  if (preferred === 'toss' && tossSecret) return new TossPaymentsAdapter(tossSecret, tossClient);
  if (preferred === 'portone' && portoneSecret) return new PortOneAdapter(portoneSecret);
  if (preferred === 'stripe' && stripeSecret) return new StripeKrwAdapter(stripeSecret);

  if (tossSecret) return new TossPaymentsAdapter(tossSecret, tossClient);
  if (portoneSecret) return new PortOneAdapter(portoneSecret);
  if (stripeSecret) return new StripeKrwAdapter(stripeSecret);

  throw new Error('결제 PG 키가 설정되지 않았습니다. (TOSS_SECRET_KEY, PORTONE_API_SECRET 또는 STRIPE_SECRET_KEY)');
}

