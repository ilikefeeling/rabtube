export const dynamic = 'force-dynamic';

/**
 * POST /api/points/cashout
 * RAB 환전(출금) 신청 서버 API — 금액 서버 재계산 + 즉시 에스크로(잠금)
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { RAB_EXCHANGE } from '@/types';

const MIN_CASHOUT_RAB = 500;
const CASHOUT_FEE_RATE = 0.05;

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
    const rabAmount = Number(body.rabAmount);
    const bankName = String(body.bankName || '').trim().slice(0, 40);
    const accountNo = String(body.accountNo || '').trim().slice(0, 40);
    const accountHolder = String(body.accountHolder || '').trim().slice(0, 40);

    if (!Number.isInteger(rabAmount) || rabAmount < MIN_CASHOUT_RAB) {
      return NextResponse.json(
        { error: `출금 신청은 ${MIN_CASHOUT_RAB.toLocaleString()} RAB 이상 정수만 가능합니다.` },
        { status: 400 }
      );
    }
    if (!bankName || accountNo.replace(/\D/g, '').length < 8 || !accountHolder) {
      return NextResponse.json({ error: '정확한 은행명·계좌번호·예금주를 입력해 주세요.' }, { status: 400 });
    }

    // 서버에서 수수료 및 원화 환산액 재계산 (클라이언트 조작 원천 차단)
    const fee = Math.round(rabAmount * CASHOUT_FEE_RATE);
    const netRab = rabAmount - fee;
    const krwAmount = Math.round(netRab * RAB_EXCHANGE.usdPerRab * RAB_EXCHANGE.fxKrwPerUsd);

    const cashoutId = await adminDb.runTransaction(async (tx) => {
      const balRef = adminDb.collection('rab_balances').doc(userId);
      const balSnap = await tx.get(balRef);
      const cur = balSnap.exists
        ? balSnap.data()!
        : { balance: 0, purchasedBalance: 0, earnedBalance: 0, pendingBalance: 0, totalEarned: 0, totalSpent: 0 };
      const totalBalance = Number(cur.balance ?? 0);
      const availableEarned =
        typeof cur.earnedBalance === 'number'
          ? Math.max(0, Math.min(totalBalance, cur.earnedBalance))
          : Math.max(0, Math.min(totalBalance, Number(cur.totalEarned ?? 0)));
      const curPurchased =
        typeof cur.purchasedBalance === 'number'
          ? Math.max(0, cur.purchasedBalance)
          : Math.max(0, totalBalance - availableEarned);

      // 카드깡 원천 차단: 크리에이터 정산 수익(earnedBalance)만 현금 출금 허용
      if (availableEarned < rabAmount) {
        throw new Error(
          `출금 가능 크리에이터 수익(${availableEarned.toLocaleString()} RAB)이 부족합니다. 카드로 충전한 RAB는 시청·구매 전용이며 현금 출금이 불가합니다.`
        );
      }

      const nextEarned = availableEarned - rabAmount;
      const nextBalance = curPurchased + nextEarned;

      // 신청 즉시 수익 RAB 에스크로 차감 (송금 전 중복 사용 방지)
      tx.set(balRef, {
        userId,
        balance: nextBalance,
        purchasedBalance: curPurchased,
        earnedBalance: nextEarned,
        pendingBalance: Number(cur.pendingBalance ?? 0),
        totalEarned: Number(cur.totalEarned ?? 0),
        totalSpent: Number(cur.totalSpent ?? 0) + rabAmount,
        updatedAt: new Date(),
      });

      const cashoutRef = adminDb.collection('rab_cashouts').doc();
      tx.set(cashoutRef, {
        userId,
        rabAmount,
        fee,
        netRab,
        krwAmount,
        bankName,
        accountNo,
        accountHolder,
        status: 'pending',
        escrowed: true,
        createdAt: new Date(),
      });

      const txLogRef = adminDb.collection('rab_transactions').doc();
      tx.set(txLogRef, {
        userId,
        type: 'ADMIN_DEDUCT',
        amount: -rabAmount,
        balanceAfter: nextBalance,
        status: 'confirmed',
        description: `[출금 신청 잠금] ${bankName} ${accountHolder} (예상 ₩${krwAmount.toLocaleString()})`,
        relatedCaseId: null,
        confirmedAt: null,
        createdAt: new Date(),
      });

      return cashoutRef.id;
    });

    return NextResponse.json({
      success: true,
      cashoutId,
      rabAmount,
      fee,
      netRab,
      krwAmount,
    });
  } catch (err: any) {
    console.error('[Cashout API Error]', err);
    const status = /부족/.test(String(err?.message || '')) ? 400 : 500;
    return NextResponse.json({ error: err?.message || '출금 신청 처리 실패' }, { status });
  }
}

