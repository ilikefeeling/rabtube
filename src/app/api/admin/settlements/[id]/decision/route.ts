export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/settlements/[id]/decision
 * 관리자 전용 크리에이터 원화 정산 지급 완료 / 반려 트랜잭션 처리
 * - 반려(rejected) 시 연결된 payments 문서의 settlementId를 null로 원자적 해제해 크리에이터가 재신청 가능하도록 보장
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const adminSnap = await adminDb.collection('users').doc(decoded.uid).get();
    if (!adminSnap.exists || adminSnap.data()?.role !== 'admin') {
      return NextResponse.json({ error: '관리자 권한이 필요합니다.' }, { status: 403 });
    }

    const settlementId = String(params.id || '').trim();
    if (!settlementId || settlementId.includes('/') || settlementId.includes('..')) {
      return NextResponse.json({ error: '유효하지 않은 정산 ID입니다.' }, { status: 400 });
    }

    const body = await req.json();
    const action = body.action === 'paid' ? 'paid' : body.action === 'rejected' ? 'rejected' : null;
    const adminNote = String(body.adminNote || '').trim().slice(0, 500);

    if (!action) {
      return NextResponse.json({ error: 'action은 paid 또는 rejected여야 합니다.' }, { status: 400 });
    }
    if (action === 'rejected' && !adminNote) {
      return NextResponse.json({ error: '반려 사유를 입력해 주세요.' }, { status: 400 });
    }

    const settlementRef = adminDb.collection('settlements').doc(settlementId);
    const now = new Date();

    const result = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(settlementRef);
      if (!snap.exists) {
        throw new Error('정산 신청 내역을 찾을 수 없습니다.');
      }
      const data = snap.data()!;
      const curStatus = String(data.status || '');
      if (curStatus !== 'pending' && curStatus !== 'approved') {
        throw new Error(`이미 처리 완료된 정산 건입니다. (현재 상태: ${curStatus})`);
      }

      if (action === 'paid') {
        tx.update(settlementRef, {
          status: 'paid',
          paidAt: now,
          processedBy: decoded.uid,
          updatedAt: now,
        });
        return { status: 'paid', releasedPayments: 0 };
      }

      // 반려 시 연결된 payments.settlementId를 null로 해제 (트랜잭션 내 일괄 처리)
      const paymentIds: string[] = Array.isArray(data.paymentIds)
        ? data.paymentIds.map((p: any) => String(p)).filter(Boolean)
        : [];

      const payRefs = paymentIds.map((pid) => adminDb.collection('payments').doc(pid));
      const paySnaps = payRefs.length > 0 ? await Promise.all(payRefs.map((r) => tx.get(r))) : [];

      tx.update(settlementRef, {
        status: 'rejected',
        adminNote,
        processedBy: decoded.uid,
        updatedAt: now,
      });

      let releasedPayments = 0;
      for (const pSnap of paySnaps) {
        if (pSnap.exists && pSnap.data()?.settlementId === settlementId) {
          tx.update(pSnap.ref, {
            settlementId: null,
            updatedAt: now,
          });
          releasedPayments += 1;
        }
      }

      return { status: 'rejected', releasedPayments };
    });

    return NextResponse.json({ success: true, settlementId, ...result });
  } catch (err: any) {
    console.error('[/api/admin/settlements/[id]/decision] 오류:', err);
    const status = /찾을 수 없습니다|이미 처리/.test(String(err?.message || '')) ? 400 : 500;
    return NextResponse.json({ error: err?.message || '정산 처리 중 오류가 발생했습니다.' }, { status });
  }
}

