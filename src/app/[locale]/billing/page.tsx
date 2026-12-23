'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import {
  ChevronLeft,
  CreditCard,
  ExternalLink,
  CheckCircle2,
  Clock,
  RotateCcw,
  Wallet,
  ShoppingBag,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { formatKrw, getMyPayments } from '@/lib/settlementService';
import type { KrwPaymentRecord } from '@/types';

function PaymentReturnHandler({
  onConfirmed,
  onCancelled,
}: {
  onConfirmed: (msg: string) => void;
  onCancelled: (msg: string) => void;
}) {
  const searchParams = useSearchParams();
  const { user } = useAuth();

  useEffect(() => {
    const status = searchParams.get('payment');
    const orderId = searchParams.get('orderId');
    const sessionId = searchParams.get('session_id');
    const paymentKey = searchParams.get('paymentKey');

    if (status === 'cancelled') {
      onCancelled('결제가 취소되었습니다.');
      return;
    }

    if (status === 'success' && orderId && user) {
      (async () => {
        try {
          const idToken = await user.getIdToken();
          const res = await fetch('/api/payments/confirm', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              orderId,
              paymentKey: paymentKey || undefined,
              providerTxId: sessionId || undefined,
            }),
          });
          const data = await res.json();
          if (res.ok && data.confirmed) {
            onConfirmed('결제가 완료되었습니다. 열람권이 즉시 활성화되었습니다.');
          } else {
            onCancelled(data.error || '결제 승인 확인 중 오류가 발생했습니다.');
          }
        } catch {
          onCancelled('결제 승인 확인에 실패했습니다. 잠시 후 새로고침해 주세요.');
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, user]);

  return null;
}

export default function BillingPage() {
  const locale = useLocale();
  const isEn = locale === 'en';
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [payments, setPayments] = useState<KrwPaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace(`/${locale}/auth/login`);
    }
  }, [authLoading, user, router, locale]);

  const loadPayments = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const list = await getMyPayments(user.uid, 50);
      setPayments(list);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) loadPayments();
  }, [user, loadPayments]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4500);
  };

  if (authLoading || !user) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#F4F0E8]">
        <div className="w-6 h-6 border-2 border-teal-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const paidTotalKrw = payments
    .filter((p) => p.status === 'paid')
    .reduce((acc, p) => acc + p.grossKrw, 0);

  return (
    <div className="min-h-screen bg-[#F4F0E8]">
      <Suspense fallback={null}>
        <PaymentReturnHandler
          onConfirmed={(msg) => {
            showToast(msg);
            loadPayments();
          }}
          onCancelled={(msg) => showToast(msg)}
        />
      </Suspense>

      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-[#0F172A] text-white text-sm font-semibold px-5 py-3 rounded-xl shadow-xl">
          {toast}
        </div>
      )}

      <main className="max-w-3xl mx-auto px-5 py-8">
        <Link
          href={`/${locale}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#0F172A] mb-6 transition-colors"
        >
          <ChevronLeft size={14} />
          {isEn ? 'Back to Feed' : '피드로 돌아가기'}
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl font-extrabold text-[#0F172A]">
              {isEn ? 'KRW Payments & Receipts' : '결제 내역 · 영수증'}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {isEn
                ? 'Pay-per-case direct KRW checkout with zero prepaid recharge.'
                : '별도 선불 충전 없이 필요한 임상 영상·상품만 원화(KRW)로 바로 결제합니다.'}
            </p>
          </div>
          <div className="bg-white border border-slate-900/10 rounded-2xl px-4 py-3 text-right shadow-sm">
            <p className="text-[11px] font-bold text-slate-500">
              {isEn ? 'Total Paid (KRW)' : '누적 결제 금액'}
            </p>
            <p className="text-xl font-black text-teal-700 tabular-nums mt-0.5">
              {formatKrw(paidTotalKrw)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
          <Link
            href={`/${locale}/settlements`}
            className="flex items-center gap-3 p-4 bg-white border border-slate-900/10 rounded-2xl hover:border-teal-600/50 transition-all shadow-sm"
          >
            <div className="w-10 h-10 bg-teal-700/10 text-teal-700 rounded-xl flex items-center justify-center shrink-0">
              <Wallet size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#0F172A]">
                {isEn ? 'Creator Settlements (70%)' : '크리에이터 정산 관리 (70%)'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {isEn ? 'Check net sales & request KRW payout' : '내 영상 매출 확인 및 원화 정산 신청'}
              </p>
            </div>
          </Link>
          <Link
            href={`/${locale}/marketplace`}
            className="flex items-center gap-3 p-4 bg-white border border-slate-900/10 rounded-2xl hover:border-teal-600/50 transition-all shadow-sm"
          >
            <div className="w-10 h-10 bg-emerald-700/10 text-emerald-700 rounded-xl flex items-center justify-center shrink-0">
              <ShoppingBag size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#0F172A]">
                {isEn ? 'Dental Marketplace' : '치과 기자재 마켓플레이스'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {isEn ? 'Direct KRW checkout for clinic supplies' : '원화 직접결제로 치과 기자재 구매'}
              </p>
            </div>
          </Link>
        </div>

        <section className="bg-white border border-slate-900/10 rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <CreditCard size={16} className="text-teal-700" />
              {isEn ? 'Payment History' : '최근 원화 결제 내역'}
            </h2>
            <span className="text-xs font-semibold text-slate-400">{payments.length}건</span>
          </div>

          {loading ? (
            <div className="p-10 text-center text-xs text-slate-400">불러오는 중...</div>
          ) : payments.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-bold text-slate-600">아직 결제 내역이 없습니다.</p>
              <p className="text-xs text-slate-400 mt-1">
                피드에서 유료 임상 영상을 열람하거나 마켓플레이스에서 상품을 구매하면 이곳에 영수증이 기록됩니다.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {payments.map((p) => (
                <div key={p.id} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        {p.itemType === 'product' ? '마켓 구매' : '임상 영상'}
                      </span>
                      {p.status === 'paid' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700">
                          <CheckCircle2 size={12} /> 결제 완료
                        </span>
                      )}
                      {p.status === 'pending' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600">
                          <Clock size={12} /> 결제 대기
                        </span>
                      )}
                      {p.status === 'refunded' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600">
                          <RotateCcw size={12} /> 환불 완료
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-bold text-[#0F172A] mt-1 truncate">{p.itemTitle}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {p.createdAt.toLocaleDateString('ko-KR')} · {p.method || '카드 결제'} · PG: {p.provider.toUpperCase()}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-base font-black text-[#0F172A] tabular-nums">
                      {formatKrw(p.grossKrw)}
                    </p>
                    {p.receiptUrl && (
                      <a
                        href={p.receiptUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline mt-1"
                      >
                        영수증 <ExternalLink size={11} />
                      </a>
                    )}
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
