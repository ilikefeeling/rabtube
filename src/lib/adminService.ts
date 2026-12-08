/**
 * Admin Service
 * 관리자 전용 Firestore 쿼리 및 RAB 수동 지급/차감
 */

import {
  collection, doc, getDocs, getDoc, setDoc, query,
  where, orderBy, limit, startAfter, runTransaction,
  serverTimestamp, Timestamp, onSnapshot,
  QueryDocumentSnapshot, DocumentData, deleteDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import type { UserProfile, PointTransaction, PointBalance } from '@/types';

const COL = {
  USERS: 'users',
  CASES: 'cases',
  BALANCES: 'rab_balances',
  TRANSACTIONS: 'rab_transactions',
} as const;

/* ─────────────────────────────────────
   대시보드 집계 지표
───────────────────────────────────── */

export interface DashboardStats {
  totalMembers: number;
  totalCases: number;
  totalSupply: number;          // 전체 유통 중인 RAB
  totalEverIssued: number;      // 누적 발행
  totalEverBurned: number;      // 누적 소각 (spent)
  totalPlatformRevenue: number; // 플랫폼 누적 수익
  pendingTxCount: number;       // 대기 중 트랜잭션 수
  todayTxCount: number;         // 오늘 트랜잭션 수
  avgBalance: number;           // 평균 회원 잔액
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const [membersSnap, casesSnap, balancesSnap, pendingSnap, todaySnap] = await Promise.all([
    getDocs(collection(db, COL.USERS)),
    getDocs(collection(db, COL.CASES)),
    getDocs(collection(db, COL.BALANCES)),
    getDocs(query(
      collection(db, COL.TRANSACTIONS),
      where('status', '==', 'pending')
    )),
    getDocs(query(
      collection(db, COL.TRANSACTIONS),
      where('createdAt', '>=', Timestamp.fromDate(startOfDay())),
    )),
  ]);

  let totalSupply = 0, totalEarned = 0, totalSpent = 0;
  balancesSnap.docs.forEach(d => {
    const b = d.data();
    totalSupply  += b.balance ?? 0;
    totalEarned  += b.totalEarned ?? 0;
    totalSpent   += b.totalSpent ?? 0;
  });

  // 플랫폼 수익 = 발행 - (업로더 배분) - 소각
  // 실제로는 ADMIN_GRANT 타입 트랜잭션에서 플랫폼 수익 누적
  const platformSnap = await getDocs(query(
    collection(db, COL.TRANSACTIONS),
    where('type', '==', 'VIEW_SPEND'),
  ));
  const totalPlatformRevenue = platformSnap.docs.reduce((s, d) => {
    const data = d.data();
    const rate = typeof data.commissionRateApplied === 'number' ? data.commissionRateApplied : 0.3;
    return s + Math.round(Math.abs(data.amount) * rate);
  }, 0);

  const avgBalance = membersSnap.size > 0
    ? Math.round(totalSupply / membersSnap.size) : 0;

  return {
    totalMembers: membersSnap.size,
    totalCases: casesSnap.size,
    totalSupply,
    totalEverIssued: totalEarned,
    totalEverBurned: totalSpent,
    totalPlatformRevenue,
    pendingTxCount: pendingSnap.size,
    todayTxCount: todaySnap.size,
    avgBalance,
  };
}

/* ─────────────────────────────────────
   실시간 트랜잭션 스트림
───────────────────────────────────── */

export function subscribeRecentTransactions(
  callback: (txs: PointTransaction[]) => void,
  count = 50
) {
  const q = query(
    collection(db, COL.TRANSACTIONS),
    orderBy('createdAt', 'desc'),
    limit(count)
  );
  return onSnapshot(q, snap => {
    const txs = snap.docs.map(d => ({
      ...d.data(),
      id: d.id,
      createdAt: (d.data().createdAt as Timestamp)?.toDate() ?? new Date(),
      confirmedAt: d.data().confirmedAt
        ? (d.data().confirmedAt as Timestamp).toDate()
        : undefined,
    })) as PointTransaction[];
    callback(txs);
  });
}

/* ─────────────────────────────────────
   전체 회원 + 잔액 목록
───────────────────────────────────── */

export interface MemberWithBalance extends UserProfile {
  balance: number;
  pendingBalance: number;
  totalEarned: number;
  totalSpent: number;
}

export async function getMembersWithBalance(): Promise<MemberWithBalance[]> {
  const [usersSnap, balancesSnap] = await Promise.all([
    getDocs(query(collection(db, COL.USERS), orderBy('createdAt', 'desc'))),
    getDocs(collection(db, COL.BALANCES)),
  ]);

  const balanceMap = new Map<string, any>();
  balancesSnap.docs.forEach(d => balanceMap.set(d.id, d.data()));

  return usersSnap.docs.map(d => {
    const user = d.data();
    const bal = balanceMap.get(d.id) ?? { balance: 0, pendingBalance: 0, totalEarned: 0, totalSpent: 0 };
    return {
      ...user,
      uid: d.id,
      createdAt: (user.createdAt as Timestamp)?.toDate() ?? new Date(),
      balance: bal.balance ?? 0,
      pendingBalance: bal.pendingBalance ?? 0,
      totalEarned: bal.totalEarned ?? 0,
      totalSpent: bal.totalSpent ?? 0,
    } as MemberWithBalance;
  });
}

/* ─────────────────────────────────────
   회원별 트랜잭션 조회
───────────────────────────────────── */

export async function getMemberTransactions(
  userId: string,
  count = 20
): Promise<PointTransaction[]> {
  const q = query(
    collection(db, COL.TRANSACTIONS),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc'),
    limit(count)
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({
    ...d.data(),
    id: d.id,
    createdAt: (d.data().createdAt as Timestamp)?.toDate() ?? new Date(),
  })) as PointTransaction[];
}

/* ─────────────────────────────────────
   수동 지급 / 차감
───────────────────────────────────── */

export interface AdminAdjustmentInput {
  targetUserId: string;
  amount: number;        // 양수: 지급, 음수: 차감
  reason: string;
  adminUserId: string;
}

export async function adminAdjustPoints(input: AdminAdjustmentInput): Promise<void> {
  const { targetUserId, amount, reason, adminUserId } = input;
  if (amount === 0) throw new Error('금액은 0이 될 수 없습니다');
  if (!reason.trim()) throw new Error('사유를 입력해 주세요');

  // 관리자 권한 확인
  const adminSnap = await getDoc(doc(db, COL.USERS, adminUserId));
  if (!adminSnap.exists() || adminSnap.data().role !== 'admin') {
    throw new Error('관리자 권한이 없습니다');
  }

  await runTransaction(db, async tx => {
    const balRef = doc(db, COL.BALANCES, targetUserId);
    const balSnap = await tx.get(balRef);

    let current = { balance: 0, purchasedBalance: 0, earnedBalance: 0, pendingBalance: 0, totalEarned: 0, totalSpent: 0 };
    if (balSnap.exists()) {
      const d = balSnap.data();
      const bal = Number(d.balance ?? 0);
      const earned =
        typeof d.earnedBalance === 'number'
          ? Math.max(0, Math.min(bal, d.earnedBalance))
          : Math.max(0, Math.min(bal, Number(d.totalEarned ?? 0)));
      const purchased =
        typeof d.purchasedBalance === 'number'
          ? Math.max(0, Math.min(bal - earned, d.purchasedBalance))
          : Math.max(0, bal - earned);
      current = {
        balance: bal,
        purchasedBalance: purchased,
        earnedBalance: earned,
        pendingBalance: Number(d.pendingBalance ?? 0),
        totalEarned: Number(d.totalEarned ?? 0),
        totalSpent: Number(d.totalSpent ?? 0),
      };
    }

    if (amount < 0 && current.balance + amount < 0) {
      throw new Error(`차감 불가: 현재 잔액(${current.balance} RAB) 부족`);
    }

    // 관리자 지급(양수)은 카드깡 방지를 위해 출금 불가 purchasedBalance에 적립,
    // 관리자 차감(음수)은 purchasedBalance 먼저 차감 후 부족분만 earnedBalance 차감
    let nextPurchased = current.purchasedBalance;
    let nextEarned = current.earnedBalance;
    if (amount >= 0) {
      nextPurchased += amount;
    } else {
      const deduct = Math.abs(amount);
      const fromPurchased = Math.min(nextPurchased, deduct);
      nextPurchased -= fromPurchased;
      nextEarned = Math.max(0, nextEarned - (deduct - fromPurchased));
    }
    const newBalance = nextPurchased + nextEarned;

    tx.set(balRef, {
      userId: targetUserId,
      balance: newBalance,
      purchasedBalance: nextPurchased,
      earnedBalance: nextEarned,
      pendingBalance: current.pendingBalance,
      totalEarned: current.totalEarned,
      totalSpent:  amount < 0 ? current.totalSpent + Math.abs(amount) : current.totalSpent,
      updatedAt: serverTimestamp(),
    });

    const txRef = doc(collection(db, COL.TRANSACTIONS));
    tx.set(txRef, {
      userId: targetUserId,
      type: amount > 0 ? 'ADMIN_GRANT' : 'ADMIN_DEDUCT',
      amount,
      balanceAfter: newBalance,
      status: 'confirmed',
      description: `[관리자] ${reason}`,
      relatedUserId: adminUserId,
      confirmedAt: null,
      createdAt: serverTimestamp(),
    });
  });
}

/* ─────────────────────────────────────
   회원 상태 변경 (승인/거절)
───────────────────────────────────── */

export async function updateMemberStatus(
  targetUserId: string,
  status: 'pending' | 'approved' | 'rejected' | 'deleted',
  adminUserId: string
): Promise<void> {
  const adminSnap = await getDoc(doc(db, COL.USERS, adminUserId));
  if (!adminSnap.exists() || adminSnap.data().role !== 'admin') {
    throw new Error('관리자 권한이 없습니다');
  }
  await setDoc(doc(db, COL.USERS, targetUserId), { status }, { merge: true });

  // 정회원 승인 완료 시 면허증 사본 자동 파기 (개인정보 최소 보관 원칙)
  if (status === 'approved') {
    const { auth } = await import('./firebase');
    const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
    if (idToken) {
      await fetch('/api/admin/purge-license', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ userId: targetUserId }),
      }).catch(() => {});
    }
  }
}

