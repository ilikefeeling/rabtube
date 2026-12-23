'use client';

import { Film, Heart, Play } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { ko, enUS } from 'date-fns/locale';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { formatKrwWithUsdHint, getCasePriceKrw } from '@/lib/settlementService';
import type { CaseVideo } from '@/types';

const CAT_STYLES: Record<string, string> = {
  임플란트: 'bg-teal-50/95 text-teal-800 border-teal-200/80',
  보철: 'bg-sky-50/95 text-sky-800 border-sky-200/80',
  치주: 'bg-amber-50/95 text-amber-800 border-amber-200/80',
  교정: 'bg-indigo-50/95 text-indigo-800 border-indigo-200/80',
  보존: 'bg-emerald-50/95 text-emerald-800 border-emerald-200/80',
  소아: 'bg-rose-50/95 text-rose-800 border-rose-200/80',
  구강외과: 'bg-slate-100/95 text-slate-800 border-slate-200/80',
};

const BG_COLORS = ['#0B1F3A', '#122B4A', '#10313A', '#1B2A41', '#14263D', '#0F2933'];

const CAT_KEYS: Record<string, string> = {
  전체: 'cat_all',
  임플란트: 'cat_implant',
  보철: 'cat_prosthetics',
  치주: 'cat_perio',
  교정: 'cat_ortho',
  보존: 'cat_cons',
  소아: 'cat_pedo',
  구강외과: 'cat_surgery',
};

interface Props {
  video: CaseVideo;
  onClick: (v: CaseVideo) => void;
}

