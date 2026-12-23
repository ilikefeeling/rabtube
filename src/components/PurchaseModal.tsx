'use client';

import { useState } from 'react';
import Link from 'next/link';
import { X, CreditCard, ShieldCheck } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useAuth } from '@/lib/AuthContext';
import { formatApproxUsd, formatKrw } from '@/lib/settlementService';

interface Props {
  itemType?: 'video' | 'product';
  itemId?: string;
  itemTitle?: string;
  priceKrw?: number;
  onClose: () => void;
  onSuccess?: () => void;
}

export default function PurchaseModal({
  itemType = 'video',
  itemId = '',
  itemTitle = '치과 임상 영상 열람권',
  priceKrw = 10000,
  onClose,
}: Props) {
  const { user } = useAuth();
  const locale = useLocale();
  const [agreed, setAgreed] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleCheckout = async () => {
    if (!user || !itemId) return;
    if (!agreed) {
      setErrorMsg('청약철회(환불) 제한 안내에 동의해 주세요.');
      return;
    }

    setIsProcessing(true);
    setErrorMsg('');
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          itemType,
          itemId,
          locale,
          withdrawalRestrictionAgreed: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || '결제 요청에 실패했습니다.');
      }
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      throw new Error('결제창 URL을 받지 못했습니다. PG 설정을 확인해 주세요.');
    } catch (e: any) {
      setErrorMsg(e?.message || '결제 요청 중 오류가 발생했습니다.');
      setIsProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-[#0F172A]/60 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
            <CreditCard size={16} className="text-teal-700" />
            원화(KRW) 건당 결제
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl bg-[#FBF8F3] border border-slate-900/10 p-4">
            <p className="text-xs font-semibold text-slate-500 mb-1">결제 항목</p>
            <p className="text-sm font-bold text-[#0F172A] line-clamp-2">{itemTitle}</p>
            <div className="mt-3 pt-3 border-t border-slate-900/10 flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">
                {locale === 'en' ? 'Total (KRW, VAT incl.)' : '총 결제 금액 (VAT 포함)'}
              </span>
              <div className="text-right">
                <span className="text-2xl font-black text-teal-700 tabular-nums">
                  {formatKrw(priceKrw)}
                </span>
                {locale === 'en' && (
                  <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                    {formatApproxUsd(priceKrw)} · International cards accepted
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-teal-50/70 border border-teal-700/15 p-3.5 text-xs text-slate-600 leading-relaxed flex items-start gap-2.5">
            <ShieldCheck size={16} className="text-teal-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#0F172A]">최초 1회 결제 후 영구 재시청 가능</p>
              <p className="mt-0.5">
                결제액에서 부가세·PG 수수료를 제외한 순매출의 <strong>70%</strong>가 업로더 치과의사에게 원화로 정산됩니다.
              </p>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer select-none p-3 rounded-xl border border-slate-200 hover:border-teal-600/40 transition-colors">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => {
                setAgreed(e.target.checked);
                if (e.target.checked) setErrorMsg('');
              }}
              className="mt-0.5 accent-teal-700 w-4 h-4 shrink-0"
            />
            <span className="leading-relaxed">
              <strong className="text-[#0F172A]">[필수] 디지털 콘텐츠 청약철회(환불) 제한 동의</strong>
              <br />
              전자상거래법 제17조에 따라 영상 열람(시청 개시) 이후에는 환불이 제한됨을 확인하였으며,{' '}
              <Link href={`/${locale}/terms`} target="_blank" className="underline text-teal-700 font-semibold">
                이용약관
              </Link>{' '}
              및{' '}
              <Link href={`/${locale}/settlement-policy`} target="_blank" className="underline text-teal-700 font-semibold">
                결제·정산 정책
              </Link>
              에 동의합니다.
            </span>
          </label>

          {errorMsg && (
            <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          <button
            type="button"
            onClick={handleCheckout}
            disabled={isProcessing || !agreed || !itemId}
            className="w-full bg-gradient-to-r from-[#0F766E] to-[#0D9488] hover:brightness-105 text-white font-bold text-sm py-3.5 rounded-xl disabled:opacity-45 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-teal-900/15"
          >
            {isProcessing ? (
              <>
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                안전 결제창으로 이동 중...
              </>
            ) : (
              `${formatKrw(priceKrw)} 원화 결제하기`
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