export async function deleteMember(
  targetUserId: string,
  phoneNumber: string | undefined,
  adminUserId: string
): Promise<void> {
  const adminSnap = await getDoc(doc(db, COL.USERS, adminUserId));
  if (!adminSnap.exists() || adminSnap.data().role !== 'admin') {
    throw new Error('관리자 권한이 없습니다');
  }
  
  // 1. users 문서 삭제
  await deleteDoc(doc(db, COL.USERS, targetUserId));
  
  // 2. phone_numbers 중복 방지용 문서 삭제
  if (phoneNumber) {
    const cleanPhone = phoneNumber.replace(/[^0-9]/g, '');
    if (cleanPhone) {
      await deleteDoc(doc(db, 'phone_numbers', cleanPhone));
    }
  }
}

/* ─────────────────────────────────────
   RAB 공급량 타임라인 (일별 집계)
───────────────────────────────────── */

export interface SupplyDataPoint {
  date: string;
  issued: number;
  burned: number;
  net: number;
}

export async function getSupplyTimeline(days = 30): Promise<SupplyDataPoint[]> {
  const since = new Date();
  since.setDate(since.getDate() - days);

  const q = query(
    collection(db, COL.TRANSACTIONS),
    where('createdAt', '>=', Timestamp.fromDate(since)),
    where('status', '==', 'confirmed'),
    orderBy('createdAt', 'asc')
  );
  const snap = await getDocs(q);

  const byDay = new Map<string, { issued: number; burned: number }>();
  snap.docs.forEach(d => {
    const data = d.data();
    const date = (data.createdAt as Timestamp).toDate().toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });
    const entry = byDay.get(date) ?? { issued: 0, burned: 0 };
    if (data.amount > 0) entry.issued += data.amount;
    else entry.burned += Math.abs(data.amount);
    byDay.set(date, entry);
  });

  return Array.from(byDay.entries()).map(([date, v]) => ({
    date,
    issued: v.issued,
    burned: v.burned,
    net: v.issued - v.burned,
  }));
}

