'use client';

import { useEffect } from 'react';
import Image from 'next/image';
import { useLocale } from 'next-intl';
import { X, Volume2, ArrowUpRight, Glasses } from 'lucide-react';

export const V3_POPUP_DISMISS_KEY = 'rabtube_v3_popup_dismiss_until';

interface LandingV3PopupProps {
  onClose: () => void;
  onDismissToday: () => void;
}

export default function LandingV3Popup({ onClose, onDismissToday }: LandingV3PopupProps) {
  const locale = useLocale();
  const isEn = locale === 'en';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="v3-popup-title"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/55 backdrop-blur-[3px] p-4 overscroll-contain"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[440px] rounded-[24px] overflow-hidden editorial-linen border border-slate-900/15 shadow-[0_30px_80px_rgba(15,23,42,0.35)]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={isEn ? 'Close popup' : '팝업 닫기'}
          className="absolute top-3.5 right-3.5 z-20 w-8 h-8 rounded-full bg-white/85 hover:bg-white border border-slate-900/12 text-[#0F172A] flex items-center justify-center shadow-sm transition-colors cursor-pointer"
        >
          <X size={16} aria-hidden="true" />
        </button>

        <div className="p-3.5 pb-0">
          <div className="relative h-36 sm:h-40 w-full rounded-2xl overflow-hidden bg-white p-1.5 border border-slate-900/10 shadow-sm">
            <div className="relative w-full h-full rounded-xl overflow-hidden">
              <Image
                src="/images/promo-ai-glasses.jpg"
                alt={isEn ? 'First-person clinical dental AI smart glasses' : '1인칭 치과 진료 촬영 AI 스마트 안경'}
                fill
                priority
                className="object-cover"
                sizes="420px"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-slate-950/10 to-transparent" />
              <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold bg-[#0F766E]/90 px-2.5 py-1 rounded-full">
                  <Glasses size={12} aria-hidden="true" />
                  <span>
                    {isEn ? 'Founding Artists · Free AI Glasses' : '창립 아티스트 · AI 안경 무료 임대'}
                  </span>
                </span>
                <span className="text-[11px] font-bold text-white/90">
                  {isEn ? '₩0 Upload' : '업로드 ₩0'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 pt-4 pb-5 space-y-3.5">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#C81E1E] tracking-wide mb-1.5">
              <span className="w-4 h-[1.5px] bg-[#C81E1E]" aria-hidden="true" />
              <span>{isEn ? 'A Question for Clinicians' : '치과의사에게 묻습니다'}</span>
            </p>
            <h2
              id="v3-popup-title"
              className="text-[32px] sm:text-[36px] leading-[0.98] tracking-[-0.02em] text-[#0F172A]"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              Stop laboring.
              <br />
              <span className="text-[#0F766E]">Start arting, Doc.</span>
            </h2>
            <p className="mt-2.5 text-[14px] sm:text-[15px] font-extrabold text-[#0F172A] leading-snug">
              {isEn ? (
                <>
                  Turn every clinical procedure into{' '}
                  <span className="text-[#0F766E]">lasting royalty income</span>.
                </>
              ) : (
                <>
                  체어 옆 <span className="text-[#C81E1E]">고임금 일용직</span>, 언제까지 하실 겁니까?
                </>
              )}
            </p>
          </div>

          <div className="rounded-2xl bg-white/85 backdrop-blur-sm border border-slate-900/10 px-4 py-3 shadow-sm flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold text-[#64748B]">
                {isEn ? 'Procedure only' : '수술만 하고 끝내면'}
              </p>
              <p className="text-sm sm:text-base font-extrabold text-slate-600">
                {isEn ? 'Ends in 1 visit' : '1회 진료로 종료'}
              </p>
            </div>
            <span className="text-lg font-black text-[#0F766E] shrink-0" aria-hidden="true">→</span>
            <div className="text-right">
              <p className="text-[11px] font-bold text-[#0F766E]">
                {isEn ? 'Publish on RabTube' : '수술 영상 등록 시'}
              </p>
              <p className="text-sm sm:text-base font-black text-[#0F766E]">
                {isEn ? 'Lifetime Royalties' : '평생 저작권 수익'}
              </p>
            </div>
          </div>

          <div className="space-y-2 pt-0.5">
            <a
              href="/promo-video-v3.html"
              className="btn-primary w-full flex items-center justify-center gap-2 !py-3 text-sm font-extrabold"
            >
              <Volume2 size={16} aria-hidden="true" />
              <span>{isEn ? 'Watch 55-Sec Story Film' : '55초 낭독 영상 먼저 듣기'}</span>
            </a>
            <a
              href="/landing-v3.html#waitlist"
              className="btn-secondary w-full flex items-center justify-center gap-1.5 !py-2.5 text-xs sm:text-sm font-bold"
            >
              <span>{isEn ? 'Apply as Founding Artist' : '자세히 보고 1세대 지원하기'}</span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </div>

          <div className="pt-2 border-t border-slate-900/10 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={onDismissToday}
              className="text-[#475569] hover:text-[#0F172A] font-medium cursor-pointer"
            >
              {isEn ? 'Hide for 24 hours' : '오늘 하루 보지 않기'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-[#0F172A] hover:text-[#0F766E] font-bold cursor-pointer"
            >
              {isEn ? 'Close' : '닫기'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
