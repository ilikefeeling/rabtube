export const dynamic = 'force-dynamic';

/**
 * POST /api/settlements/request
 * 크리에이터 원화(KRW) 정산 신청 (순매출 70% 기준 · 사업자 세금계산서 / 개인 3.3% 원천징수 구분)
 * - 미정산('paid' && settlementId == null) 결제 건만 원자적으로 묶어 이중 정산 원천 차단
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { canRequestSettlement } from '@/lib/rbac';
import { KRW_POLICY, type SettlementTaxType } from '@/types';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const creatorId = decoded.uid;

    const body = await req.json();
    const bankName = String(body.bankName || '').trim();
    const accountNumber = String(body.accountNumber || '').trim();
    const accountHolder = String(body.accountHolder || '').trim();
    const taxType: SettlementTaxType =
      body.taxType === 'personal_3_3' ? 'personal_3_3' : 'business_invoice';
    const businessNumber = String(body.businessNumber || '').trim();

    if (!bankName || !accountNumber || !accountHolder) {
      return NextResponse.json({ error: '정산 계좌 정보(은행명·계좌번호·예금주)를 모두 입력해 주세요.' }, { status: 400 });
    }
    if (taxType === 'business_invoice' && !businessNumber) {
      return NextResponse.json({ error: '사업자 세금계산서 정산 시 사업자등록번호를 입력해 주세요.' }, { status: 400 });
    }

    const userSnap = await adminDb.collection('users').doc(creatorId).get();
    const userData = userSnap.exists ? userSnap.data()! : null;
    if (!userData || !canRequestSettlement(userData)) {
      return NextResponse.json(
        { error: '면허 인증 치과의사(dentist_verified)만 원화 정산을 신청할 수 있습니다. (학생 계정은 판매·정산 불가)' },
        { status: 403 }
      );
    }

    const unpaidSnap = await adminDb
      .collection('payments')
      .where('creatorId', '==', creatorId)
      .where('status', '==', 'paid')
      .get();

    // Firestore 트랜잭션 쓰기 상한(500건) 준수를 위해 1회 최대 450건씩 분할 정산
    const eligibleDocs = unpaidSnap.docs
      .filter((d) => !d.data().settlementId && Number(d.data().creatorShareKrw || 0) > 0)
      .slice(0, 450);
    if (eligibleDocs.length === 0) {
      return NextResponse.json({ error: '정산 가능한 미지급 매출 내역이 없습니다.' }, { status: 400 });
    }

    const settlementRef = adminDb.collection('settlements').doc();
    const now = new Date();
    const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const summary = await adminDb.runTransaction(async (tx) => {
      const freshSnaps = await Promise.all(eligibleDocs.map((d) => tx.get(d.ref)));
      const validSnaps = freshSnaps.filter(
        (s) => s.exists && s.data()?.status === 'paid' && !s.data()?.settlementId
      );

      let grossTotalKrw = 0;
      let vatTotalKrw = 0;
      let pgFeeTotalKrw = 0;
      let netSalesTotalKrw = 0;
      let platformFeeKrw = 0;
      let creatorGrossKrw = 0;
      const paymentIds: string[] = [];

      for (const s of validSnaps) {
        const d = s.data()!;
        grossTotalKrw += Number(d.grossKrw || 0);
        vatTotalKrw += Number(d.vatKrw || 0);
        pgFeeTotalKrw += Number(d.pgFeeKrw || 0);
        netSalesTotalKrw += Number(d.netSalesKrw || 0);
        platformFeeKrw += Number(d.platformShareKrw || 0);
        creatorGrossKrw += Number(d.creatorShareKrw || 0);
        paymentIds.push(s.id);
      }

      if (creatorGrossKrw < KRW_POLICY.MIN_SETTLEMENT_KRW) {
        throw new Error(`최소 정산 신청 금액은 ₩${KRW_POLICY.MIN_SETTLEMENT_KRW.toLocaleString()} 이상입니다. (현재 ₩${creatorGrossKrw.toLocaleString()})`);
      }

      const withholdingTaxKrw =
        taxType === 'personal_3_3'
          ? Math.round(creatorGrossKrw * KRW_POLICY.PERSONAL_WITHHOLDING_RATE)
          : 0;
      const creatorPayoutKrw = Math.max(0, creatorGrossKrw - withholdingTaxKrw);

      tx.set(settlementRef, {
        creatorId,
        creatorName: String(userData.name || ''),
        creatorEmail: String(userData.email || decoded.email || ''),
        period,
        paymentIds,
        paymentCount: paymentIds.length,
        grossTotalKrw,
        vatTotalKrw,
        pgFeeTotalKrw,
        netSalesTotalKrw,
        platformFeeKrw,
        creatorGrossKrw,
        taxType,
        withholdingTaxKrw,
        creatorPayoutKrw,
        bankName,
        accountNumber,
        accountHolder,
        businessNumber: taxType === 'business_invoice' ? businessNumber : '',
        status: 'pending',
        createdAt: now,
        paidAt: null,
      });

      for (const s of validSnaps) {
        tx.update(s.ref, {
          settlementId: settlementRef.id,
          updatedAt: now,
        });
      }

      return {
        settlementId: settlementRef.id,
        paymentCount: paymentIds.length,
        creatorGrossKrw,
        withholdingTaxKrw,
        creatorPayoutKrw,
      };
    });

    return NextResponse.json({ success: true, ...summary });
  } catch (err: any) {
    console.error('[/api/settlements/request] 오류:', err);
    const status = /최소 정산|없습니다/.test(String(err?.message || '')) ? 400 : 500;
    return NextResponse.json({ error: err?.message || '정산 신청 처리 실패' }, { status });
  }
}

