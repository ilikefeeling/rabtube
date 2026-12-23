export const dynamic = 'force-dynamic';

/**
 * @deprecated 구 RAB 포인트 마켓플레이스 구매 API는 원화(KRW) 직접결제 전환에 따라 종료되었습니다.
 * 마켓플레이스 상품 구매는 POST /api/payments/checkout (itemType: 'product')를 사용합니다.
 */

import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      error: '포인트 결제가 종료되었습니다. 마켓플레이스 상품은 원화(KRW) 직접결제로 구매해 주세요.',
      code: 'DEPRECATED_MARKETPLACE_RAB_PURCHASE',
    },
    { status: 410 }
  );
}
