/**
 * 원화(KRW) 직접결제 승인 완료 후 멱등적(idempotent) 후처리 모듈
 * - 영상 건당 결제: payments/{orderId} -> 'paid' + video_unlocks/{uid}_{caseId} 발급
 * - 마켓플레이스 결제: payments/{orderId} -> 'paid' + shop_products 재고 차감 + shop_orders 생성
 */

import { adminDb } from './firebaseAdmin';

export class OutOfStockFulfillmentError extends Error {
  readonly code = 'OUT_OF_STOCK';
  constructor(message: string) {
    super(message);
    this.name = 'OutOfStockFulfillmentError';
  }
}

export interface FulfillPaymentInput {
  orderId: string;
  providerTxId: string;
  method: string;
  receiptUrl?: string | null;
  paidAmountKrw?: number;
}

export async function fulfillKrwPayment(input: FulfillPaymentInput): Promise<{
  alreadyPaid: boolean;
  itemType: 'video' | 'product';
  itemId: string;
  shopOrderId?: string;
}> {
  const paymentRef = adminDb.collection('payments').doc(input.orderId);

  return adminDb.runTransaction(async (tx) => {
    const paySnap = await tx.get(paymentRef);
    if (!paySnap.exists) {
      throw new Error('결제 주문 정보를 찾을 수 없습니다.');
    }

    const pay = paySnap.data()!;
    const itemType: 'video' | 'product' = pay.itemType === 'product' ? 'product' : 'video';
    const itemId = String(pay.itemId || '');
    const userId = String(pay.userId || '');

    if (pay.status === 'paid') {
      return {
        alreadyPaid: true,
        itemType,
        itemId,
        shopOrderId: pay.shopOrderId ? String(pay.shopOrderId) : undefined,
      };
    }

    const expectedGross = Number(pay.grossKrw || 0);
    if (
      typeof input.paidAmountKrw === 'number' &&
      Math.round(input.paidAmountKrw) !== expectedGross
    ) {
      throw new Error(`결제 금액 불일치 (주문 ₩${expectedGross.toLocaleString()} / 승인 ₩${Math.round(input.paidAmountKrw).toLocaleString()})`);
    }

    // 전역 PG 거래 ID 고유 락: 동일 거래 ID로 타 주문 중복 이행(리플레이) 원천 차단
    const safeTxId = String(input.providerTxId || '').replace(/[^A-Za-z0-9_-]/g, '_');
    if (!safeTxId) {
      throw new Error('유효한 결제 거래 ID(providerTxId)가 필요합니다.');
    }
    const providerKey = String(pay.provider || 'stripe');
    const txLockRef = adminDb.collection('payment_provider_txs').doc(`${providerKey}_${safeTxId}`);
    const txLockSnap = await tx.get(txLockRef);
    if (txLockSnap.exists && txLockSnap.data()?.orderId !== input.orderId) {
      throw new Error('이미 다른 주문에 사용된 결제 거래 ID입니다.');
    }

    const now = new Date();
    let shopOrderId: string | undefined;

    if (itemType === 'video') {
      const unlockRef = adminDb.collection('video_unlocks').doc(`${userId}_${itemId}`);
      tx.set(
        unlockRef,
        {
          userId,
          caseId: itemId,
          uploaderUid: String(pay.creatorId || ''),
          priceKrw: expectedGross,
          paymentId: input.orderId,
          unlockedAt: now,
        },
        { merge: true }
      );
    } else {
      const productRef = adminDb.collection('shop_products').doc(itemId);
      const userRef = adminDb.collection('users').doc(userId);
      const [productSnap, userSnap] = await Promise.all([tx.get(productRef), tx.get(userRef)]);

      if (!productSnap.exists) {
        throw new OutOfStockFulfillmentError('상품 정보를 찾을 수 없습니다.');
      }
      const product = productSnap.data()!;
      if (product.isActive === false) {
        throw new OutOfStockFulfillmentError('현재 판매 중지된 상품입니다.');
      }
      const quantity = Math.max(1, Number(pay.quantity || 1));
      const curStock = Number(product.stock || 0);
      if (curStock < quantity) {
        throw new OutOfStockFulfillmentError(`재고가 부족합니다. (남은 재고: ${curStock}개)`);
      }

      tx.update(productRef, {
        stock: curStock - quantity,
        updatedAt: now,
      });

      const buyer = userSnap.exists ? userSnap.data()! : {};
      const orderRef = adminDb.collection('shop_orders').doc(`order_${input.orderId}`);
      shopOrderId = orderRef.id;

      tx.set(orderRef, {
        buyerId: userId,
        buyerName: String(buyer.name || buyer.email || ''),
        buyerClinic: String(buyer.hospital || buyer.clinic || ''),
        buyerPhone: String(buyer.phoneNumber || ''),
        productId: itemId,
        productName: String(product.name || pay.itemTitle || ''),
        productImage: String(product.imageUrl || ''),
        quantity,
        unitPriceKrw: Math.round(expectedGross / quantity),
        totalKrw: expectedGross,
        paymentId: input.orderId,
        shippingAddress: String(pay.shippingAddress || ''),
        memo: String(pay.memo || ''),
        status: 'PENDING',
        createdAt: now,
        updatedAt: now,
      });
    }

    if (!txLockSnap.exists) {
      tx.set(txLockRef, {
        orderId: input.orderId,
        provider: providerKey,
        providerTxId: input.providerTxId,
        userId,
        grossKrw: expectedGross,
        createdAt: now,
      });
    }

    tx.update(paymentRef, {
      status: 'paid',
      providerTxId: input.providerTxId,
      method: input.method || '카드 결제',
      receiptUrl: input.receiptUrl ?? null,
      shopOrderId: shopOrderId ?? null,
      paidAt: now,
      updatedAt: now,
    });

    return {
      alreadyPaid: false,
      itemType,
      itemId,
      shopOrderId,
    };
  });
}

