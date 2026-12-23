export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';

/**
 * @deprecated 선불 충전(RAB) 방식 폐지 — 원화(KRW) 건당 직접결제(/api/payments/checkout)로 대체됨
 */
export async function POST() {
  return NextResponse.json(
    {
      error: '선불 충전 방식은 종료되었습니다. 각 영상 또는 상품 페이지에서 원화(KRW)로 바로 결제해 주세요.',
      code: 'DEPRECATED_PREPAID_RECHARGE',
    },
    { status: 410 }
  );
}
