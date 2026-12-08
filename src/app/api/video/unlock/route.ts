export const dynamic = 'force-dynamic';

/**
 * POST /api/video/unlock
 * 유료 임상 영상 시청 결제 및 업로더 70% 수익 분배 (Admin SDK 원자적 트랜잭션)
 *
 * - 최초 1회 결제 시 video_unlocks/{uid}_{caseId} 열람권을 발급해 재시청 시 중복 과금 방지
 * - 시청자 차감(100%) + 업로더 적립(70%) + 플랫폼 수수료(30%)를 단일 트랜잭션으로 처리
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { MIN_CASE_PRICE_RAB, RAB_POLICY } from '@/types';

function splitBalance(cur: Record<string, any>) {
  const balance = Number(cur.balance ?? 0);
  const earned =
    typeof cur.earnedBalance === 'number'
      ? Math.max(0, Math.min(balance, cur.earnedBalance))
      : Math.max(0, Math.min(balance, Number(cur.totalEarned ?? 0)));
  const purchased =
    typeof cur.purchasedBalance === 'number'
      ? Math.max(0, Math.min(balance - earned, cur.purchasedBalance))
      : Math.max(0, balance - earned);
  return { balance, purchased, earned };
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const viewerUid = decoded.uid;

    const body = await req.json();
    const caseId = String(body.caseId || '').trim();
    const hasExpectedPrice = body.expectedPrice !== undefined && body.expectedPrice !== null;
    const expectedPrice = hasExpectedPrice ? Math.round(Number(body.expectedPrice)) : null;
    if (!caseId) {
      return NextResponse.json({ error: 'caseId가 필요합니다.' }, { status: 400 });
    }
    if (hasExpectedPrice && (!Number.isFinite(expectedPrice) || expectedPrice! < MIN_CASE_PRICE_RAB || expectedPrice! > RAB_POLICY.MAX_CASE_PRICE)) {
      return NextResponse.json({ error: '유효하지 않은 예상 시청 가격입니다.' }, { status: 400 });
    }

    const [caseSnap, viewerUserSnap, settingsSnap] = await Promise.all([
      adminDb.collection('cases').doc(caseId).get(),
      adminDb.collection('users').doc(viewerUid).get(),
      adminDb.collection('settings').doc('admin').get(),
    ]);

    if (!caseSnap.exists) {
      return NextResponse.json({ error: '영상을 찾을 수 없습니다.' }, { status: 404 });
    }

    const caseData = caseSnap.data()!;
    const viewerData = viewerUserSnap.exists ? viewerUserSnap.data()! : null;
    const isAdmin = viewerData?.role === 'admin';
    const isApproved = viewerData?.status === 'approved';
    const isOwner = caseData.userId === viewerUid;

    if (caseData.visibility === '비공개' && !isOwner && !isAdmin) {
      return NextResponse.json({ error: '비공개 영상 접근 권한이 없습니다.' }, { status: 403 });
    }
    if (caseData.visibility === '회원전용' && !isApproved && !isOwner && !isAdmin) {
      return NextResponse.json({ error: '치과의사 면허 승인 회원만 열람할 수 있습니다.' }, { status: 403 });
    }

    // 모든 임상 영상은 최소 10 RAB ~ 최대 10,000 RAB 과금 (무임승차·바꿔치기 방어, 본인·관리자만 예외)
    const rawPrice = Number(caseData.price || 0);
    const price = Math.min(
      RAB_POLICY.MAX_CASE_PRICE,
      Math.max(MIN_CASE_PRICE_RAB, Number.isFinite(rawPrice) ? Math.round(rawPrice) : MIN_CASE_PRICE_RAB)
    );
    if (isOwner || isAdmin) {
      return NextResponse.json({ unlocked: true, paid: false, price: 0 });
    }
    if (!isApproved) {
      return NextResponse.json({ error: '치과의사 면허 승인 후 영상을 시청할 수 있습니다.' }, { status: 403 });
    }
    if (expectedPrice !== null && expectedPrice !== price) {
      return NextResponse.json(
        { error: `영상 시청 가격이 변경되었습니다. 새로고침 후 확인해 주세요. (현재 ${price.toLocaleString()} RAB)`, currentPrice: price },
        { status: 409 }
      );
    }

    const rawFeeRate = settingsSnap.exists ? Number(settingsSnap.data()?.viewFeeRate ?? 0.3) : 0.3;
    const feeRate = Number.isFinite(rawFeeRate) && rawFeeRate >= 0 && rawFeeRate < 1 ? rawFeeRate : 0.3;
    const uploaderShare = Math.floor(price * (1 - feeRate));
    const platformFee = price - uploaderShare;
    const uploaderUid = String(caseData.userId || '');

    const unlockRef = adminDb.collection('video_unlocks').doc(`${viewerUid}_${caseId}`);
    const viewerBalRef = adminDb.collection('rab_balances').doc(viewerUid);
    const uploaderBalRef = adminDb.collection('rab_balances').doc(uploaderUid);

    const result = await adminDb.runTransaction(async (t) => {
      const existingUnlock = await t.get(unlockRef);
      if (existingUnlock.exists) {
        return { unlocked: true, alreadyUnlocked: true, paid: false };
      }

      // 트랜잭션 내에서 최신 가격 재검증 (결제 직전 가격 바꿔치기 방지)
      const freshCaseSnap = await t.get(adminDb.collection('cases').doc(caseId));
      if (!freshCaseSnap.exists) {
        return { unlocked: false, notFound: true };
      }
      const freshRawPrice = Number(freshCaseSnap.data()?.price || 0);
      const freshPrice = Math.min(
        RAB_POLICY.MAX_CASE_PRICE,
        Math.max(MIN_CASE_PRICE_RAB, Number.isFinite(freshRawPrice) ? Math.round(freshRawPrice) : MIN_CASE_PRICE_RAB)
      );
      if (freshPrice !== price) {
        return { unlocked: false, priceChanged: true, currentPrice: freshPrice };
      }

      const viewerBalSnap = await t.get(viewerBalRef);
      const uploaderBalSnap = uploaderUid ? await t.get(uploaderBalRef) : null;

      const vCur = viewerBalSnap.exists
        ? viewerBalSnap.data()!
        : { balance: 0, purchasedBalance: 0, earnedBalance: 0, pendingBalance: 0, totalEarned: 0, totalSpent: 0 };
      const vSplit = splitBalance(vCur);

      if (vSplit.balance < price) {
        return { unlocked: false, insufficientBalance: true, balance: vSplit.balance, required: price };
      }

      // 충전 RAB(purchasedBalance) 먼저 차감 → 부족분만 수익 RAB(earnedBalance) 차감
      const deductFromPurchased = Math.min(vSplit.purchased, price);
      const deductFromEarned = price - deductFromPurchased;
      const vNextPurchased = vSplit.purchased - deductFromPurchased;
      const vNextEarned = Math.max(0, vSplit.earned - deductFromEarned);
      const vNextBalance = vNextPurchased + vNextEarned;

      t.set(viewerBalRef, {
        userId: viewerUid,
        balance: vNextBalance,
        purchasedBalance: vNextPurchased,
        earnedBalance: vNextEarned,
        pendingBalance: Number(vCur.pendingBalance ?? 0),
        totalEarned: Number(vCur.totalEarned ?? 0),
        totalSpent: Number(vCur.totalSpent ?? 0) + price,
        updatedAt: new Date(),
      });

      const spendTxRef = adminDb.collection('rab_transactions').doc(`view_spend_${viewerUid}_${caseId}`);
      t.set(spendTxRef, {
        userId: viewerUid,
        type: 'VIEW_SPEND',
        amount: -price,
        platformFee,
        balanceAfter: vNextBalance,
        status: 'confirmed',
        description: `임상 영상 시청 (${price} RAB): ${String(caseData.title || caseId)}`,
        relatedCaseId: caseId,
        relatedUserId: uploaderUid || null,
        confirmedAt: null,
        createdAt: new Date(),
      });

      if (uploaderUid && uploaderShare > 0 && uploaderBalSnap) {
        const uCur = uploaderBalSnap.exists
          ? uploaderBalSnap.data()!
          : { balance: 0, purchasedBalance: 0, earnedBalance: 0, pendingBalance: 0, totalEarned: 0, totalSpent: 0 };
        const uSplit = splitBalance(uCur);
        const uNextEarned = uSplit.earned + uploaderShare;
        const uNextBalance = uSplit.purchased + uNextEarned;

        // 업로더 70% 정산분은 출금 가능한 earnedBalance에 적립
        t.set(uploaderBalRef, {
          userId: uploaderUid,
          balance: uNextBalance,
          purchasedBalance: uSplit.purchased,
          earnedBalance: uNextEarned,
          pendingBalance: Number(uCur.pendingBalance ?? 0),
          totalEarned: Number(uCur.totalEarned ?? 0) + uploaderShare,
          totalSpent: Number(uCur.totalSpent ?? 0),
          updatedAt: new Date(),
        });

        const shareTxRef = adminDb.collection('rab_transactions').doc(`view_share_${viewerUid}_${caseId}`);
        t.set(shareTxRef, {
          userId: uploaderUid,
          type: 'VIEW_SHARE',
          amount: uploaderShare,
          platformFee,
          balanceAfter: uNextBalance,
          status: 'confirmed',
          description: `영상 시청 수익 (70%): ${String(caseData.title || caseId)}`,
          relatedCaseId: caseId,
          relatedUserId: viewerUid,
          confirmedAt: null,
          createdAt: new Date(),
        });
      }

      t.set(unlockRef, {
        userId: viewerUid,
        caseId,
        uploaderId: uploaderUid,
        price,
        uploaderShare,
        platformFee,
        createdAt: new Date(),
      });

      return { unlocked: true, alreadyUnlocked: false, paid: true, balanceAfter: vNextBalance };
    });

    if (!result.unlocked && (result as any).notFound) {
      return NextResponse.json({ error: '영상을 찾을 수 없습니다.' }, { status: 404 });
    }
    if (!result.unlocked && (result as any).priceChanged) {
      return NextResponse.json(
        {
          error: `영상 시청 가격이 변경되었습니다. 새로고침 후 확인해 주세요. (현재 ${Number((result as any).currentPrice || price).toLocaleString()} RAB)`,
          currentPrice: (result as any).currentPrice,
        },
        { status: 409 }
      );
    }
    if (!result.unlocked && (result as any).insufficientBalance) {
      return NextResponse.json(
        {
          error: `RAB 잔액이 부족합니다. (필요: ${price.toLocaleString()} RAB / 보유: ${Number((result as any).balance || 0).toLocaleString()} RAB)`,
          code: 'INSUFFICIENT_RAB',
          required: price,
          balance: (result as any).balance,
        },
        { status: 402 }
      );
    }

    return NextResponse.json(result);
  } catch (err: any) {
    console.error('[Video Unlock Error]', err);
    return NextResponse.json(
      { error: err?.message || '영상 결제 처리 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

