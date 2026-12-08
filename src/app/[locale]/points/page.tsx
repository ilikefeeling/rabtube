'use client';

import { useEffect, useState, useCallback, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronDown,
  TrendingUp,
  TrendingDown,
  Clock,
  CreditCard,
  X,
  ArrowDownToLine,
  Building2,
  Layers,
  List,
} from 'lucide-react';
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import PurchaseModal from '@/components/PurchaseModal';
import { usePoints } from '@/hooks/usePoints';
import { useAuth } from '@/lib/AuthContext';
import { RAB_EXCHANGE } from '@/types';
import type { PointTransaction } from '@/types';

const EARN_TYPES = new Set<string>([
  'SIGNUP_BONUS',
  'UPLOAD_REWARD',
  'UPLOAD_QUALITY_BONUS',
  'LIKE_RECEIVED',
  'VIEW_SHARE',
  'ADMIN_GRANT',
  'REPORT_REWARD',
  'RAB_PURCHASE',
  'CASHOUT_REFUND',
]);

const TX_FALLBACK_LABELS: Record<string, string> = {
  SIGNUP_BONUS: '회원가입 보너스',
  UPLOAD_REWARD: '케이스 업로드 보상',
  UPLOAD_QUALITY_BONUS: '품질 보너스',
  LIKE_RECEIVED: '좋아요 수신',
  VIEW_SHARE: '시청료 수익 (70%)',
  VIEW_SPEND: '임상 영상 시청',
  DOWNLOAD_SPEND: '케이스 다운로드',
  BOOST_SPEND: '피드 부스트',
  ADMIN_GRANT: '관리자 지급',
  ADMIN_DEDUCT: '관리자 차감',
  REPORT_REWARD: '신고 기여 보상',
  PENALTY_DEDUCT: '패널티 차감',
  RAB_PURCHASE: 'RAB 충전',
  UPLOAD_FEE_SPEND: '업로드 수수료',
  CASHOUT_REQUEST: '수익 출금 신청',
  CASHOUT_REFUND: '출금 반려 환불',
  SHOP_PURCHASE: '마켓플레이스 구매',
};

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

type HistoryFilter = 'all' | 'earn' | 'charge' | 'spend';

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

interface TxGroup {
  type: string;
  label: string;
  totalAmount: number;
  latestAt: Date;
  items: PointTransaction[];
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

  // 거래 내역 필터 · 드롭다운 묶어보기 상태
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [groupMode, setGroupMode] = useState<'grouped' | 'flat'>('grouped');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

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

  const isEarn = (type: string) => EARN_TYPES.has(type);

  const getTxLabel = useCallback(
    (type: string): string => {
      const key = `tx_${type}`;
      try {
        if (typeof (t as any).has === 'function' && (t as any).has(key)) {
          return t(key as any);
        }
      } catch {
        // fallback below
      }
      return TX_FALLBACK_LABELS[type] || type;
    },
    [t]
  );

