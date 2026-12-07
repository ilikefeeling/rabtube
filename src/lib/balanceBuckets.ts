/**
 * RAB 2계정 잔액 관리 유틸리티 (카드깡 원천 봉쇄)
 *
 * - purchasedBalance: 신용카드 충전·보너스 RAB (영상 시청·마켓 결제 전용 / 현금 출금 불가)
 * - earnedBalance:    타인이 내 유료 영상을 시청해 얻은 크리에이터 수익 RAB (현금 출금 가능)
 * - balance:          purchasedBalance + earnedBalance (총 사용 가능 잔액)
 */

export const MIN_VIDEO_VIEW_PRICE_RAB = 10;

export interface RawBalanceDoc {
  balance?: number;
  purchasedBalance?: number;
  earnedBalance?: number;
  totalEarned?: number;
}

export function resolveBalanceBuckets(raw: RawBalanceDoc): {
  balance: number;
  purchasedBalance: number;
  earnedBalance: number;
} {
  const balance = Math.max(0, Number(raw.balance ?? 0));
  if (
    typeof raw.purchasedBalance === 'number' &&
    typeof raw.earnedBalance === 'number' &&
    Number.isFinite(raw.purchasedBalance) &&
    Number.isFinite(raw.earnedBalance)
  ) {
    const purchasedBalance = Math.max(0, raw.purchasedBalance);
    const earnedBalance = Math.max(0, raw.earnedBalance);
    return {
      balance: purchasedBalance + earnedBalance,
      purchasedBalance,
      earnedBalance,
    };
  }

  // 기존 단일 balance 문서 하위 호환: 누적 수익(totalEarned) 한도 내에서만 출금 가능 수익으로 인정
  const earnedBalance = Math.min(balance, Math.max(0, Number(raw.totalEarned ?? 0)));
  const purchasedBalance = Math.max(0, balance - earnedBalance);
  return { balance, purchasedBalance, earnedBalance };
}

export function deductFromBalanceBuckets(
  cur: RawBalanceDoc,
  amount: number
): { balance: number; purchasedBalance: number; earnedBalance: number } | null {
  const { balance, purchasedBalance, earnedBalance } = resolveBalanceBuckets(cur);
  if (amount <= 0 || balance < amount) return null;

  // 시청·마켓 소비 시 충전 잔액(출금 불가)부터 우선 차감 → 부족분만 수익 잔액에서 차감
  const fromPurchased = Math.min(purchasedBalance, amount);
  const fromEarned = amount - fromPurchased;
  const nextPurchased = purchasedBalance - fromPurchased;
  const nextEarned = earnedBalance - fromEarned;

  return {
    balance: nextPurchased + nextEarned,
    purchasedBalance: nextPurchased,
    earnedBalance: nextEarned,
  };
}

