export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';

/**
 * POST /api/auth/kakao/token
 * 카카오 OAuth 콜백이 설정한 단기 HttpOnly 쿠키(kakao_custom_token)를 1회 소비하고 즉시 삭제합니다.
 */
export async function POST(req: NextRequest) {
  const token = req.cookies.get('kakao_custom_token')?.value || '';
  const response = token
    ? NextResponse.json({ token }, { headers: { 'Cache-Control': 'no-store' } })
    : NextResponse.json({ error: '인증 토큰이 만료되었거나 존재하지 않습니다.' }, { status: 401 });

  response.cookies.set('kakao_custom_token', '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth/kakao',
    maxAge: 0,
  });

  return response;
}

