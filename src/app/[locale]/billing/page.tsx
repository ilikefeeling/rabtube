'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useTranslations, useLocale } from 'next-intl';
import {
  ChevronLeft,
  ShoppingBag,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { usePoints } from '@/hooks/usePoints';
import { createRabPurchaseSession } from '@/lib/stripeService';

const fmt = (n: number) => n.toLocaleString();
const USD_PER_RAB = 0.01988;
const KRW_PER_USD = 1400;

/* RAB 구매 패키지 */
const RAB_PACKAGES = [
  { rab: 1000,  key: 'pkg_basic', highlight: false },
  { rab: 3000,  key: 'pkg_standard', highlight: false },
  { rab: 5000,  key: 'pkg_popular', highlight: true },
  { rab: 10000, key: 'pkg_bulk', highlight: false },
];

/* ── useSearchParams는 Suspense 내부 컴포넌트에서만 사용 ── */
function SearchParamsHandler({ onSuccess, onPurchase }: {
  onSuccess: () => void;
  onPurchase: (rab: string | null) => void;
}) {
  const searchParams = useSearchParams();
  useEffect(() => {
    if (searchParams.get('success')) onSuccess();
    if (searchParams.get('purchase') === 'success') onPurchase(searchParams.get('rab'));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  return null;
}

export default function BillingPage() {
  const t = useTranslations('Billing');
  const locale = useLocale();
  const isKo = locale !== 'en';
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { balance, refresh: refreshPoints } = usePoints();

  const [actionLoading, setActionLoading] = useState('');
  const [toast, setToast]               = useState('');

  useEffect(() => {
    if (!authLoading && !user) router.push('/auth/login');
  }, [user, authLoading, router]);

  // URL 파라미터 토스트는 SearchParamsHandler에서 처리

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const handleRabPurchase = async (rab: number) => {
    if (!user) return;
    setActionLoading(String(rab));
    try {
      const idToken = await user.getIdToken();
      const url = await createRabPurchaseSession(user.uid, rab, user.email ?? '', idToken);
      window.location.href = url;
    } catch (e: any) {
      showToast(`❌ ${e.message}`);
    } finally {
      setActionLoading('');
    }
  };

  if (authLoading) return (
    <div className="flex items-center justify-center min-h-screen bg-[#F4F0E8]">
      <div className="w-6 h-6 border-2 border-teal-700 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F0E8]">
      <Suspense fallback={null}>
        <SearchParamsHandler
          onSuccess={() => { showToast(t('toast_payment_success')); refreshPoints(); }}
          onPurchase={(rab) => { showToast(t('toast_payment_paid', { rab: rab ?? '' })); refreshPoints(); }}
        />
      </Suspense>
      {/* Toast */}
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-slate-800 text-white text-sm px-5 py-3 rounded-xl shadow-xl">
          {toast}
        </div>
      )}

      <main className="max-w-3xl mx-auto px-6 py-8">
        <Link href="/" className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 mb-6 transition-colors">
          <ChevronLeft size={14} />{t('back_to_feed')}
        </Link>

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-lg font-medium text-slate-800">{t('title')}</h1>
            <p className="text-xs text-slate-400 mt-0.5">{t('subtitle')}</p>
          </div>
          <div className="bg-amber-50 border border-amber-100 rounded-xl px-4 py-2.5 text-right">
            <p className="text-[10px] text-amber-600 font-medium uppercase tracking-wide">{t('my_rab')}</p>
            <p className="text-xl font-medium text-amber-700">{fmt(balance?.balance ?? 0)} <span className="text-xs font-bold">RAB</span></p>
          </div>
        </div>

        {/* Marketplace CTA */}
        <Link
          href="/marketplace"
          className="flex items-center gap-3 p-4 mb-6 bg-gradient-to-r from-teal-50 to-emerald-50 border border-teal-100 rounded-xl hover:from-teal-100 hover:to-emerald-100 transition-all group"
        >
          <div className="w-10 h-10 bg-teal-600 rounded-xl flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <ShoppingBag size={20} className="text-white" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-semibold text-teal-800">{t('market_title')}</p>
            <p className="text-xs text-teal-600 mt-0.5">{t('market_desc')}</p>
          </div>
          <ChevronLeft size={16} className="text-teal-400 rotate-180" />
        </Link>



        {/* ── RAB PURCHASE ── */}
        <div>
          <div>
            <p className="text-sm text-[#475569] mb-5">{t('recharge_desc')}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-6">
              {RAB_PACKAGES.map(pkg => {
                const isBusy = actionLoading === String(pkg.rab);
                const usdPrice = pkg.rab * USD_PER_RAB;
                const approxKrw = Math.round(usdPrice * KRW_PER_USD);
                return (
                  <button
                    key={pkg.rab}
                    type="button"
                    onClick={() => handleRabPurchase(pkg.rab)}
                    disabled={!!actionLoading}
                    className={`group text-left w-full rounded-2xl p-5 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex flex-col justify-between ${
                      pkg.highlight
                        ? 'bg-white/95 border-[1.5px] border-teal-600/50 shadow-[0_14px_34px_rgba(15,118,110,0.12)] hover:-translate-y-0.5 hover:border-teal-700 hover:shadow-[0_18px_40px_rgba(15,118,110,0.18)]'
                        : 'bg-white/88 border border-slate-900/10 shadow-[0_10px_28px_rgba(24,20,15,0.06)] hover:-translate-y-0.5 hover:border-teal-600/50 hover:bg-white hover:shadow-[0_16px_36px_rgba(15,118,110,0.12)]'
                    }`}
                  >
                    <div className="w-full">
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="tabular-nums">
                          <span className="text-lg font-extrabold text-[#0F172A]">
                            ${usdPrice.toFixed(2)}{' '}
                            <span className="text-[10px] text-[#64748B] font-semibold">USD</span>
                          </span>
                          {isKo && (
                            <p className="text-[11px] font-medium text-[#64748B] mt-0.5">
                              약 ₩{approxKrw.toLocaleString('ko-KR')}
                            </p>
                          )}
                        </div>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                            pkg.highlight
                              ? 'bg-[#0F766E] text-white'
                              : 'bg-teal-50 text-[#0F766E] border border-teal-700/15'
                          }`}
                        >
                          {pkg.highlight ? t('pkg_popular') : t(pkg.key)}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-1 mb-5 tabular-nums">
                        <span className="text-2xl font-black text-[#B45309]">{fmt(pkg.rab)}</span>
                        <span className="text-sm font-extrabold text-[#D97706]">RAB</span>
                      </div>
                    </div>
                    <span
                      className="w-full py-2.5 text-center text-sm font-bold text-white rounded-xl shadow-[0_8px_18px_rgba(15,118,110,0.22)] group-hover:brightness-105 transition-all block"
                      style={{ background: 'linear-gradient(135deg, #0F766E 0%, #0D9488 100%)' }}
                    >
                      {isBusy ? t('btn_charging') : t('btn_charge')}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="bg-white/75 border border-slate-900/10 rounded-xl p-4 text-xs text-[#475569] space-y-1">
              <p>{t('notice_1')}</p>
              <p>{t('notice_2')}</p>
              <p>{t('notice_3')}</p>
              {isKo && (
                <p className="text-[#64748B]">
                  • 원화(₩) 금액은 참고용 예상 환산액(1 USD ≈ ₩1,400 기준)이며 실제 결제 금액은 카드사 환율에 따라 달라질 수 있습니다
                </p>
              )}
            </div>
          </div>
        </div>


      </main>
    </div>
  );
}