/* ─────────────────────────────────────
   pending 트랜잭션 전체 확정 (관리자용)
───────────────────────────────────── */

export async function confirmAllPendingTransactions(): Promise<number> {
  const now = new Date();
  const q = query(
    collection(db, COL.TRANSACTIONS),
    where('status', '==', 'pending'),
    where('confirmedAt', '<=', Timestamp.fromDate(now)),
    limit(100)
  );
  const snap = await getDocs(q);
  let count = 0;

  for (const docSnap of snap.docs) {
    const tx = docSnap.data();
    try {
      await runTransaction(db, async t => {
        const txDocRef = doc(db, COL.TRANSACTIONS, docSnap.id);
        const freshTxSnap = await t.get(txDocRef);
        if (!freshTxSnap.exists() || freshTxSnap.data()?.status !== 'pending') return;

        const balRef = doc(db, COL.BALANCES, tx.userId);
        const balSnap = await t.get(balRef);
        if (!balSnap.exists()) return;
        const bal = balSnap.data();
        const curBal = Number(bal.balance ?? 0);
        const curEarned =
          typeof bal.earnedBalance === 'number'
            ? Math.max(0, Math.min(curBal, bal.earnedBalance))
            : Math.max(0, Math.min(curBal, Number(bal.totalEarned ?? 0)));
        const curPurchased =
          typeof bal.purchasedBalance === 'number'
            ? Math.max(0, Math.min(curBal - curEarned, bal.purchasedBalance))
            : Math.max(0, curBal - curEarned);
        const nextPurchased = curPurchased + Number(tx.amount ?? 0);
        const nextBal = nextPurchased + curEarned;

        t.update(balRef, {
          balance: nextBal,
          purchasedBalance: nextPurchased,
          earnedBalance: curEarned,
          pendingBalance: Math.max(0, Number(bal.pendingBalance ?? 0) - Number(tx.amount ?? 0)),
          updatedAt: serverTimestamp(),
        });
        t.update(txDocRef, { status: 'confirmed' });
      });
      count++;
    } catch (e) { console.error(e); }
  }
  return count;
}

