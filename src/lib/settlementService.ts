import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  KRW_POLICY,
  KrwPaymentRecord,
  KrwSettlementBreakdown,
  KrwSettlementRecord,
  SettlementTaxType,
} from '@/types';

/**
 * 원화(KRW) 건당 결제 정산 계산기 (코드 · 시뮬레이터 · 약관 100% 단일 기준)
 * - 순매출 = 총 결제금액(VAT 포함) - 부가세(10%) - PG 수수료(3.3%)
 * - 크리에이터 70% : 운영자 30% (순매출 기준)
 * - 개인(미사업자) 정산 시 크리에이터 정산액에서 사업소득 3.3% 원천징수
 */
export function calculateKrwSettlement(
  grossKrw: number,
  pgFeeRate: number = KRW_POLICY.DEFAULT_PG_FEE_RATE,
  taxType: SettlementTaxType = 'business_invoice'
): KrwSettlementBreakdown {
  const safeGross = Math.max(0, Math.round(Number(grossKrw) || 0));
  const vatKrw = Math.round(safeGross / KRW_POLICY.VAT_DIVISOR);
  const pgFeeKrw = Math.round(safeGross * pgFeeRate);
  const netSalesKrw = Math.max(0, safeGross - vatKrw - pgFeeKrw);
  const creatorGrossKrw = Math.round(netSalesKrw * KRW_POLICY.CREATOR_SHARE_RATE);
  const platformFeeKrw = Math.max(0, netSalesKrw - creatorGrossKrw);
  const withholdingTaxKrw =
    taxType === 'personal_3_3'
      ? Math.round(creatorGrossKrw * KRW_POLICY.PERSONAL_WITHHOLDING_RATE)
      : 0;
  const creatorPayoutKrw = Math.max(0, creatorGrossKrw - withholdingTaxKrw);

  return {
    grossKrw: safeGross,
    vatKrw,
    pgFeeKrw,
    netSalesKrw,
    creatorGrossKrw,
    platformFeeKrw,
    taxType,
    withholdingTaxKrw,
    creatorPayoutKrw,
  };
}

export function formatKrw(amount: number): string {
  const safe = Math.round(Number(amount) || 0);
  return `₩${safe.toLocaleString('ko-KR')}`;
}

export function formatApproxUsd(amountKrw: number): string {
  const safe = Math.max(0, Number(amountKrw) || 0);
  if (safe === 0) return '$0';
  const usd = Math.max(1, Math.round(safe / KRW_POLICY.APPROX_FX_KRW_PER_USD));
  return `≈ $${usd.toLocaleString('en-US')} USD`;
}

export function formatKrwWithUsdHint(amountKrw: number, locale?: string): string {
  const krw = formatKrw(amountKrw);
  if (locale === 'en' && amountKrw > 0) {
    return `${krw} (${formatApproxUsd(amountKrw)})`;
  }
  return krw;
}

/**
 * 영상 단가를 원화(KRW)로 안전하게 정규화.
 * - priceKrw 필드가 있으면 우선 사용
 * - 레거시 RAB 단가(price)만 있는 문서도 ₩1,000 ~ ₩200,000 범위로 안전 변환
 */
export function getCasePriceKrw(c?: { priceKrw?: number; price?: number } | null): number {
  if (!c) return KRW_POLICY.DEFAULT_CASE_PRICE_KRW;
  if (typeof c.priceKrw === 'number' && Number.isFinite(c.priceKrw) && c.priceKrw >= KRW_POLICY.MIN_CASE_PRICE_KRW) {
    return Math.min(KRW_POLICY.MAX_CASE_PRICE_KRW, Math.round(c.priceKrw));
  }
  const legacy = Number(c.price || 0);
  if (!Number.isFinite(legacy) || legacy <= 0) return KRW_POLICY.DEFAULT_CASE_PRICE_KRW;
  // 레거시 RAB 단가(예: 10~500)는 1,000원 단위 근사 보정, 이미 1,000 이상 원화면 그대로 사용
  const converted = legacy < 1000 ? Math.max(KRW_POLICY.MIN_CASE_PRICE_KRW, Math.round(legacy * 30 / 100) * 100) : Math.round(legacy);
  return Math.min(KRW_POLICY.MAX_CASE_PRICE_KRW, Math.max(KRW_POLICY.MIN_CASE_PRICE_KRW, converted));
}

export function getProductPriceKrw(p?: { priceKrw?: number; priceRab?: number } | null): number {
  if (!p) return 0;
  if (typeof p.priceKrw === 'number' && Number.isFinite(p.priceKrw) && p.priceKrw > 0) {
    return Math.round(p.priceKrw);
  }
  const legacyRab = Number(p.priceRab || 0);
  if (legacyRab > 0) {
    return Math.max(1000, Math.round((legacyRab * 28) / 100) * 100);
  }
  return 0;
}

function toDate(v: any): Date {
  if (!v) return new Date();
  if (typeof v?.toDate === 'function') return v.toDate();
  if (v instanceof Date) return v;
  return new Date(v);
}

