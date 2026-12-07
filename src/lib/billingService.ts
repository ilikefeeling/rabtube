export function calculateBilling(rabAmount: number) {
  const BASE_PRICE_PER_RAB = 0.01988;
  const validatedRab = Math.max(1, Math.min(100000, Math.round(rabAmount)));

  // 충전 할인 0% 고정 정가 정책 (카드깡·차익거래 원천 차단)
  const rawPrice = validatedRab * BASE_PRICE_PER_RAB;
  const finalPrice = Math.round(rawPrice * 100) / 100;

  return {
    rab: validatedRab,
    rate: 0,
    price: finalPrice,
  };
}

// 업로드 시 부과되는 일회성 과금(RAB): 업로더 확보 정책에 따라 전 구간 0 RAB 무료 적용
export function calculateUploadFeeRab(_priceRab: number): number {
  void _priceRab;
  return 0;
}

// $10 부터 구매 가능해야 하므로 최소값을 계산
export function getMinRabFor10USD(): number {
  for (let i = 1; i <= 10000; i++) {
    if (calculateBilling(i).price >= 10) {
      return i;
    }
  }
  return 1500; // fallback
}

export const MIN_RAB = getMinRabFor10USD();
export const MAX_RAB = 10000;