  const formatDate = (d: Date) =>
    new Intl.DateTimeFormat('ko-KR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      const type = String(tx.type || '');
      if (historyFilter === 'charge') return type === 'RAB_PURCHASE' || type === 'ADMIN_GRANT';
      if (historyFilter === 'earn') return type === 'VIEW_SHARE' || type === 'UPLOAD_REWARD' || type === 'UPLOAD_QUALITY_BONUS' || type === 'SIGNUP_BONUS' || type === 'LIKE_RECEIVED' || type === 'REPORT_REWARD';
      if (historyFilter === 'spend') return tx.amount < 0 || type === 'CASHOUT_REQUEST' || type === 'CASHOUT_REFUND' || type === 'SHOP_PURCHASE' || type === 'VIEW_SPEND';
      return true;
    });
  }, [transactions, historyFilter]);

  const groupedTransactions = useMemo<TxGroup[]>(() => {
    const map = new Map<string, TxGroup>();
    for (const tx of filteredTransactions) {
      const typeKey = String(tx.type || 'OTHER');
      const createdAt = tx.createdAt instanceof Date ? tx.createdAt : new Date();
      const existing = map.get(typeKey);
      if (existing) {
        existing.items.push(tx);
        existing.totalAmount += Number(tx.amount || 0);
        if (createdAt.getTime() > existing.latestAt.getTime()) {
          existing.latestAt = createdAt;
        }
      } else {
        map.set(typeKey, {
          type: typeKey,
          label: getTxLabel(typeKey),
          totalAmount: Number(tx.amount || 0),
          latestAt: createdAt,
          items: [tx],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.latestAt.getTime() - a.latestAt.getTime());
  }, [filteredTransactions, getTxLabel]);

  const toggleGroup = (typeKey: string) => {
    setOpenGroups((prev) => ({ ...prev, [typeKey]: !prev[typeKey] }));
  };

  const availableRab = balance?.balance ?? 0;
  const earnedRab = balance?.earnedBalance ?? 0;
  const purchasedRab = balance?.purchasedBalance ?? Math.max(0, availableRab - earnedRab);
  // 카드깡 차단: 크리에이터 정산 수익(earnedBalance)만 출금 가능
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
        `출금 가능 크리에이터 수익(${withdrawableRab.toLocaleString()} RAB)을 초과했습니다. 카드 충전 RAB(${purchasedRab.toLocaleString()} RAB)는 시청·구매 전용이며 출금이 불가합니다.`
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
    <div className="min-h-screen bg-[#F4F0E8] relative">
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/my"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#475569] hover:text-[#0F172A] transition-colors"
          >
            <ChevronLeft size={14} aria-hidden="true" />
            <span>크리에이터 스튜디오로 돌아가기</span>
          </Link>
        </div>

        {/* 2-Account Split Balance Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="card p-5 space-y-3">
            <p className="text-xs font-bold text-[#475569]">총 보유 RAB</p>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-[#0F172A] tabular-nums">
                  {availableRab.toLocaleString()}
                </span>
                <span className="text-sm font-bold text-amber-600">RAB</span>
              </div>
              <div className="text-xs text-[#475569] font-medium mt-1 tabular-nums">
                ≈ ${(availableRab * RAB_EXCHANGE.usdPerRab).toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{' '}
                (약 {Math.round(availableRab * RAB_EXCHANGE.usdPerRab * RAB_EXCHANGE.fxKrwPerUsd).toLocaleString()}원)
              </div>
            </div>

            <div className="rounded-xl bg-[#F4F0E8]/80 border border-slate-900/10 px-3 py-2 flex items-center justify-between text-xs tabular-nums">
              <span className="text-[#475569]">충전 잔액 (시청·마켓 전용)</span>
              <span className="font-extrabold text-[#0F172A]">{purchasedRab.toLocaleString()} RAB</span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCashoutError('');
                  setCashoutRab(Math.max(MIN_CASHOUT_RAB, Math.min(withdrawableRab, 1000)));
                  setShowCashout(true);
                }}
                className="btn-primary flex items-center justify-center gap-1.5 !py-2 !px-3 text-xs font-bold"
              >
                <ArrowDownToLine size={14} aria-hidden="true" />
                <span>수익 출금</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPurchase(true)}
                className="btn-secondary flex items-center justify-center gap-1.5 !py-2 !px-3 text-xs font-bold"
              >
                <CreditCard size={14} aria-hidden="true" />
                <span>{t('btn_charge')}</span>
              </button>
            </div>
          </div>

          <div className="card p-5 flex flex-col justify-between">
            <div>
              <p className="text-xs font-bold text-[#0F766E] mb-2">출금 가능 크리에이터 수익 (70% 정산)</p>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-[#0F766E] tabular-nums">
                  {withdrawableRab.toLocaleString()}
                </span>
                <span className="text-sm font-bold text-teal-600">RAB</span>
              </div>
              <p className="text-xs text-[#64748B] mt-2 leading-relaxed">
                동료 치과의사의 영상 시청료 70%가 즉시 적립됩니다. (충전 잔액은 카드깡 방지를 위해 출금 불가)
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-4 mt-4 border-t border-slate-900/10 text-xs tabular-nums">
              <div>
                <p className="text-[#475569]">{t('total_earned')}</p>
                <p className="font-extrabold text-teal-700 mt-0.5">
                  +{(balance?.totalEarned ?? 0).toLocaleString()} RAB
                </p>
              </div>
              <div>
                <p className="text-[#475569]">{t('total_spent')}</p>
                <p className="font-extrabold text-rose-600 mt-0.5">
                  -{(balance?.totalSpent ?? 0).toLocaleString()} RAB
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* My Cashout Requests */}
        {cashouts.length > 0 && (
          <div className="card">
            <div className="px-5 py-3.5 border-b border-slate-900/10 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0F172A] inline-flex items-center gap-1.5">
                <Building2 size={15} className="text-teal-700" aria-hidden="true" />
                <span>내 수익 출금 신청 내역</span>
              </h2>
              <span className="text-xs text-[#475569] tabular-nums">{cashouts.length}건</span>
            </div>
            <div className="divide-y divide-slate-900/10">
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
                        <span className="text-xs font-bold text-[#0F172A] tabular-nums">
                          {c.rabAmount.toLocaleString()} RAB → 약 {c.krwAmount.toLocaleString()}원
                        </span>
                      </div>
                      <p className="text-xs text-[#475569] mt-1 truncate">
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

        {/* Updated Policy Info (Aligned with Zero Free-RAB Deficit Policy) */}
        <div className="card p-5">
          <p className="text-xs font-bold text-[#0F172A] mb-3">RAB 정산 · 이용 정책 안내</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
            {[
              ['업로드 수수료 · 월정액', '0 RAB (무료 · 구독 없음)'],
              ['영상 시청 가격 설정', '10 ~ 10,000 RAB (업로더 자율)'],
              ['크리에이터 수익 배분', '시청료의 70% 즉시 적립'],
              ['충전 단가 (할인 0%)', '$0.01988 / RAB (시청·마켓 전용)'],
              ['수익 출금 (현금 정산)', `최소 ${MIN_CASHOUT_RAB.toLocaleString()} RAB (수수료 5%)`],
              ['AI 안경 무료 임대', '업로드 10건(유료 5건)·30분 이상'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 text-xs py-1.5 border-b border-slate-900/8">
                <span className="text-[#475569]">{k}</span>
                <span className="font-bold text-[#0F172A] tabular-nums text-right">{v}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Transaction History (Grouped Dropdown Default + Flat Toggle + Category Filter) */}
        <div className="card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-900/10 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-[#0F172A]">{t('history_title')}</h2>
              <span className="text-xs text-[#475569] tabular-nums">
                {t('history_count', { count: filteredTransactions.length })}
              </span>
            </div>

            <div className="flex items-center gap-1 bg-[#F4F0E8] p-0.5 rounded-lg border border-slate-900/10">
              <button
                type="button"
                onClick={() => setGroupMode('grouped')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  groupMode === 'grouped' ? 'bg-white text-[#0F766E] shadow-sm' : 'text-[#475569]'
                }`}
              >
                <Layers size={12} aria-hidden="true" />
                <span>항목별 묶기</span>
              </button>
              <button
                type="button"
                onClick={() => setGroupMode('flat')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  groupMode === 'flat' ? 'bg-white text-[#0F766E] shadow-sm' : 'text-[#475569]'
                }`}
              >
                <List size={12} aria-hidden="true" />
                <span>최신순</span>
              </button>
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="px-5 py-2.5 bg-[#FCFAF6] border-b border-slate-900/8 flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
            {([
              ['all', '전체'],
              ['earn', '시청 수익'],
              ['charge', '충전'],
              ['spend', '사용·출금'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setHistoryFilter(key)}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                  historyFilter === key
                    ? 'bg-[#0F766E] text-white'
                    : 'bg-white border border-slate-900/12 text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-5 h-5 border-2 border-teal-700 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="flex flex-col items-center py-14 text-[#475569]">
              <p className="text-sm font-semibold">해당하는 {t('history_title')}이 없습니다</p>
              <p className="text-xs mt-1 text-[#64748B]">
                영상을 업로드해 동료 치과의사가 시청하면 70% 수익이 즉시 정산됩니다.
              </p>
            </div>
          ) : groupMode === 'grouped' ? (
            <div className="divide-y divide-slate-900/10">
              {groupedTransactions.map((grp) => {
                const isOpen = Boolean(openGroups[grp.type]);
                const positive = grp.totalAmount >= 0;
                return (
                  <div key={grp.type}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleGroup(grp.type)}
                      className="w-full flex items-center gap-3 px-5 py-3.5 hover:bg-[#FCFAF6] transition-colors text-left cursor-pointer"
                    >
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          positive ? 'bg-teal-50 text-teal-700' : 'bg-rose-50 text-rose-600'
                        }`}
                      >
                        {positive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-[#0F172A] truncate">{grp.label}</p>
                          <span className="px-2 py-0.5 rounded-full bg-[#F4F0E8] border border-slate-900/10 text-[11px] font-bold text-[#334155] tabular-nums">
                            {grp.items.length}건
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          최근 거래: {formatDate(grp.latestAt)}
                        </p>
                      </div>

                      <div className="text-right shrink-0 tabular-nums mr-1">
                        <p className={`text-sm font-extrabold ${positive ? 'text-teal-700' : 'text-rose-600'}`}>
                          {grp.totalAmount > 0 ? '+' : ''}
                          {grp.totalAmount.toLocaleString()} RAB
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {isOpen ? '접기' : '상세 펼치기'}
                        </p>
                      </div>

                      <ChevronDown
                        size={16}
                        aria-hidden="true"
                        className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#0F766E]' : ''
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div className="bg-[#FCFAF6] border-t border-slate-900/8 divide-y divide-slate-900/8">
                        {grp.items.map((tx) => (
                          <div key={tx.id} className="flex items-center justify-between gap-3 pl-14 pr-5 py-2.5 text-xs">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="font-semibold text-[#0F172A] truncate">{tx.description || grp.label}</p>
                                {tx.status === 'pending' && (
                                  <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                                    {t('status_pending')}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                                {formatDate(tx.createdAt instanceof Date ? tx.createdAt : new Date())}
                              </p>
                            </div>
                            <div className="text-right shrink-0 tabular-nums">
                              <p className={`font-extrabold ${tx.amount >= 0 ? 'text-teal-700' : 'text-rose-600'}`}>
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
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-slate-900/10">
              {filteredTransactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center gap-3 px-5 py-3.5 hover:bg-[#FCFAF6] transition-colors"
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      tx.status === 'pending'
                        ? 'bg-amber-50'
                        : isEarn(String(tx.type))
                        ? 'bg-teal-50'
                        : 'bg-rose-50'
                    }`}
                  >
                    {tx.status === 'pending' ? (
                      <Clock size={14} className="text-amber-600" aria-hidden="true" />
                    ) : isEarn(String(tx.type)) ? (
                      <TrendingUp size={14} className="text-teal-700" aria-hidden="true" />
                    ) : (
                      <TrendingDown size={14} className="text-rose-600" aria-hidden="true" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-[#0F172A] truncate">
                        {getTxLabel(String(tx.type))}
                      </p>
                      {tx.status === 'pending' && (
                        <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                          {t('status_pending')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#475569] mt-0.5 truncate">{tx.description}</p>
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
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4 overscroll-contain"
          onClick={() => setShowCashout(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-900/15 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-900/10 flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-[#0F172A]">수익 출금(정산) 신청</h2>
                <p className="text-xs text-[#475569] mt-0.5 tabular-nums">
                  출금 가능 수익: <strong className="text-[#0F766E]">{withdrawableRab.toLocaleString()} RAB</strong>
                  <span className="text-slate-400 ml-1.5">(충전 잔액 출금 불가)</span>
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
                  max={Math.max(MIN_CASHOUT_RAB, withdrawableRab)}
                  step={100}
                  value={cashoutRab}
                  onChange={(e) => setCashoutRab(Math.max(0, Number(e.target.value)))}
                  className="input-field font-bold tabular-nums"
                  required
                />
                <div className="mt-2 rounded-xl bg-[#F4F0E8]/80 border border-slate-900/10 p-3 text-xs space-y-1 tabular-nums">
                  <div className="flex justify-between text-[#475569]">
                    <span>정산 수수료 (5%)</span>
                    <span>-{computedFee.toLocaleString()} RAB</span>
                  </div>
                  <div className="flex justify-between font-bold text-[#0F172A]">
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
                  disabled={submittingCashout || withdrawableRab < MIN_CASHOUT_RAB}
                  className="btn-primary flex-1"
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
        <div className="fixed bottom-6 right-6 z-50 bg-white shadow-2xl rounded-2xl border border-slate-900/15 p-4 flex items-center gap-3 max-w-sm">
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
              toast.type === 'success' ? 'bg-teal-50 text-teal-700' : 'bg-rose-50 text-rose-600'
            }`}
          >
            {toast.type === 'success' ? <TrendingUp size={16} /> : <X size={16} />}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-[#0F172A] leading-snug">{toast.message}</p>
          </div>
          <button
            type="button"
            aria-label="알림 닫기"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-[#0F172A] p-1 rounded-full cursor-pointer"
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
        <div className="min-h-screen bg-[#F4F0E8] flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-teal-700 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <PointsPageContent />
    </Suspense>
  );
}
