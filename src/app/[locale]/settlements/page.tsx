'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import {
  ChevronLeft,
  Wallet,
  Building2,
  UserCheck,
  CheckCircle2,
  Clock,
  Info,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import {
  calculateKrwSettlement,
  formatKrw,
  getMyCreatorSales,
  getMySettlements,
} from '@/lib/settlementService';
import {
  KRW_POLICY,
  type KrwPaymentRecord,
  type KrwSettlementRecord,
  type SettlementTaxType,
} from '@/types';

export default function SettlementsPage() {
  const locale = useLocale();
  const isEn = locale === 'en';
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [sales, setSales] = useState<KrwPaymentRecord[]>([]);
  const [settlements, setSettlements] = useState<KrwSettlementRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [taxType, setTaxType] = useState<SettlementTaxType>('business_invoice');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [businessNumber, setBusinessNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace(`/${locale}/auth/login`);
    }
  }, [authLoading, user, router, locale]);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [salesRows, setRows] = await Promise.all([
        getMyCreatorSales(user.uid, 100),
        getMySettlements(user.uid, 50),
      ]);
      setSales(salesRows);
      setSettlements(setRows);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) loadData();
  }, [user, loadData]);

  if (authLoading || !user) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#F4F0E8]">
        <div className="w-6 h-6 border-2 border-teal-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const unsettledSales = sales.filter((s) => !s.settlementId && s.creatorShareKrw > 0);
  const unsettledGross = unsettledSales.reduce((acc, s) => acc + s.grossKrw, 0);
  const unsettledCreatorGross = unsettledSales.reduce((acc, s) => acc + s.creatorShareKrw, 0);
  const previewWithholding =
    taxType === 'personal_3_3'
      ? Math.round(unsettledCreatorGross * KRW_POLICY.PERSONAL_WITHHOLDING_RATE)
      : 0;
  const previewPayout = Math.max(0, unsettledCreatorGross - previewWithholding);

  const paidSettlementTotal = settlements
    .filter((s) => s.status === 'paid')
    .reduce((acc, s) => acc + s.creatorPayoutKrw, 0);

  const sample22k = calculateKrwSettlement(22000, KRW_POLICY.DEFAULT_PG_FEE_RATE, taxType);

  const handleRequestSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    setMessage(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/settlements/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          taxType,
          bankName,
          accountNumber,
          accountHolder,
          businessNumber,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || '정산 신청에 실패했습니다.');
      }
      setMessage({
        type: 'ok',
        text: `원화 정산 신청이 접수되었습니다. (실지급 예정액 ${formatKrw(data.creatorPayoutKrw)})`,
      });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message || '정산 신청 중 오류가 발생했습니다.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F0E8]">
      <main className="max-w-4xl mx-auto px-5 py-8 space-y-6">
        <Link
          href={`/${locale}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#0F172A] transition-colors"
        >
          <ChevronLeft size={14} />
          {isEn ? 'Back to Feed' : '피드로 돌아가기'}
        </Link>

        <div>
          <h1 className="text-xl font-extrabold text-[#0F172A] flex items-center gap-2">
            <Wallet size={20} className="text-teal-700" />
            {isEn ? 'Creator KRW Settlements (70%)' : '크리에이터 원화 정산 관리'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isEn
              ? '70% of net sales (after VAT & PG fees) settled directly in KRW.'
              : '결제 총액에서 부가세(10%)·PG 수수료(3.3%)를 차감한 순매출의 70%를 원화로 정산합니다.'}
          </p>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="bg-white border border-teal-700/25 rounded-2xl p-5 shadow-sm">
            <p className="text-xs font-bold text-teal-700">정산 신청 가능액 (세전 70%)</p>
            <p className="text-2xl font-black text-[#0F172A] tabular-nums mt-1">
              {formatKrw(unsettledCreatorGross)}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">미정산 판매 {unsettledSales.length}건 · 총 매출 {formatKrw(unsettledGross)}</p>
          </div>
          <div className="bg-white border border-slate-900/10 rounded-2xl p-5 shadow-sm">
            <p className="text-xs font-bold text-slate-500">누적 정산 지급 완료</p>
            <p className="text-2xl font-black text-[#0F172A] tabular-nums mt-1">
              {formatKrw(paidSettlementTotal)}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">정산 완료 건수 {settlements.filter((s) => s.status === 'paid').length}건</p>
          </div>
          <div className="bg-white border border-slate-900/10 rounded-2xl p-5 shadow-sm">
            <p className="text-xs font-bold text-slate-500">누적 유료 영상 판매</p>
            <p className="text-2xl font-black text-[#0F172A] tabular-nums mt-1">
              {sales.length}건
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              최소 정산 신청액 {formatKrw(KRW_POLICY.MIN_SETTLEMENT_KRW)}
            </p>
          </div>
        </div>

        {/* Transparent 70:30 Formula Box */}
        <div className="bg-white/90 border border-slate-900/10 rounded-2xl p-4 text-xs text-slate-600 flex items-start gap-2.5">
          <Info size={16} className="text-teal-700 shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <p className="font-bold text-[#0F172A]">정산 산식 예시 (단가 ₩22,000 VAT 포함 기준)</p>
            <p className="mt-0.5 tabular-nums">
              총 결제액 {formatKrw(sample22k.grossKrw)} − 부가세 {formatKrw(sample22k.vatKrw)} − PG 수수료(3.3%) {formatKrw(sample22k.pgFeeKrw)} ={' '}
              <strong>순매출 {formatKrw(sample22k.netSalesKrw)}</strong> → 크리에이터 70%{' '}
              <strong className="text-teal-700">{formatKrw(sample22k.creatorGrossKrw)}</strong> · 운영자 30% {formatKrw(sample22k.platformFeeKrw)}
            </p>
          </div>
        </div>

        {/* Settlement Request Form */}
        <form onSubmit={handleRequestSettlement} className="bg-white border border-slate-900/10 rounded-2xl p-6 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-[#0F172A]">원화 정산 신청</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setTaxType('business_invoice')}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                taxType === 'business_invoice'
                  ? 'border-teal-700 bg-teal-50/70'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
                <Building2 size={15} className="text-teal-700" />
                사업자 (개원의 · 법인)
              </div>
              <p className="text-[11px] text-slate-500 mt-1">세금계산서 발행 정산 (원천징수 0%)</p>
            </button>
            <button
              type="button"
              onClick={() => setTaxType('personal_3_3')}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                taxType === 'personal_3_3'
                  ? 'border-teal-700 bg-teal-50/70'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
                <UserCheck size={15} className="text-teal-700" />
                개인 (미사업자 · 봉직의)
              </div>
              <p className="text-[11px] text-slate-500 mt-1">사업소득 3.3% 원천징수 후 실지급</p>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="은행명 (예: 신한은행)"
              className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-teal-700"
            />
            <input
              type="text"
              required
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder="계좌번호 (- 없이 입력)"
              className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-teal-700"
            />
            <input
              type="text"
              required
              value={accountHolder}
              onChange={(e) => setAccountHolder(e.target.value)}
              placeholder="예금주 성명"
              className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-teal-700"
            />
          </div>

          {taxType === 'business_invoice' && (
            <input
              type="text"
              required
              value={businessNumber}
              onChange={(e) => setBusinessNumber(e.target.value)}
              placeholder="사업자등록번호 (예: 123-45-67890)"
              className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-teal-700"
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="text-xs text-slate-600 tabular-nums">
              정산 예정액: <strong className="text-base text-teal-700">{formatKrw(previewPayout)}</strong>
              {taxType === 'personal_3_3' && previewWithholding > 0 && (
                <span className="ml-2 text-slate-400">(원천징수 3.3% −{formatKrw(previewWithholding)})</span>
              )}
            </div>
            <button
              type="submit"
              disabled={submitting || unsettledCreatorGross < KRW_POLICY.MIN_SETTLEMENT_KRW}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0F766E] to-[#0D9488] text-white text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting ? '신청 중...' : '원화 정산 신청하기'}
            </button>
          </div>

          {message && (
            <p
              className={`text-xs font-semibold px-3.5 py-2.5 rounded-xl ${
                message.type === 'ok'
                  ? 'bg-teal-50 text-teal-800 border border-teal-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              {message.text}
            </p>
          )}
        </form>

        {/* Settlement History */}
        <section className="bg-white border border-slate-900/10 rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F172A]">정산 신청 및 지급 내역</h2>
            <span className="text-xs font-semibold text-slate-400">{settlements.length}건</span>
          </div>
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400">불러오는 중...</div>
          ) : settlements.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">정산 신청 내역이 아직 없습니다.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {settlements.map((s) => (
                <div key={s.id} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#0F172A]">{s.period} 정산 ({s.paymentCount}건)</span>
                      {s.status === 'paid' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700">
                          <CheckCircle2 size={12} /> 지급 완료
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600">
                          <Clock size={12} /> {s.status === 'approved' ? '지급 승인' : '검토 중'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {s.bankName} {s.accountNumber} ({s.accountHolder}) ·{' '}
                      {s.taxType === 'business_invoice' ? '사업자 세금계산서' : '개인 3.3% 원천징수'}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-base font-black text-teal-700">{formatKrw(s.creatorPayoutKrw)}</p>
                    <p className="text-[11px] text-slate-400">순매출 {formatKrw(s.netSalesTotalKrw)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

