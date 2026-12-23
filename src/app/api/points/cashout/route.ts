export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';

/**
 * @deprecated RAB 포인트 환전 방식 폐지 — 원화 정산 신청(/api/settlements/request)으로 대체됨
 */
export async function POST() {
  return NextResponse.json(
    {
      error: '포인트 환전 방식은 종료되었습니다. 정산 관리(/settlements)에서 원화 정산을 신청해 주세요.',
      code: 'DEPRECATED_POINT_CASHOUT',
    },
    { status: 410 }
  );
}
