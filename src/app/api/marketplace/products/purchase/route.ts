export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { deductFromBalanceBuckets, resolveBalanceBuckets } from '@/lib/balanceBuckets';

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.slice(7).trim();
    const decodedToken = await adminAuth.verifyIdToken(token);
    const userId = decodedToken.uid;

    const body = await request.json();
    const productId = String(body.productId || '').trim();
    const quantity = Number(body.quantity);
    const shippingAddress = String(body.shippingAddress || '').trim();
    const memo = typeof body.memo === 'string' ? body.memo.trim().slice(0, 500) : '';

    if (!productId || !shippingAddress) {
      return NextResponse.json({ success: false, error: '필수 주문 정보가 누락되었습니다.' }, { status: 400 });
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      return NextResponse.json(
        { success: false, error: '구매 수량은 1~100 사이의 정수여야 합니다.' },
        { status: 400 }
      );
    }

    const orderId = await adminDb.runTransaction(async (tx) => {
      const productRef = adminDb.collection('shop_products').doc(productId);
      const balanceRef = adminDb.collection('rab_balances').doc(userId);
      const userRef = adminDb.collection('users').doc(userId);

      const [productSnap, balanceSnap, userSnap] = await Promise.all([
        tx.get(productRef),
        tx.get(balanceRef),
        tx.get(userRef),
      ]);

      if (!productSnap.exists) {
        throw new Error('상품을 찾을 수 없습니다.');
      }
      const product = productSnap.data()!;
      if (product.isActive === false) {
        throw new Error('현재 판매 중지된 상품입니다.');
      }
      const priceRab = Number(product.priceRab || 0);
      const stock = Number(product.stock || 0);
      if (priceRab <= 0) {
        throw new Error('유효하지 않은 상품 가격입니다.');
      }
      if (stock < quantity) {
        throw new Error(`재고가 부족합니다. (남은 재고: ${stock}개)`);
      }

      const totalRab = priceRab * quantity;
      const curBal = balanceSnap.exists
        ? balanceSnap.data()!
        : { balance: 0, purchasedBalance: 0, earnedBalance: 0, pendingBalance: 0, totalEarned: 0, totalSpent: 0 };
      const buckets = resolveBalanceBuckets(curBal);
      const deducted = deductFromBalanceBuckets(curBal, totalRab);
      if (!deducted) {
        throw new Error(
          `RAB 잔액이 부족합니다. (필요: ${totalRab.toLocaleString()} RAB / 보유: ${buckets.balance.toLocaleString()} RAB)`
        );
      }

      const nextBalance = deducted.balance;
      const buyerData = userSnap.exists ? userSnap.data()! : {};

      tx.update(productRef, {
        stock: stock - quantity,
        updatedAt: new Date(),
      });

      tx.set(balanceRef, {
        userId,
        balance: nextBalance,
        purchasedBalance: deducted.purchasedBalance,
        earnedBalance: deducted.earnedBalance,
        pendingBalance: Number(curBal.pendingBalance ?? 0),
        totalEarned: Number(curBal.totalEarned ?? 0),
        totalSpent: Number(curBal.totalSpent ?? 0) + totalRab,
        updatedAt: new Date(),
      });

      const orderRef = adminDb.collection('shop_orders').doc();
      tx.set(orderRef, {
        buyerId: userId,
        buyerName: String(buyerData.name || decodedToken.email || ''),
        buyerClinic: String(buyerData.clinic || ''),
        buyerPhone: String(buyerData.phoneNumber || ''),
        productId,
        productName: String(product.name || ''),
        productImage: String(product.imageUrl || ''),
        quantity,
        unitPriceRab: priceRab,
        totalRab,
        shippingAddress,
        memo,
        status: 'PENDING',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const txLogRef = adminDb.collection('rab_transactions').doc();
      tx.set(txLogRef, {
        userId,
        type: 'SHOP_PURCHASE',
        amount: -totalRab,
        balanceAfter: nextBalance,
        status: 'confirmed',
        description: `[마켓 구매] ${product.name || productId} × ${quantity}`,
        relatedCaseId: null,
        confirmedAt: null,
        createdAt: new Date(),
      });

      return orderRef.id;
    });

    return NextResponse.json({ success: true, orderId });
  } catch (error: any) {
    console.error('purchaseProduct error:', error);
    const status = /부족|찾을 수 없|판매 중지/.test(String(error?.message || '')) ? 400 : 500;
    return NextResponse.json({ success: false, error: error.message || '주문 처리 실패' }, { status });
  }
}