function mapPaymentDoc(id: string, d: Record<string, any>): KrwPaymentRecord {
  const grossKrw = Number(d.grossKrw ?? d.amountKrw ?? 0);
  const fallback = calculateKrwSettlement(grossKrw);
  return {
    id,
    userId: String(d.userId || ''),
    creatorId: d.creatorId ?? null,
    itemType: d.itemType === 'product' ? 'product' : 'video',
    itemId: String(d.itemId || ''),
    itemTitle: String(d.itemTitle || d.description || '결제 항목'),
    quantity: d.quantity ? Number(d.quantity) : undefined,
    grossKrw,
    vatKrw: Number(d.vatKrw ?? fallback.vatKrw),
    pgFeeKrw: Number(d.pgFeeKrw ?? fallback.pgFeeKrw),
    netSalesKrw: Number(d.netSalesKrw ?? fallback.netSalesKrw),
    creatorShareKrw: Number(d.creatorShareKrw ?? fallback.creatorGrossKrw),
    platformShareKrw: Number(d.platformShareKrw ?? fallback.platformFeeKrw),
    currency: 'KRW',
    displayCurrency: d.displayCurrency === 'USD' ? 'USD' : 'KRW',
    vatRate: typeof d.vatRate === 'number' ? d.vatRate : 0.1,
    provider: (d.provider || 'stripe') as KrwPaymentRecord['provider'],
    providerTxId: d.providerTxId ?? d.stripePaymentId ?? null,
    method: d.method ?? '카드 결제',
    status: (d.status === 'succeeded' ? 'paid' : d.status || 'paid') as KrwPaymentRecord['status'],
    receiptUrl: d.receiptUrl ?? null,
    refundedAt: d.refundedAt ? toDate(d.refundedAt) : null,
    withdrawalRestrictionAgreedAt: toDate(d.withdrawalRestrictionAgreedAt ?? d.createdAt),
    settlementId: d.settlementId ?? null,
    shippingAddress: d.shippingAddress ?? null,
    memo: d.memo ?? null,
    createdAt: toDate(d.createdAt),
    paidAt: d.paidAt ? toDate(d.paidAt) : null,
  };
}

export async function getMyPayments(userId: string, maxItems = 50): Promise<KrwPaymentRecord[]> {
  try {
    const q = query(
      collection(db, 'payments'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => mapPaymentDoc(docSnap.id, docSnap.data()));
  } catch {
    const q = query(collection(db, 'payments'), where('userId', '==', userId), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => mapPaymentDoc(docSnap.id, docSnap.data()))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
}

export async function getMyCreatorSales(creatorId: string, maxItems = 100): Promise<KrwPaymentRecord[]> {
  try {
    const q = query(
      collection(db, 'payments'),
      where('creatorId', '==', creatorId),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => mapPaymentDoc(docSnap.id, docSnap.data()))
      .filter((p) => p.status === 'paid');
  } catch {
    const q = query(collection(db, 'payments'), where('creatorId', '==', creatorId), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => mapPaymentDoc(docSnap.id, docSnap.data()))
      .filter((p) => p.status === 'paid')
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
}

export async function getMySettlements(creatorId: string, maxItems = 50): Promise<KrwSettlementRecord[]> {
  const mapRow = (id: string, d: Record<string, any>): KrwSettlementRecord => ({
    id,
    creatorId: String(d.creatorId || ''),
    creatorName: d.creatorName,
    creatorEmail: d.creatorEmail,
    period: String(d.period || ''),
    paymentIds: Array.isArray(d.paymentIds) ? d.paymentIds : [],
    paymentCount: Number(d.paymentCount ?? (Array.isArray(d.paymentIds) ? d.paymentIds.length : 0)),
    grossTotalKrw: Number(d.grossTotalKrw ?? 0),
    vatTotalKrw: Number(d.vatTotalKrw ?? 0),
    pgFeeTotalKrw: Number(d.pgFeeTotalKrw ?? 0),
    netSalesTotalKrw: Number(d.netSalesTotalKrw ?? 0),
    platformFeeKrw: Number(d.platformFeeKrw ?? 0),
    creatorGrossKrw: Number(d.creatorGrossKrw ?? 0),
    taxType: d.taxType === 'personal_3_3' ? 'personal_3_3' : 'business_invoice',
    withholdingTaxKrw: Number(d.withholdingTaxKrw ?? 0),
    creatorPayoutKrw: Number(d.creatorPayoutKrw ?? 0),
    bankName: String(d.bankName || ''),
    accountNumber: String(d.accountNumber || ''),
    accountHolder: String(d.accountHolder || ''),
    businessNumber: d.businessNumber,
    status: (d.status || 'pending') as KrwSettlementRecord['status'],
    adminNote: d.adminNote,
    createdAt: toDate(d.createdAt),
    paidAt: d.paidAt ? toDate(d.paidAt) : null,
  });

  try {
    const q = query(
      collection(db, 'settlements'),
      where('creatorId', '==', creatorId),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => mapRow(docSnap.id, docSnap.data()));
  } catch {
    const q = query(collection(db, 'settlements'), where('creatorId', '==', creatorId), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => mapRow(docSnap.id, docSnap.data()))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
}

