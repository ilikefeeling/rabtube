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
import {
  MIN_VIDEO_VIEW_PRICE_RAB,
  deductFromBalanceBuckets,
  resolveBalanceBuckets,
} from '@/lib/balanceBuckets';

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
    if (!caseId) {
      return NextResponse.json({ error: 'caseId가 필요합니다.' }, { status: 400 });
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

    // 모든 임상 영상은 최소 10 RAB 이상 과금 + RAB 보유자만 열람 (본인/관리자 제외)
    const rawPrice = Number(caseData.price || 0);
    const price = Math.max(MIN_VIDEO_VIEW_PRICE_RAB, Math.round(rawPrice));
    if (isOwner || isAdmin) {
      return NextResponse.json({ unlocked: true, paid: false, price: 0 });
    }
    if (!isApproved) {
      return NextResponse.json({ error: '치과의사 면허 승인 후 임상 영상을 시청할 수 있습니다.' }, { status: 403 });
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

      const viewerBalSnap = await t.get(viewerBalRef);
      const uploaderBalSnap = uploaderUid ? await t.get(uploaderBalRef) : null;

      const vCur = viewerBalSnap.exists
        ? viewerBalSnap.data()!
        : { balance: 0, purchasedBalance: 0, earnedBalance: 0, pendingBalance: 0, totalEarned: 0, totalSpent: 0 };
      const vBuckets = resolveBalanceBuckets(vCur);
      const deducted = deductFromBalanceBuckets(vCur, price);

      if (!deducted) {
        return { unlocked: false, insufficientBalance: true, balance: vBuckets.balance, required: price };
      }

      const vNextBalance = deducted.balance;
      t.set(viewerBalRef, {
        userId: viewerUid,
        balance: vNextBalance,
        purchasedBalance: deducted.purchasedBalance,
        earnedBalance: deducted.earnedBalance,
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
        const uBuckets = resolveBalanceBuckets(uCur);
        const uNextEarned = uBuckets.earnedBalance + uploaderShare;
        const uNextBalance = uBuckets.purchasedBalance + uNextEarned;
        t.set(uploaderBalRef, {
          userId: uploaderUid,
          balance: uNextBalance,
          purchasedBalance: uBuckets.purchasedBalance,
          earnedBalance: uNextEarned, // 시청 수익 70%만 출금 가능 수익 계정에 적립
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

