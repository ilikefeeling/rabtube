export const dynamic = 'force-dynamic';

/**
 * POST /api/payments/checkout
 * 원화(KRW) 건당 직접결제 세션 생성 (임상 영상 단건 구매 / 마켓플레이스 상품 구매)
 * - 서버에서 단가 재검증 + 순매출(VAT·PG수수료 차감) 70:30 산식 사전 기록
 * - 디지털 콘텐츠 청약철회 제한 동의 필수(withdrawalRestrictionAgreed === true)
 */

import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { getActivePaymentGateway } from '@/lib/paymentGateway';
import { canAccessCase, canPurchaseMarketplace } from '@/lib/rbac';
import { calculateKrwSettlement, getCasePriceKrw, getProductPriceKrw } from '@/lib/settlementService';
import { KRW_POLICY, type KrwPaymentItemType, type PaymentProvider } from '@/types';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const userId = decoded.uid;

    const body = await req.json();
    const itemType: KrwPaymentItemType = body.itemType === 'product' ? 'product' : 'video';
    const itemId = String(body.itemId || '').trim();
    const locale = body.locale === 'en' ? 'en' : 'ko';
    const withdrawalRestrictionAgreed = body.withdrawalRestrictionAgreed === true;
    const preferredProvider = body.provider as PaymentProvider | undefined;

    if (!itemId) {
      return NextResponse.json({ error: '결제 대상(itemId)이 필요합니다.' }, { status: 400 });
    }
    if (!withdrawalRestrictionAgreed) {
      return NextResponse.json(
        { error: '디지털 콘텐츠 시청 개시 후 청약철회(환불) 제한 안내에 동의해 주세요.' },
        { status: 400 }
      );
    }

    const userSnap = await adminDb.collection('users').doc(userId).get();
    const userData = userSnap.exists ? userSnap.data()! : null;
    const isAdmin = userData?.role === 'admin';

    let grossKrw = 0;
    let itemTitle = '';
    let creatorId: string | null = null;
    let quantity = 1;
    let shippingAddress: string | null = null;
    let memo: string | null = null;

    if (itemType === 'video') {
      const caseSnap = await adminDb.collection('cases').doc(itemId).get();
      if (!caseSnap.exists) {
        return NextResponse.json({ error: '임상 영상을 찾을 수 없습니다.' }, { status: 404 });
      }
      const c = caseSnap.data()!;
      const isOwner = c.userId === userId;
      const access = canAccessCase(userData, c, userId);
      if (!access.allowed) {
        const errorMsg =
          access.reason === 'STUDENT_EXPIRED'
            ? '치대·치전원 학생 인증 유효기간(1년)이 만료되었습니다. 재인증 후 결제·시청해 주세요.'
            : access.reason === 'STUDENT_RESTRICTED'
              ? '치과의사 면허 인증 회원 전용 임상 영상입니다. (학생 공개 허용 영상만 결제·열람 가능)'
              : access.reason === 'PRIVATE'
                ? '비공개 영상은 결제할 수 없습니다.'
                : '치과의사 면허 인증 또는 치대·치전원 학생 인증 완료 후 결제할 수 있습니다.';
        return NextResponse.json({ error: errorMsg, code: access.reason }, { status: 403 });
      }
      if (isOwner || isAdmin) {
        return NextResponse.json({ unlocked: true, freeAccess: true, grossKrw: 0 });
      }

      const existingUnlock = await adminDb.collection('video_unlocks').doc(`${userId}_${itemId}`).get();
      if (existingUnlock.exists) {
        return NextResponse.json({ unlocked: true, alreadyUnlocked: true, grossKrw: 0 });
      }

      grossKrw = getCasePriceKrw({ priceKrw: c.priceKrw, price: c.price });
      if (grossKrw < KRW_POLICY.MIN_CASE_PRICE_KRW || grossKrw > KRW_POLICY.MAX_CASE_PRICE_KRW) {
        return NextResponse.json({ error: '유효하지 않은 영상 결제 단가입니다.' }, { status: 400 });
      }
      itemTitle = String(c.title || '치과 임상 영상 열람권');
      creatorId = String(c.userId || '');
    } else {
      if (!canPurchaseMarketplace(userData)) {
        return NextResponse.json(
          { error: '치과 기자재 마켓플레이스는 면허 인증 치과의사(dentist_verified) 전용입니다.' },
          { status: 403 }
        );
      }
      quantity = Number(body.quantity || 1);
      shippingAddress = String(body.shippingAddress || '').trim();
      memo = typeof body.memo === 'string' ? body.memo.trim().slice(0, 500) : '';

      if (!shippingAddress) {
        return NextResponse.json({ error: '배송지 주소를 입력해 주세요.' }, { status: 400 });
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
        return NextResponse.json({ error: '수량은 1~100 사이 정수여야 합니다.' }, { status: 400 });
      }

      const prodSnap = await adminDb.collection('shop_products').doc(itemId).get();
      if (!prodSnap.exists) {
        return NextResponse.json({ error: '상품을 찾을 수 없습니다.' }, { status: 404 });
      }
      const p = prodSnap.data()!;
      if (p.isActive === false) {
        return NextResponse.json({ error: '현재 판매 중지된 상품입니다.' }, { status: 400 });
      }
      if (Number(p.stock || 0) < quantity) {
        return NextResponse.json({ error: `재고가 부족합니다. (남은 재고: ${p.stock}개)` }, { status: 400 });
      }
      const unitKrw = getProductPriceKrw({ priceKrw: p.priceKrw ?? p.priceCash, priceRab: p.priceRab });
      if (unitKrw < 1000) {
        return NextResponse.json({ error: '유효하지 않은 상품 가격입니다.' }, { status: 400 });
      }
      grossKrw = unitKrw * quantity;
      itemTitle = `${String(p.name || '치과 기자재')} × ${quantity}`;
      creatorId = p.supplierId ? String(p.supplierId) : null;
    }

    const breakdown = calculateKrwSettlement(grossKrw);
    const orderId = `pay_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin || 'https://www.rabtube.com').trim().replace(/\/+$/, '');
    const returnPath = itemType === 'video' ? `/${locale}/billing` : `/${locale}/marketplace`;

    const gateway = getActivePaymentGateway(preferredProvider);
    const checkout = await gateway.createCheckout({
      orderId,
      userId,
      userEmail: decoded.email || userData?.email || undefined,
      itemType,
      itemId,
      itemTitle,
      grossKrw,
      successUrl: `${appUrl}${returnPath}?payment=success&orderId=${orderId}&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${appUrl}${returnPath}?payment=cancelled&orderId=${orderId}`,
      metadata: {
        creatorId: creatorId || '',
        locale,
      },
    });

    const now = new Date();
    await adminDb.collection('payments').doc(orderId).set({
      userId,
      creatorId,
      itemType,
      itemId,
      itemTitle,
      quantity,
      grossKrw: breakdown.grossKrw,
      vatKrw: breakdown.vatKrw,
      pgFeeKrw: breakdown.pgFeeKrw,
      netSalesKrw: breakdown.netSalesKrw,
      creatorShareKrw: itemType === 'video' ? breakdown.creatorGrossKrw : 0,
      platformShareKrw: itemType === 'video' ? breakdown.platformFeeKrw : breakdown.netSalesKrw,
      currency: 'KRW',
      displayCurrency: locale === 'en' ? 'USD' : 'KRW',
      vatRate: 0.1,
      provider: checkout.provider,
      providerTxId: checkout.providerSessionId ?? null,
      method: null,
      status: 'pending',
      receiptUrl: null,
      withdrawalRestrictionAgreedAt: now,
      settlementId: null,
      shippingAddress,
      memo,
      createdAt: now,
      updatedAt: now,
    });

    return NextResponse.json({
      orderId,
      provider: checkout.provider,
      checkoutUrl: checkout.checkoutUrl,
      clientKey: checkout.clientKey,
      grossKrw,
      breakdown,
    });
  } catch (err: any) {
    console.error('[/api/payments/checkout] 오류:', err);
    return NextResponse.json({ error: err?.message || '결제 세션 생성 중 오류가 발생했습니다.' }, { status: 500 });
  }
}

