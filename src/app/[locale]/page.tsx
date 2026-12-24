'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Film, Gift, ArrowUpRight, Plus } from 'lucide-react';
import VideoCard from '@/components/VideoCard';
import VideoPlayer from '@/components/VideoPlayer';
import LoginPromptModal from '@/components/LoginPromptModal';
import LandingV3Popup, { V3_POPUP_DISMISS_KEY } from '@/components/LandingV3Popup';
import { getCases, getCaseById } from '@/lib/firebaseService';
import { useAuth } from '@/lib/AuthContext';
import type { CaseVideo } from '@/types';
import { useTranslations } from 'next-intl';

const CATEGORIES = ['전체', '임플란트', '보철', '치주', '교정', '보존', '소아', '구강외과'] as const;

export default function HomePage() {
  const { user, loading: authLoading, isStudent } = useAuth();
  const router = useRouter();
  const [cases, setCases] = useState<CaseVideo[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('전체');
  const [loadingCases, setLoadingCases] = useState(true);
  const [selectedVideo, setSelectedVideo] = useState<CaseVideo | null>(null);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [showV3Popup, setShowV3Popup] = useState(false);
  const t = useTranslations('HomePage');
  const [mounted, setMounted] = useState(false);

  const getCatLabel = (key: string) => {
    switch (key) {
      case '전체': return t('cat_all');
      case '임플란트': return t('cat_implant');
      case '보철': return t('cat_prosthetics');
      case '치주': return t('cat_perio');
      case '교정': return t('cat_ortho');
      case '보존': return t('cat_cons');
      case '소아': return t('cat_pedo');
      case '구강외과': return t('cat_surgery');
      default: return key;
    }
  };

  useEffect(() => {
    setMounted(true);
  }, []);

  // 비로그인 첫 방문자(24시간 내 닫지 않은 경우) 또는 ?popup=v3 테스트 시 V3 에디토리얼 팝업 노출
  useEffect(() => {
    if (!mounted || authLoading) return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('popup') === 'v3') {
        setShowV3Popup(true);
        return;
      }
      if (user) {
        setShowV3Popup(false);
        return;
      }
      const dismissUntil = Number(localStorage.getItem(V3_POPUP_DISMISS_KEY) || '0');
      if (!dismissUntil || Date.now() > dismissUntil) {
        setShowV3Popup(true);
      }
    } catch {
      if (!user) setShowV3Popup(true);
    }
  }, [mounted, authLoading, user]);

  const handleDismissV3Today = () => {
    try {
      localStorage.setItem(V3_POPUP_DISMISS_KEY, String(Date.now() + 24 * 60 * 60 * 1000));
    } catch {}
    setShowV3Popup(false);
  };

  useEffect(() => {
    if (!mounted) return;
    loadCases(activeCategory);
  }, [activeCategory, mounted]);

  const loadCases = async (cat: string) => {
    setLoadingCases(true);
    try {
      const data = await getCases(cat === '전체' ? undefined : cat);
      setCases(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingCases(false);
    }
  };

  const syncCaseQuery = (caseId: string | null) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (caseId) {
      url.searchParams.set('case', caseId);
    } else {
      url.searchParams.delete('case');
    }
    const next = `${url.pathname}${url.search}${url.hash}`;
    if (caseId) {
      window.history.pushState({ caseId }, '', next);
    } else {
      window.history.replaceState(null, '', next);
    }
  };

  const visibleCases = isStudent ? cases.filter((c) => c.allowStudentAccess === true) : cases;

  useEffect(() => {
    if (!mounted || authLoading) return;
    const openFromUrl = async () => {
      const caseId = new URLSearchParams(window.location.search).get('case');
      if (!caseId) {
        setSelectedVideo(null);
        return;
      }
      if (!user) {
        setShowLoginPrompt(true);
        return;
      }
      const existing = visibleCases.find((c) => c.id === caseId);
      if (existing) {
        setSelectedVideo(existing);
        return;
      }
      try {
        const fetched = await getCaseById(caseId);
        if (fetched && (!isStudent || fetched.allowStudentAccess === true)) {
          setSelectedVideo(fetched);
        }
      } catch (e) {
        console.error(e);
      }
    };
    openFromUrl();
    window.addEventListener('popstate', openFromUrl);
    return () => window.removeEventListener('popstate', openFromUrl);
  }, [mounted, authLoading, user, cases, isStudent]);

  const handleVideoClick = (video: CaseVideo) => {
    if (!user) {
      setShowLoginPrompt(true);
    } else {
      setSelectedVideo(video);
      syncCaseQuery(video.id);
    }
  };

  const handleCloseVideo = () => {
    setSelectedVideo(null);
    syncCaseQuery(null);
  };

  if (!mounted || authLoading) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-56px)] bg-[#F4F0E8]">
        <div className="w-6 h-6 border-2 border-teal-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="bg-[#F4F0E8] flex flex-col min-h-full">
      {/* Editorial Daylight Banner for Visitors */}
      {!user && (
        <section className="editorial-linen text-[#0F172A] px-4 sm:px-6 py-5 border-b border-slate-900/10">
          <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0F766E]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0F766E]" aria-hidden="true" />
                <span>면허 인증 치과의사 전용 임상 영상 아카이브</span>
              </div>
              <h1 className="text-lg sm:text-xl font-extrabold tracking-[-0.02em] text-[#0F172A]">
                {t('banner_title')} <span className="text-[#0F766E]">RabTube</span>
              </h1>
              <p className="text-xs sm:text-sm text-[#475569]">{t('banner_desc')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href="/landing-v3.html#waitlist"
                className="btn-primary inline-flex items-center gap-1.5 !px-4 !py-2.5 text-xs sm:text-sm"
              >
                <Gift size={15} aria-hidden="true" />
                <span>AI 안경 무료 임대 지원</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => router.push('/auth/login')}
                className="btn-secondary !px-4 !py-2.5 text-xs sm:text-sm"
              >
                {t('banner_btn')}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Sticky Category Filter Bar */}
      <div className="bg-[#FCFAF6]/92 backdrop-blur-md sticky top-0 z-30 border-b border-slate-900/10">
        <div className="relative px-4 sm:px-6 py-2.5">
          <div
            role="tablist"
            aria-label="임상 과목 필터"
            className="flex items-center gap-2 overflow-x-auto scrollbar-hide pr-8 md:pr-0"
          >
            {CATEGORIES.map((cat) => {
              const isActive = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveCategory(cat)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-semibold transition-all cursor-pointer ${
                    isActive
                      ? 'text-white shadow-sm'
                      : 'bg-white/80 border border-slate-900/10 text-[#475569] hover:bg-white hover:text-[#0F172A]'
                  }`}
                  style={
                    isActive
                      ? { background: 'linear-gradient(135deg, #0F766E 0%, #0D9488 100%)' }
                      : undefined
                  }
                >
                  {getCatLabel(cat)}
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 bottom-0 w-10 bg-gradient-to-l from-[#FCFAF6] via-[#FCFAF6]/85 to-transparent md:hidden"
          />
        </div>
      </div>

      {/* 학생 열람 모드 안내 배너 */}
      {isStudent && (
        <div className="bg-amber-50/90 border-b border-amber-300/70 px-4 sm:px-6 py-2.5 text-xs text-amber-950">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold">
              치대·치전원 학생 열람 모드 — 업로더가 학생 공개를 허용한 교육용 임상 영상만 표시됩니다.
            </span>
            <span className="text-[11px] text-amber-800">
              유료 건당 결제 동일 · 업로드·정산·마켓플레이스 불가
            </span>
          </div>
        </div>
      )}

      {/* Main Clinical Case Feed Grid */}
      <main className="flex-1 px-4 sm:px-6 py-6 pb-14">
        {loadingCases ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-8">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-3 animate-pulse">
                <div className="aspect-video bg-slate-200/80 rounded-2xl" />
                <div className="flex gap-3 px-0.5">
                  <div className="w-9 h-9 bg-slate-200/80 rounded-full shrink-0" />
                  <div className="flex flex-col gap-2 w-full pt-1">
                    <div className="h-4 bg-slate-200/80 rounded-md w-11/12" />
                    <div className="h-3.5 bg-slate-200/70 rounded-md w-2/3" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : visibleCases.length === 0 ? (
          <div className="max-w-md mx-auto my-16 ceramic-surface rounded-2xl p-10 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#F4F0E8] text-[#0F766E] flex items-center justify-center mx-auto mb-4">
              <Film size={26} aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold text-[#0F172A]">
              {isStudent ? '현재 학생 공개 허용 영상이 없습니다' : t('empty_title')}
            </h2>
            <p className="text-xs sm:text-sm text-[#475569] mt-1.5 leading-relaxed">
              {isStudent
                ? '업로더가 치대·치전원 학생 공개를 허용한 교육용 임상 영상이 등록되면 이곳에 표시됩니다.'
                : t('empty_desc')}
            </p>
            {!isStudent && (
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    setShowLoginPrompt(true);
                  } else {
                    router.push('/upload');
                  }
                }}
                className="btn-primary mt-6 inline-flex items-center gap-1.5 !px-5 !py-2.5 text-sm"
              >
                <Plus size={15} aria-hidden="true" />
                <span>{t('btn_upload')}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-8">
            {visibleCases.map((v) => (
              <VideoCard key={v.id} video={v} onClick={handleVideoClick} />
            ))}
          </div>
        )}
      </main>

      {selectedVideo && (
        <VideoPlayer video={selectedVideo} onClose={handleCloseVideo} />
      )}

      {showLoginPrompt && (
        <LoginPromptModal onClose={() => setShowLoginPrompt(false)} />
      )}

      {showV3Popup && (
        <LandingV3Popup
          onClose={() => setShowV3Popup(false)}
          onDismissToday={handleDismissV3Today}
        />
      )}
    </div>
  );
}
