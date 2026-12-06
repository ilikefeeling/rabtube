'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Film, Gift, ArrowUpRight, Plus } from 'lucide-react';
import VideoCard from '@/components/VideoCard';
import VideoPlayer from '@/components/VideoPlayer';
import LoginPromptModal from '@/components/LoginPromptModal';
import { getCases } from '@/lib/firebaseService';
import { useAuth } from '@/lib/AuthContext';
import type { CaseVideo } from '@/types';
import { useTranslations } from 'next-intl';

const CATEGORIES = ['전체', '임플란트', '보철', '치주', '교정', '보존', '소아', '구강외과'] as const;

export default function HomePage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [cases, setCases] = useState<CaseVideo[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('전체');
  const [loadingCases, setLoadingCases] = useState(true);
  const [selectedVideo, setSelectedVideo] = useState<CaseVideo | null>(null);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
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

  const handleVideoClick = (video: CaseVideo) => {
    if (!user) {
      setShowLoginPrompt(true);
    } else {
      setSelectedVideo(video);
    }
  };

  if (!mounted || authLoading) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-56px)] bg-[#EDF2F7]">
        <div className="w-6 h-6 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="bg-[#EDF2F7] flex flex-col min-h-full">
      {/* Editorial Deep Navy Banner for Visitors (Single Bold Focal Point) */}
      {!user && (
        <section className="bg-[#0B1F3A] text-white px-4 sm:px-6 py-5 border-b border-slate-800">
          <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-teal-300">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400" aria-hidden="true" />
                <span>면허 인증 치과의사 전용 임상 영상 아카이브</span>
              </div>
              <h1 className="text-lg sm:text-xl font-extrabold tracking-[-0.02em] text-white">
                {t('banner_title')} <span className="text-teal-300">RabTube</span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-300">{t('banner_desc')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href="/landing.html?event=ai-glasses#waitlist"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0B1F3A] font-bold text-xs sm:text-sm transition-colors"
              >
                <Gift size={15} aria-hidden="true" />
                <span>AI 안경 무료 임대 지원</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => router.push('/auth/login')}
                className="px-4 py-2.5 bg-white hover:bg-slate-100 text-[#0B1F3A] rounded-xl font-bold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                {t('banner_btn')}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Sticky Category Filter Bar */}
      <div className="bg-white/95 backdrop-blur-sm sticky top-0 z-30 border-b-2 border-[#CBD5E1]">
        <div className="px-4 sm:px-6 py-2.5">
          <div
            role="tablist"
            aria-label="임상 과목 필터"
            className="flex items-center gap-2 overflow-x-auto scrollbar-hide"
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
                  className={`shrink-0 px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#0B1F3A] text-white'
                      : 'bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0] hover:text-[#0B1F3A]'
                  }`}
                >
                  {getCatLabel(cat)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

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
        ) : cases.length === 0 ? (
          <div className="max-w-md mx-auto my-16 bg-white border border-[#E5EAF0] rounded-2xl p-10 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#EEF3F8] text-[#0B1F3A] flex items-center justify-center mx-auto mb-4">
              <Film size={26} aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold text-[#0B1F3A]">{t('empty_title')}</h2>
            <p className="text-xs sm:text-sm text-[#516178] mt-1.5 leading-relaxed">
              {t('empty_desc')}
            </p>
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  setShowLoginPrompt(true);
                } else {
                  router.push('/upload');
                }
              }}
              className="mt-6 inline-flex items-center gap-1.5 bg-[#0B1F3A] hover:bg-[#132E52] text-white px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors cursor-pointer"
            >
              <Plus size={15} aria-hidden="true" />
              <span>{t('btn_upload')}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-8">
            {cases.map((v) => (
              <VideoCard key={v.id} video={v} onClick={handleVideoClick} />
            ))}
          </div>
        )}
      </main>

      {selectedVideo && (
        <VideoPlayer video={selectedVideo} onClose={() => setSelectedVideo(null)} />
      )}

      {showLoginPrompt && (
        <LoginPromptModal onClose={() => setShowLoginPrompt(false)} />
      )}
    </div>
  );
}