/* ─────────────────────────────────────
   환전(출금) 승인 · 거절 (트랜잭션)
───────────────────────────────────── */

export async function approveCashoutRequest(
  cashoutId: string,
  adminUserId: string
): Promise<void> {
  const adminSnap = await getDoc(doc(db, COL.USERS, adminUserId));
  if (!adminSnap.exists() || adminSnap.data().role !== 'admin') {
    throw new Error('관리자 권한이 없습니다.');
  }

  await runTransaction(db, async (tx) => {
    const reqRef = doc(db, 'rab_cashouts', cashoutId);
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists()) throw new Error('출금 신청 내역을 찾을 수 없습니다.');

    const reqData = reqSnap.data();
    if (reqData.status !== 'pending' && reqData.status !== 'processing') {
      throw new Error('이미 처리 완료되었거나 거절된 신청입니다.');
    }

    const userId = String(reqData.userId || '');
    const rabAmount = Number(reqData.rabAmount || 0);
    if (!userId || rabAmount <= 0) {
      throw new Error('출금 신청 데이터가 올바르지 않습니다.');
    }
    const fee = Math.round(rabAmount * 0.05);
    const netRab = rabAmount - fee;
    const verifiedKrwAmount = Math.round(netRab * 0.01988 * 1400);
    const isEscrowed = Boolean(reqData.escrowed);

    if (!isEscrowed) {
      // 레거시(신청 시 미잠금) 건은 승인 시점에 출금 가능 earnedBalance에서 차감
      const balRef = doc(db, COL.BALANCES, userId);
      const balSnap = await tx.get(balRef);
      const d = balSnap.exists() ? balSnap.data() : {};
      const curBal = Number(d.balance ?? 0);
      const curEarned =
        typeof d.earnedBalance === 'number'
          ? Math.max(0, Math.min(curBal, d.earnedBalance))
          : Math.max(0, Math.min(curBal, Number(d.totalEarned ?? 0)));
      const curPurchased =
        typeof d.purchasedBalance === 'number'
          ? Math.max(0, Math.min(curBal - curEarned, d.purchasedBalance))
          : Math.max(0, curBal - curEarned);

      if (curEarned < rabAmount) {
        throw new Error(
          `출금 가능 수익 잔액(${curEarned.toLocaleString()} RAB)이 신청 금액(${rabAmount.toLocaleString()} RAB)보다 부족합니다.`
        );
      }

      const nextEarned = curEarned - rabAmount;
      const newBalance = curPurchased + nextEarned;

      tx.set(balRef, {
        userId,
        balance: newBalance,
        purchasedBalance: curPurchased,
        earnedBalance: nextEarned,
        pendingBalance: Number(d.pendingBalance ?? 0),
        totalEarned: Number(d.totalEarned ?? 0),
        totalSpent: Number(d.totalSpent ?? 0) + rabAmount,
        updatedAt: serverTimestamp(),
      });

      const txRef = doc(collection(db, COL.TRANSACTIONS));
      tx.set(txRef, {
        userId,
        type: 'ADMIN_DEDUCT',
        amount: -rabAmount,
        balanceAfter: newBalance,
        status: 'confirmed',
        description: `[출금 정산 완료] ${reqData.bankName || ''} ${reqData.accountHolder || ''} (₩${verifiedKrwAmount.toLocaleString()})`,
        relatedUserId: adminUserId,
        confirmedAt: null,
        createdAt: serverTimestamp(),
      });
    }

    tx.update(reqRef, {
      status: 'completed',
      krwAmount: verifiedKrwAmount,
      processedAt: serverTimestamp(),
      processedBy: adminUserId,
    });
  });
}