export default function VideoCard({ video, onClick }: Props) {
  const locale = useLocale();
  const t = useTranslations('VideoCard');
  const tHome = useTranslations('HomePage');
  const catStyle = CAT_STYLES[video.category] ?? 'bg-white/95 text-slate-700 border-slate-200';
  const bgColor = BG_COLORS[video.id.charCodeAt(0) % BG_COLORS.length];
  const likeCount = video.likes?.length ?? 0;
  const priceKrw = getCasePriceKrw(video);

  const fmtDuration = (s: number) => {
    const total = Math.floor(s);
    const m = Math.floor(total / 60);
    const sec = total % 60;
    return `${m}:${String(sec).padStart(2, '0')}`;
  };

  const avatarLetter = (() => {
    const firstChar = video.userProfile.name.charAt(0);
    if (locale === 'en' && /[가-힣]/.test(firstChar)) {
      const romanMap: Record<string, string> = {
        김: 'K', 이: 'L', 박: 'P', 최: 'C', 정: 'J', 강: 'K', 조: 'C', 윤: 'Y', 장: 'J', 임: 'L',
        한: 'H', 오: 'O', 서: 'S', 신: 'S', 권: 'K', 황: 'H', 안: 'A', 송: 'S', 전: 'J', 홍: 'H',
        유: 'Y', 고: 'K', 문: 'M', 양: 'Y', 손: 'S', 배: 'B', 백: 'B', 허: 'H', 남: 'N', 심: 'S',
        노: 'N', 하: 'H', 곽: 'K', 성: 'S', 차: 'C', 주: 'J', 우: 'W', 구: 'K', 나: 'N', 민: 'M',
        진: 'J', 지: 'J', 엄: 'U', 채: 'C', 원: 'W', 천: 'C', 방: 'B', 공: 'G', 현: 'H', 함: 'H',
        변: 'B', 염: 'Y', 여: 'Y', 추: 'C', 도: 'D', 소: 'S', 석: 'S', 선: 'S', 설: 'S', 마: 'M',
        길: 'G', 연: 'Y', 위: 'W', 표: 'P', 명: 'M', 기: 'K', 반: 'B', 왕: 'W', 금: 'G', 옥: 'O',
        육: 'Y', 인: 'I', 맹: 'M', 제: 'J', 모: 'M', 탁: 'T', 국: 'K', 어: 'E', 은: 'E', 편: 'P',
        용: 'Y',
      };
      return romanMap[firstChar] || 'U';
    }
    return firstChar.toUpperCase();
  })();

  const displayTitle = (() => {
    if (locale === 'en') {
      if (video.title.includes('썸네일 자막 위치 때문에')) return 'Thumbnail Subtitle Positioning Guide';
      if (video.title.includes('E2E 테스트')) return 'E2E Test Case Video';
    }
    return video.title;
  })();

  const displayDocName = (() => {
    let docName = video.userProfile.name;
    if (locale === 'en') {
      const nameMap: Record<string, string> = {
        신현구: 'Hyun-gu Shin',
        홍원장: 'Hong',
      };
      docName = nameMap[docName] || docName;
    }
    return t('doctor', { name: docName });
  })();

  return (
    <button
      type="button"
      onClick={() => onClick(video)}
      className="flex flex-col text-left cursor-pointer group bg-white border-2 border-[#94A3B8] hover:border-[#0B1F3A] rounded-2xl p-2.5 shadow-[0_2px_6px_rgba(11,31,58,0.06)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#EDF2F7]"
    >
      {/* Thumbnail — Unobstructed at rest, subtle reveal on hover */}
      <div
        className="relative w-full aspect-video rounded-xl overflow-hidden border border-[#CBD5E1]"
        style={{ background: bgColor }}
      >
        {video.thumbnailUrl ? (
          <Image
            src={video.thumbnailUrl}
            alt={displayTitle}
            fill
            className="object-cover group-hover:scale-[1.03] transition-transform duration-300"
            sizes="(max-width:768px) 100vw, (max-width:1200px) 50vw, 25vw"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-500">
            <Film size={28} aria-hidden="true" />
          </div>
        )}

        {/* Hover-only play affordance */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[#0B1F3A]/25 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-200 flex items-center justify-center"
        >
          <div className="w-11 h-11 bg-white/95 rounded-full flex items-center justify-center shadow-lg">
            <Play size={17} className="text-[#0B1F3A] ml-0.5" fill="currentColor" />
          </div>
        </div>

        {/* Category badge (top-left) */}
        <span
          className={`absolute top-2.5 left-2.5 text-[11px] font-semibold px-2 py-0.5 rounded-md border backdrop-blur-sm ${catStyle}`}
        >
          {CAT_KEYS[video.category] ? tHome(CAT_KEYS[video.category]) : video.category}
        </span>

        {/* Price badge (top-right, KRW + /en approx USD hint) */}
        {priceKrw > 0 ? (
          <span className="absolute top-2.5 right-2.5 inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#0B1F3A]/85 backdrop-blur-sm border border-teal-300/35 text-teal-200 text-[11px] font-bold tabular-nums">
            <span>{formatKrwWithUsdHint(priceKrw, locale)}</span>
          </span>
        ) : (
          <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-white/90 backdrop-blur-sm border border-slate-200/80 text-teal-800 text-[11px] font-bold">
            {locale === 'en' ? 'Free' : '무료'}
          </span>
        )}

        {/* Duration (bottom-right) */}
        {video.duration > 0 && (
          <span className="absolute bottom-2.5 right-2.5 bg-[#0B1F3A]/85 text-white text-[11px] px-1.5 py-0.5 rounded-md font-semibold tabular-nums">
            {fmtDuration(video.duration)}
          </span>
        )}
      </div>

      {/* Metadata Body */}
      <div className="flex gap-3 mt-3 items-start px-0.5 w-full min-w-0">
        <div
          aria-hidden="true"
          className="w-9 h-9 rounded-full bg-[#0B1F3A] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5"
        >
          {avatarLetter}
        </div>

        <div className="flex flex-col min-w-0 flex-1">
          <h3
            className="text-[14.5px] font-bold text-[#0B1F3A] leading-snug line-clamp-2 group-hover:text-teal-700 transition-colors"
            title={displayTitle}
          >
            {displayTitle}
          </h3>

          <div className="text-xs text-[#516178] flex flex-col gap-0.5 mt-1">
            <span className="font-medium text-[#334155] truncate">{displayDocName}</span>
            <div className="flex items-center gap-1.5 text-[11.5px] text-slate-500 truncate tabular-nums">
              <span>{t('views', { count: video.views })}</span>
              <span aria-hidden="true">·</span>
              <span>
                {formatDistanceToNow(
                  video.createdAt instanceof Date ? video.createdAt : new Date(),
                  { addSuffix: true, locale: locale === 'en' ? enUS : ko }
                )}
              </span>
            </div>

            <div className="flex items-center gap-2 mt-1.5 min-h-[20px]">
              {video.toothNumber && video.toothNumber.trim() && (
                <span className="bg-white border border-[#E5EAF0] text-[#334155] px-2 py-0.5 rounded-md text-[11px] font-semibold truncate max-w-[130px]">
                  {video.toothNumber}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[11.5px] text-slate-500 ml-auto tabular-nums">
                <Heart
                  size={12}
                  className={likeCount > 0 ? 'text-rose-500 fill-rose-500' : 'text-slate-400'}
                  aria-hidden="true"
                />
                <span>{likeCount}</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </button>
  );
}
