'use client';

import { useEffect, useState, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import {
  ChevronLeft,
  TrendingUp,
  TrendingDown,
  Clock,
  CreditCard,
  X,
  ArrowDownToLine,
  Building2,
} from 'lucide-react';
import {
  collection,
  addDoc,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import PurchaseModal from '@/components/PurchaseModal';
import { usePoints } from '@/hooks/usePoints';
import { resolveBalanceBuckets } from '@/lib/balanceBuckets';
import { useAuth } from '@/lib/AuthContext';
import { RAB_POLICY, RAB_EXCHANGE } from '@/types';
import type { PointTxType } from '@/types';

const EARN_TYPES: PointTxType[] = [
  'SIGNUP_BONUS',
  'UPLOAD_REWARD',
  'UPLOAD_QUALITY_BONUS',
  'LIKE_RECEIVED',
  'VIEW_SHARE',
  'ADMIN_GRANT',
  'REPORT_REWARD',
  'RAB_PURCHASE',
];

const MIN_CASHOUT_RAB = 500;
const CASHOUT_FEE_RATE = 0.05; // 5% 정산 수수료

const KOREAN_BANKS = [
  '국민은행',
  '신한은행',
  '우리은행',
  '하나은행',
  '농협은행',
  '기업은행',
  '카카오뱅크',
  '토스뱅크',
  '케이뱅크',
  'SC제일은행',
  '우체국',
];

interface MyCashoutItem {
  id: string;
  rabAmount: number;
  fee: number;
  netRab: number;
  krwAmount: number;
  bankName: string;
  accountNo: string;
  accountHolder: string;
  status: 'pending' | 'processing' | 'completed' | 'rejected';
  rejectedReason?: string;
  createdAt: Date;
}

const CASHOUT_STATUS_MAP: Record<MyCashoutItem['status'], { label: string; cls: string }> = {
  pending: { label: '검토 대기', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  processing: { label: '송금 진행 중', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  completed: { label: '정산 완료', cls: 'bg-teal-50 text-teal-800 border-teal-200' },
  rejected: { label: '반려', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

function PointsPageContent() {
  const t = useTranslations('Points');
  const { user, profile, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { balance, transactions, loading, refresh } = usePoints();

  const [showPurchase, setShowPurchase] = useState(false);
  const [showCashout, setShowCashout] = useState(false);
  const [cashouts, setCashouts] = useState<MyCashoutItem[]>([]);
  const [cashoutRab, setCashoutRab] = useState<number>(500);
  const [bankName, setBankName] = useState('국민은행');
  const [accountNo, setAccountNo] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [submittingCashout, setSubmittingCashout] = useState(false);
  const [cashoutError, setCashoutError] = useState('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.push('/auth/login');
  }, [user, authLoading, router]);

  useEffect(() => {
    if (profile?.name && !accountHolder) {
      setAccountHolder(profile.name);
    }
  }, [profile, accountHolder]);

  const fetchMyCashouts = useCallback(async () => {
    if (!user) return;
    try {
      const q = query(
        collection(db, 'rab_cashouts'),
        where('userId', '==', user.uid),
        orderBy('createdAt', 'desc'),
        limit(20)
      );
      const snap = await getDocs(q);
      const list = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          rabAmount: Number(data.rabAmount || 0),
          fee: Number(data.fee || 0),
          netRab: Number(data.netRab || 0),
          krwAmount: Number(data.krwAmount || 0),
          bankName: String(data.bankName || ''),
          accountNo: String(data.accountNo || ''),
          accountHolder: String(data.accountHolder || ''),
          status: (data.status || 'pending') as MyCashoutItem['status'],
          rejectedReason: data.rejectedReason,
          createdAt: (data.createdAt as Timestamp)?.toDate?.() ?? new Date(),
        };
      });
      setCashouts(list);
    } catch {
      // Composite index may not exist yet — fallback without orderBy
      try {
        const qFallback = query(
          collection(db, 'rab_cashouts'),
          where('userId', '==', user.uid),
          limit(20)
        );
        const snap = await getDocs(qFallback);
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              rabAmount: Number(data.rabAmount || 0),
              fee: Number(data.fee || 0),
              netRab: Number(data.netRab || 0),
              krwAmount: Number(data.krwAmount || 0),
              bankName: String(data.bankName || ''),
              accountNo: String(data.accountNo || ''),
              accountHolder: String(data.accountHolder || ''),
              status: (data.status || 'pending') as MyCashoutItem['status'],
              rejectedReason: data.rejectedReason,
              createdAt: (data.createdAt as Timestamp)?.toDate?.() ?? new Date(),
            };
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        setCashouts(list);
      } catch (err) {
        console.error('Failed to fetch cashouts:', err);
      }
    }
  }, [user]);

  useEffect(() => {
    if (user) fetchMyCashouts();
  }, [user, fetchMyCashouts]);

  useEffect(() => {
    const purchase = searchParams.get('purchase');
    if (purchase === 'success') {
      setToast({ message: t('toast_success'), type: 'success' });
      refresh();
      router.replace('/points');
    } else if (purchase === 'canceled') {
      setToast({ message: t('toast_cancel'), type: 'error' });
      router.replace('/points');
    }
  }, [searchParams, router, refresh, t]);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const isEarn = (type: PointTxType) => EARN_TYPES.includes(type);

  const formatDate = (d: Date) =>
    new Intl.DateTimeFormat('ko-KR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);

  const buckets = resolveBalanceBuckets(balance || {});
  const availableRab = buckets.balance;
  const purchasedRab = buckets.purchasedBalance;
  const earnedRab = buckets.earnedBalance;
  const pendingCashoutRab = cashouts
    .filter((c) => c.status === 'pending' || c.status === 'processing')
    .reduce((sum, c) => sum + c.rabAmount, 0);
  // 카드깡 차단: 크리에이터 정산 수익(earnedBalance)만 출금 가능 (신규 신청 시 즉시 에스크로 반영)
  const withdrawableRab = earnedRab;
  const computedFee = Math.round(cashoutRab * CASHOUT_FEE_RATE);
  const computedNetRab = Math.max(0, cashoutRab - computedFee);
  const computedKrw = Math.round(computedNetRab * RAB_EXCHANGE.usdPerRab * RAB_EXCHANGE.fxKrwPerUsd);

  const handleSubmitCashout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setCashoutError('');

    if (cashoutRab < MIN_CASHOUT_RAB) {
      setCashoutError(`최소 출금 신청 금액은 ${MIN_CASHOUT_RAB.toLocaleString()} RAB입니다.`);
      return;
    }
    if (cashoutRab > withdrawableRab) {
      setCashoutError(
        pendingCashoutRab > 0
          ? `진행 중인 출금 신청(${pendingCashoutRab.toLocaleString()} RAB)을 제외한 출금 가능 잔액은 ${withdrawableRab.toLocaleString()} RAB입니다.`
          : `출금 가능 잔액(${availableRab.toLocaleString()} RAB)을 초과했습니다.`
      );
      return;
    }
    if (!accountNo.trim() || accountNo.replace(/\D/g, '').length < 8) {
      setCashoutError('정확한 계좌번호를 입력해 주세요.');
      return;
    }
    if (!accountHolder.trim()) {
      setCashoutError('예금주 성함을 입력해 주세요.');
      return;
    }

    setSubmittingCashout(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/points/cashout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          rabAmount: Math.round(cashoutRab),
          bankName,
          accountNo: accountNo.trim(),
          accountHolder: accountHolder.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || '출금 신청 처리 중 오류가 발생했습니다.');
      }
      setShowCashout(false);
      setAccountNo('');
      setToast({
        message: `${Math.round(cashoutRab).toLocaleString()} RAB 출금 신청이 접수되었습니다. 관리자 확인 후 정산됩니다.`,
        type: 'success',
      });
      fetchMyCashouts();
      refresh();
    } catch (err: any) {
      console.error('Cashout error:', err);
      setCashoutError(err?.message || '출금 신청 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setSubmittingCashout(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#EDF2F7] relative">
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/my"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#516178] hover:text-[#0B1F3A] transition-colors"
          >
            <ChevronLeft size={14} aria-hidden="true" />
            <span>크리에이터 스튜디오로 돌아가기</span>
          </Link>
        </div>

        {/* Balance Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="card p-5 space-y-3">
            <p className="text-xs font-semibold text-[#516178]">{t('confirmed_balance')}</p>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-[#0B1F3A] tabular-nums">
                  {availableRab.toLocaleString()}
                </span>
                <span className="text-sm font-bold text-amber-600">RAB</span>
              </div>
              <div className="text-xs text-[#516178] font-medium mt-1 tabular-nums">
                ≈ ${(availableRab * RAB_EXCHANGE.usdPerRab).toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{' '}
                (약 {Math.round(availableRab * RAB_EXCHANGE.usdPerRab * 1400).toLocaleString()}원)
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl p-2.5 tabular-nums">
              <div>
                <p className="text-[#516178] font-medium">출금 가능 수익 RAB</p>
                <p className="font-extrabold text-teal-700 mt-0.5">{earnedRab.toLocaleString()} RAB</p>
              </div>
              <div>
                <p className="text-[#516178] font-medium">충전 RAB (시청 전용 · 출금 불가)</p>
                <p className="font-extrabold text-[#0B1F3A] mt-0.5">{purchasedRab.toLocaleString()} RAB</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCashoutError('');
                  setCashoutRab(Math.max(MIN_CASHOUT_RAB, Math.min(withdrawableRab, 1000)));
                  setShowCashout(true);
                }}
                className="bg-teal-700 hover:bg-teal-800 text-white flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                <ArrowDownToLine size={14} aria-hidden="true" />
                <span>수익 출금 신청</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPurchase(true)}
                className="bg-[#0B1F3A] hover:bg-[#132E52] text-white flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                <CreditCard size={14} aria-hidden="true" />
                <span>{t('btn_charge')}</span>
              </button>
            </div>
          </div>

          <div className="card p-5 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold text-[#516178] mb-2">{t('pending_balance')}</p>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-[#516178] tabular-nums">
                  {(balance?.pendingBalance ?? 0).toLocaleString()}
                </span>
                <span className="text-sm font-bold text-slate-400">RAB</span>
              </div>
              <p className="text-xs text-[#64748B] mt-2">{t('pending_desc')}</p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-4 mt-4 border-t border-[#CBD5E1] text-xs tabular-nums">
              <div>
                <p className="text-[#516178]">{t('total_earned')}</p>
                <p className="font-extrabold text-teal-700 mt-0.5">
                  +{(balance?.totalEarned ?? 0).toLocaleString()} RAB
                </p>
              </div>
              <div>
                <p className="text-[#516178]">{t('total_spent')}</p>
                <p className="font-extrabold text-rose-600 mt-0.5">
                  -{(balance?.totalSpent ?? 0).toLocaleString()} RAB
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* My Cashout Requests (Creator Settlement Status) */}
        {cashouts.length > 0 && (
          <div className="card">
            <div className="px-5 py-3.5 border-b border-[#CBD5E1] flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0B1F3A] inline-flex items-center gap-1.5">
                <Building2 size={15} className="text-teal-700" aria-hidden="true" />
                <span>내 수익 출금 신청 내역</span>
              </h2>
              <span className="text-xs text-[#516178] tabular-nums">{cashouts.length}건</span>
            </div>
            <div className="divide-y divide-[#CBD5E1]/70">
              {cashouts.map((c) => {
                const st = CASHOUT_STATUS_MAP[c.status] || CASHOUT_STATUS_MAP.pending;
                return (
                  <div key={c.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${st.cls}`}
                        >
                          {st.label}
                        </span>
                        <span className="text-xs font-bold text-[#0B1F3A] tabular-nums">
                          {c.rabAmount.toLocaleString()} RAB → 약 {c.krwAmount.toLocaleString()}원
                        </span>
                      </div>
                      <p className="text-xs text-[#516178] mt-1 truncate">
                        {c.bankName} {c.accountNo} ({c.accountHolder}) · {formatDate(c.createdAt)}
                      </p>
                      {c.rejectedReason && (
                        <p className="text-xs text-rose-600 mt-1">반려 사유: {c.rejectedReason}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Policy Info */}
        <div className="card p-5">
          <p className="text-xs font-bold text-[#0B1F3A] mb-3">{t('policy_title')}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
            {[
              [t('pol_signup'), `+${RAB_POLICY.SIGNUP_BONUS} RAB`],
              [t('pol_upload'), `+${RAB_POLICY.UPLOAD_BASE}~${RAB_POLICY.UPLOAD_BASE + RAB_POLICY.UPLOAD_QUALITY_MAX} RAB`],
              [t('pol_like'), `+${RAB_POLICY.LIKE_REWARD} RAB`],
              ['업로드 수수료', '0 RAB (무료)'],
              [t('pol_share'), t('pol_share_desc')],
              ['최소 출금 신청', `${MIN_CASHOUT_RAB.toLocaleString()} RAB (수수료 5%)`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between text-xs py-1 border-b border-[#E5EAF0]">
                <span className="text-[#516178]">{k}</span>
                <span className="font-bold text-[#0B1F3A] tabular-nums">{v}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Transaction History */}
        <div className="card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#CBD5E1] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1F3A]">{t('history_title')}</h2>
            <span className="text-xs text-[#516178] tabular-nums">
              {t('history_count', { count: transactions.length })}
            </span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-5 h-5 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : transactions.length === 0 ? (
            <div className="flex flex-col items-center py-14 text-[#516178]">
              <p className="text-sm font-semibold">아직 {t('history_title')}이 없습니다</p>
              <p className="text-xs mt-1 text-[#64748B]">{t('empty_desc')}</p>
            </div>
          ) : (
            <div className="divide-y divide-[#CBD5E1]/70">
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center gap-3 px-5 py-3.5 hover:bg-[#F8FAFC] transition-colors"
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      tx.status === 'pending'
                        ? 'bg-amber-50'
                        : isEarn(tx.type)
                        ? 'bg-teal-50'
                        : 'bg-rose-50'
                    }`}
                  >
                    {tx.status === 'pending' ? (
                      <Clock size={14} className="text-amber-600" aria-hidden="true" />
                    ) : isEarn(tx.type) ? (
                      <TrendingUp size={14} className="text-teal-700" aria-hidden="true" />
                    ) : (
                      <TrendingDown size={14} className="text-rose-600" aria-hidden="true" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-[#0B1F3A] truncate">
                        {t(`tx_${tx.type}` as any)}
                      </p>
                      {tx.status === 'pending' && (
                        <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                          {t('status_pending')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#516178] mt-0.5 truncate">{tx.description}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                      {formatDate(tx.createdAt instanceof Date ? tx.createdAt : new Date())}
                    </p>
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    <p
                      className={`text-sm font-extrabold ${
                        tx.status === 'pending'
                          ? 'text-amber-600'
                          : tx.amount > 0
                          ? 'text-teal-700'
                          : 'text-rose-600'
                      }`}
                    >
                      {tx.amount > 0 ? '+' : ''}
                      {tx.amount.toLocaleString()} RAB
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {t('balance_after', {
                        amount: (tx.balanceAfter ?? tx.amount ?? 0).toLocaleString(),
                      })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Creator Cashout Request Modal */}
      {showCashout && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="수익 출금 신청"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-[2px] p-4 overscroll-contain"
          onClick={() => setShowCashout(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border-2 border-[#94A3B8] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b-2 border-[#CBD5E1] flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-[#0B1F3A]">수익 출금(정산) 신청</h2>
                <p className="text-xs text-[#516178] mt-0.5 tabular-nums">
                  출금 가능 잔액: <strong>{availableRab.toLocaleString()} RAB</strong>
                </p>
              </div>
              <button
                type="button"
                aria-label="닫기"
                onClick={() => setShowCashout(false)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmitCashout} className="p-6 space-y-4">
              <div>
                <label className="text-xs font-bold text-[#334155] block mb-1.5">
                  출금 신청 RAB (최소 {MIN_CASHOUT_RAB.toLocaleString()} RAB)
                </label>
                <input
                  type="number"
                  min={MIN_CASHOUT_RAB}
                  max={Math.max(MIN_CASHOUT_RAB, availableRab)}
                  step={100}
                  value={cashoutRab}
                  onChange={(e) => setCashoutRab(Math.max(0, Number(e.target.value)))}
                  className="input-field font-bold tabular-nums"
                  required
                />
                <div className="mt-2 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] p-3 text-xs space-y-1 tabular-nums">
                  <div className="flex justify-between text-[#516178]">
                    <span>정산 수수료 (5%)</span>
                    <span>-{computedFee.toLocaleString()} RAB</span>
                  </div>
                  <div className="flex justify-between font-bold text-[#0B1F3A]">
                    <span>예상 실수령액</span>
                    <span className="text-teal-700">
                      {computedNetRab.toLocaleString()} RAB (약 {computedKrw.toLocaleString()}원)
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#334155] block mb-1.5">입금 은행</label>
                  <select
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="select-field"
                  >
                    {KOREAN_BANKS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-[#334155] block mb-1.5">예금주</label>
                  <input
                    type="text"
                    value={accountHolder}
                    onChange={(e) => setAccountHolder(e.target.value)}
                    placeholder="실명 입력"
                    className="input-field"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#334155] block mb-1.5">계좌번호</label>
                <input
                  type="text"
                  value={accountNo}
                  onChange={(e) => setAccountNo(e.target.value)}
                  placeholder="숫자 또는 - 포함 입력"
                  className="input-field"
                  required
                />
              </div>

              {cashoutError && (
                <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {cashoutError}
                </p>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCashout(false)}
                  className="btn-secondary flex-1"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={submittingCashout || availableRab < MIN_CASHOUT_RAB}
                  className="btn-teal flex-1"
                >
                  {submittingCashout ? '신청 중…' : '출금 신청하기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPurchase && (
        <PurchaseModal onClose={() => setShowPurchase(false)} onSuccess={() => refresh()} />
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-white shadow-2xl rounded-2xl border-2 border-[#94A3B8] p-4 flex items-center gap-3 max-w-sm">
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
              toast.type === 'success' ? 'bg-teal-50 text-teal-700' : 'bg-rose-50 text-rose-600'
            }`}
          >
            {toast.type === 'success' ? <TrendingUp size={16} /> : <X size={16} />}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-[#0B1F3A] leading-snug">{toast.message}</p>
          </div>
          <button
            type="button"
            aria-label="알림 닫기"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-[#0B1F3A] p-1 rounded-full cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

export default function PointsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#EDF2F7] flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <PointsPageContent />
    </Suspense>
  );
}