export async function rejectCashoutRequest(
  cashoutId: string,
  rejectedReason: string,
  adminUserId: string
): Promise<void> {
  if (!rejectedReason.trim()) {
    throw new Error('거절 사유를 입력해 주세요.');
  }

  const adminSnap = await getDoc(doc(db, COL.USERS, adminUserId));
  if (!adminSnap.exists() || adminSnap.data().role !== 'admin') {
    throw new Error('관리자 권한이 없습니다.');
  }

  await runTransaction(db, async (tx) => {
    const reqRef = doc(db, 'rab_cashouts', cashoutId);
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists()) throw new Error('출금 신청 내역을 찾을 수 없습니다.');

    const reqData = reqSnap.data();
    if (reqData.status !== 'pending' && reqData.status !== 'processing') {
      throw new Error('이미 처리된 신청입니다.');
    }

    // 신청 시 에스크로 차감된 건은 거절 시 전액 환불
    if (reqData.escrowed && reqData.userId && Number(reqData.rabAmount || 0) > 0) {
      const userId = String(reqData.userId);
      const rabAmount = Number(reqData.rabAmount);
      const balRef = doc(db, COL.BALANCES, userId);
      const balSnap = await tx.get(balRef);
      const cur = balSnap.exists()
        ? balSnap.data()
        : { balance: 0, purchasedBalance: 0, earnedBalance: 0, pendingBalance: 0, totalEarned: 0, totalSpent: 0 };
      const curBal = Number(cur.balance ?? 0);
      const curEarned =
        typeof cur.earnedBalance === 'number'
          ? Math.max(0, Math.min(curBal, cur.earnedBalance))
          : Math.max(0, Math.min(curBal, Number(cur.totalEarned ?? 0)));
      const curPurchased =
        typeof cur.purchasedBalance === 'number'
          ? Math.max(0, cur.purchasedBalance)
          : Math.max(0, curBal - curEarned);
      const refundedEarned = curEarned + rabAmount;
      const refundedBalance = curPurchased + refundedEarned;
      tx.set(balRef, {
        userId,
        balance: refundedBalance,
        purchasedBalance: curPurchased,
        earnedBalance: refundedEarned,
        pendingBalance: Number(cur.pendingBalance ?? 0),
        totalEarned: Number(cur.totalEarned ?? 0),
        totalSpent: Math.max(0, Number(cur.totalSpent ?? 0) - rabAmount),
        updatedAt: serverTimestamp(),
      });
      const txRef = doc(collection(db, COL.TRANSACTIONS));
      tx.set(txRef, {
        userId,
        type: 'ADMIN_GRANT',
        amount: rabAmount,
        balanceAfter: refundedBalance,
        status: 'confirmed',
        description: `[출금 거절 환불] ${rejectedReason.trim()}`,
        relatedUserId: adminUserId,
        confirmedAt: null,
        createdAt: serverTimestamp(),
      });
    }

    tx.update(reqRef, {
      status: 'rejected',
      rejectedReason: rejectedReason.trim(),
      processedAt: serverTimestamp(),
      processedBy: adminUserId,
    });
  });
}

/* ─────────────────────────────────────
   회원별 업로드 건수 · 유료 건수 · 누적 영상 시간 집계 (AI 안경 자격 판정)
───────────────────────────────────── */

export interface CreatorUploadStat {
  caseCount: number;
  paidCaseCount: number;
  totalDurationSec: number;
}

export async function getCreatorUploadStats(): Promise<Record<string, CreatorUploadStat>> {
  const snap = await getDocs(collection(db, COL.CASES));
  const stats: Record<string, CreatorUploadStat> = {};
  snap.docs.forEach((d) => {
    const data = d.data();
    const uid = String(data.userId || '');
    if (!uid) return;
    if (!stats[uid]) {
      stats[uid] = { caseCount: 0, paidCaseCount: 0, totalDurationSec: 0 };
    }
    stats[uid].caseCount += 1;
    if (Number(data.price || 0) > 0) {
      stats[uid].paidCaseCount += 1;
    }
    stats[uid].totalDurationSec += Number(data.duration || 0);
  });
  return stats;
}

/* ── 헬퍼 ── */
function startOfDay() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
