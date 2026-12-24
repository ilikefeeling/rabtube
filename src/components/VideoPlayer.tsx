'use client';

import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import {
  X,
  Heart,
  Eye,
  AlertCircle,
  Bookmark,
  Repeat,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Subtitles,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Keyboard,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/lib/AuthContext';
import {
  toggleLike,
  incrementViews,
  incrementCompletions,
  getCreatorSubscriptionState,
  toggleCreatorSubscription,
} from '@/lib/firebaseService';
import { resolvePlayableVideoUrl } from '@/lib/videoStorageProvider';
import { formatTimeSec } from '@/lib/videoGate';
import { parseVtt, getActiveCueText } from '@/lib/vttUtils';
import { formatKrw, getCasePriceKrw } from '@/lib/settlementService';
import { maskEmailForWatermark } from '@/lib/dentalSchoolDomains';
import PurchaseModal from '@/components/PurchaseModal';
import type { CaseVideo } from '@/types';

const CAT_STYLES: Record<string, string> = {
  임플란트: 'bg-teal-50 text-teal-700',
  보철:     'bg-blue-50 text-blue-700',
  치주:     'bg-amber-50 text-amber-700',
  교정:     'bg-violet-50 text-violet-700',
  보존:     'bg-emerald-50 text-emerald-700',
  소아:     'bg-pink-50 text-pink-700',
  구강외과:  'bg-red-50 text-red-700',
};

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

const WATERMARK_POSITIONS = [
  'top-4 left-4',
  'top-4 right-14',
  'bottom-16 right-4',
  'bottom-16 left-4',
] as const;

const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const ZOOM_LEVELS = [1, 1.5, 2, 3] as const;

type SubtitleMode = 'off' | 'ko' | 'en' | 'both';

interface Props {
  video: CaseVideo;
  onClose: () => void;
}

export default function VideoPlayer({ video, onClose }: Props) {
  const t = useTranslations('VideoPlayer');
  const tHome = useTranslations('HomePage');
  const locale = useLocale();
  const { user, profile, isStudent } = useAuth();
  const [accessStamp] = useState(() =>
    new Date().toLocaleString('ko-KR', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  );

  const [likes, setLikes] = useState<string[]>(video.likes ?? []);
  const liked = user ? likes.includes(user.uid) : false;
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [subscriberCount, setSubscriberCount] = useState<number>(0);
  const [subBusy, setSubBusy] = useState(false);
  const isOwnVideo = Boolean(user && user.uid === video.userId);

  const [isLoading, setIsLoading] = useState(true);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [requiresPayment, setRequiresPayment] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [paywallPriceKrw, setPaywallPriceKrw] = useState<number>(() => getCasePriceKrw(video));
  const [resolvedSrc, setResolvedSrc] = useState<string>('');
  const [wmPosIdx, setWmPosIdx] = useState(0);

  // 학습 특화 컨트롤 State
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [mediaDuration, setMediaDuration] = useState<number>(video.duration || 0);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);

  // Zoom & Pan State (GPU 가속, 워터마크/자막은 뷰포트 고정)
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  // 한/영 자막 State
  const koCues = useMemo(() => parseVtt(video.subtitles?.ko), [video.subtitles?.ko]);
  const enCues = useMemo(() => parseVtt(video.subtitles?.en), [video.subtitles?.en]);
  const hasKoSub = koCues.length > 0;
  const hasEnSub = enCues.length > 0;
  const hasAnySub = hasKoSub || hasEnSub;

  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>(() => {
    if (locale === 'en') {
      if (hasEnSub) return 'en';
      if (hasKoSub) return 'ko';
      return 'off';
    }
    if (hasKoSub) return 'ko';
    if (hasEnSub) return 'en';
    return 'off';
  });
  const [showShortcuts, setShowShortcuts] = useState(false);

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const viewTracked = useRef(false);
  const completionTracked = useRef(false);

  // 모든 임상 영상(Firebase Storage + Cloudflare R2 공통)에 대해 서버 결제·열람권 검증 후 재생 URL 해석
  useEffect(() => {
    let active = true;

    setResolvedSrc('');
    setIsLoading(true);
    setVideoError(null);
    setRequiresPayment(false);
    (async () => {
      try {
        const idToken = await user?.getIdToken().catch(() => undefined);
        const effectivePriceKrw = getCasePriceKrw(video);
        if (active) setPaywallPriceKrw(effectivePriceKrw);

        if (!user) {
          throw new Error(`치과의사 면허 승인 로그인 후 시청할 수 있습니다. (${formatKrw(effectivePriceKrw)})`);
        }
        if (user.uid !== video.userId) {
          if (!idToken) {
            throw new Error('영상을 시청하려면 로그인이 필요합니다.');
          }
          const unlockRes = await fetch('/api/video/unlock', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ caseId: video.id }),
          });
          const unlockData = await unlockRes.json().catch(() => ({}));
          if (unlockRes.status === 402 && unlockData.requiresPayment) {
            if (active) {
              setPaywallPriceKrw(Number(unlockData.priceKrw || effectivePriceKrw));
              setRequiresPayment(true);
              setIsLoading(false);
            }
            return;
          }
          if (!unlockRes.ok) {
            throw new Error(unlockData.error || '영상 열람권 확인에 실패했습니다.');
          }
        }

        const playUrl = await resolvePlayableVideoUrl(video, idToken);
        if (active) setResolvedSrc(playUrl);
      } catch (err: any) {
        if (active) {
          setIsLoading(false);
          setVideoError(err?.message || t('err_playback'));
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [video, user, t]);

  // 동적 반투명 워터마크 위치 주기적 이동 (무단 녹화 유출 억제, $0)
  useEffect(() => {
    const timer = setInterval(() => {
      setWmPosIdx((idx) => (idx + 1) % WATERMARK_POSITIONS.length);
    }, 25000);
    return () => clearInterval(timer);
  }, []);

  // 조회수 증가 (시청료 결제는 위 /api/video/unlock 서버 API에서 선행 처리)
  useEffect(() => {
    if (viewTracked.current) return;
    viewTracked.current = true;
    incrementViews(video.id).catch(() => {});
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [video.id]);

  // 배속 반영
  useEffect(() => {
    if (videoElRef.current) {
      videoElRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, resolvedSrc]);

  const watermarkText = isStudent
    ? `STUDENT · ${maskEmailForWatermark(profile?.studentEmail || user?.email)} · ${accessStamp}`
    : profile?.licenseNumber
      ? `RabTube · 면허 ${profile.licenseNumber} · ${profile.name || ''}`
      : user?.email
        ? `RabTube · ${user.email}`
        : 'RabTube · Clinical Learning';

  const handleStepTime = useCallback((deltaSec: number, pauseForFrame = false) => {
    const el = videoElRef.current;
    if (!el) return;
    if (pauseForFrame && !el.paused) el.pause();
    const maxT = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : mediaDuration;
    el.currentTime = Math.max(0, Math.min(maxT || 0, el.currentTime + deltaSec));
    setCurrentTime(el.currentTime);
  }, [mediaDuration]);

  const handleSetLoopA = useCallback(() => {
    const el = videoElRef.current;
    if (!el) return;
    const tNow = Number(el.currentTime.toFixed(2));
    setLoopA(tNow);
    if (loopB !== null && loopB <= tNow + 0.3) {
      setLoopB(null);
    }
  }, [loopB]);

  const handleSetLoopB = useCallback(() => {
    const el = videoElRef.current;
    if (!el) return;
    const tNow = Number(el.currentTime.toFixed(2));
    if (loopA === null) {
      setLoopA(Math.max(0, Number((tNow - 10).toFixed(2))));
    }
    if (loopA === null || tNow > loopA + 0.3) {
      setLoopB(tNow);
      if (loopA !== null) el.currentTime = loopA;
    }
  }, [loopA]);

  const handleClearLoop = useCallback(() => {
    setLoopA(null);
    setLoopB(null);
  }, []);

  const handleJumpChapter = (timeSec: number) => {
    const el = videoElRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, timeSec);
    setCurrentTime(timeSec);
    el.play().catch(() => {});
  };

  const handleLoopChapter = (idx: number) => {
    const chapters = video.chapters ?? [];
    const cur = chapters[idx];
    if (!cur) return;
    const next = chapters[idx + 1];
    const endSec = next ? next.timeSec : mediaDuration || video.duration || cur.timeSec + 30;
    setLoopA(cur.timeSec);
    setLoopB(Math.max(cur.timeSec + 1, endSec));
    handleJumpChapter(cur.timeSec);
  };

  const handleZoomChange = (nextZoom: number) => {
    const clamped = Math.max(1, Math.min(3, nextZoom));
    setZoom(clamped);
    if (clamped === 1) {
      setPan({ x: 0, y: 0 });
    }
  };

  // Zoom 상태 드래그 팬(Pan)
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    // 하단 기본 컨트롤 영역 클릭 시 드래그 가로채기 방지
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientY > rect.bottom - 52) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || zoom <= 1) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const maxOffset = ((zoom - 1) / zoom) * 260;
    setPan({
      x: Math.max(-maxOffset, Math.min(maxOffset, dragRef.current.origX + dx)),
      y: Math.max(-maxOffset, Math.min(maxOffset, dragRef.current.origY + dy)),
    });
  };

  const handleViewportPointerUp = () => {
    dragRef.current = null;
  };

  // 키보드 학습 단축키
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === ' ') {
        e.preventDefault();
        const el = videoElRef.current;
        if (el) {
          if (el.paused) el.play().catch(() => {});
          else el.pause();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepTime(-5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepTime(5);
      } else if (e.key === ',') {
        e.preventDefault();
        handleStepTime(-1 / 30, true);
      } else if (e.key === '.') {
        e.preventDefault();
        handleStepTime(1 / 30, true);
      } else if (e.key === '[') {
        handleSetLoopA();
      } else if (e.key === ']') {
        handleSetLoopB();
      } else if (e.key.toLowerCase() === 'r') {
        handleClearLoop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, handleStepTime, handleSetLoopA, handleSetLoopB, handleClearLoop]);

  const handleTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const el = e.currentTarget;
    const now = el.currentTime;
    setCurrentTime(now);

    // A-B 구간 자동 루프
    if (loopA !== null && loopB !== null && loopB > loopA + 0.2 && now >= loopB) {
      el.currentTime = loopA;
      setCurrentTime(loopA);
      return;
    }

    // 시청 완료율 80% 도달 시 1회 기록 (품질 보너스 산정 데이터)
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : mediaDuration;
    if (!completionTracked.current && dur >= 5 && now / dur >= 0.8) {
      completionTracked.current = true;
      incrementCompletions(video.id).catch(() => {});
    }
  };

  // 현재 활성 챕터 계산
  const activeChapterIdx = useMemo(() => {
    const list = video.chapters ?? [];
    let idx = -1;
    for (let i = 0; i < list.length; i++) {
      if (currentTime >= list[i].timeSec - 0.5) idx = i;
    }
    return idx;
  }, [video.chapters, currentTime]);

  // 현재 활성 자막 텍스트
  const activeKoText = useMemo(
    () => (subtitleMode === 'ko' || subtitleMode === 'both' ? getActiveCueText(koCues, currentTime) : ''),
    [subtitleMode, koCues, currentTime]
  );
  const activeEnText = useMemo(
    () => (subtitleMode === 'en' || subtitleMode === 'both' ? getActiveCueText(enCues, currentTime) : ''),
    [subtitleMode, enCues, currentTime]
  );

  useEffect(() => {
    let active = true;
    if (!user || !video.userId) return;
    getCreatorSubscriptionState(user.uid, video.userId)
      .then((res) => {
        if (!active) return;
        setIsSubscribed(res.isSubscribed);
        setSubscriberCount(res.subscriberCount);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, video.userId]);

  const handleLike = async () => {
    if (!user) return;
    const prevLikes = likes;
    const newLikes = liked ? likes.filter((id) => id !== user.uid) : [...likes, user.uid];
    setLikes(newLikes);
    try {
      await toggleLike(video.id, user.uid, liked, video.userId);
    } catch {
      setLikes(prevLikes);
    }
  };

  const handleSubscribe = async () => {
    if (!user || isOwnVideo || subBusy) return;
    const prevSub = isSubscribed;
    const prevCount = subscriberCount;
    setSubBusy(true);
    setIsSubscribed(!prevSub);
    setSubscriberCount(Math.max(0, prevCount + (prevSub ? -1 : 1)));
    try {
      const next = await toggleCreatorSubscription(
        user.uid,
        video.userId,
        prevSub,
        video.userProfile.name,
        video.userProfile.hospital
      );
      setIsSubscribed(next);
    } catch {
      setIsSubscribed(prevSub);
      setSubscriberCount(prevCount);
    } finally {
      setSubBusy(false);
    }
  };

  const catStyle = CAT_STYLES[video.category] ?? 'bg-slate-50 text-slate-600';
  const isLoopActive = loopA !== null && loopB !== null && loopB > loopA;

  return (
    <div
      className="fixed inset-0 bg-black/80 z-50 overflow-y-auto"
      onClick={onClose}
    >
      <div className="min-h-full flex items-start sm:items-center justify-center p-2 pt-10 sm:p-4">
        <div
          className="bg-white rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl relative"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Video Viewport */}
          <div
            onPointerDown={handleViewportPointerDown}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={handleViewportPointerUp}
            onPointerLeave={handleViewportPointerUp}
            className={`relative bg-[#0d2137] w-full flex items-center justify-center overflow-hidden ${
              zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
            style={{ minHeight: '32vh' }}
          >
            {isLoading && !videoError && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0d2137]/80">
                <div className="w-10 h-10 border-4 border-teal-500 border-t-transparent rounded-full animate-spin" />
              </div>
            )}

            {/* Blurred Background for Vertical Videos */}
            {video.thumbnailUrl && (
              <div
                className="absolute inset-0 z-0 opacity-50 blur-xl scale-110"
                style={{
                  backgroundImage: `url(${video.thumbnailUrl})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              />
            )}

            {requiresPayment ? (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#0F172A]/85 backdrop-blur-sm text-white p-6 text-center">
                <p className="text-xs font-bold uppercase tracking-widest text-teal-300 mb-2">
                  유료 임상 케이스 · 원화 건당 결제
                </p>
                <p className="text-lg font-extrabold max-w-md line-clamp-2">{video.title}</p>
                <p className="text-3xl font-black text-teal-300 tabular-nums mt-3">
                  {formatKrw(paywallPriceKrw)}
                </p>
                <p className="text-xs text-slate-300 mt-1.5">
                  VAT 포함 · 1회 결제 후 영구 재시청 가능
                </p>
                <button
                  type="button"
                  onClick={() => setShowCheckoutModal(true)}
                  className="mt-5 px-6 py-3 rounded-xl bg-gradient-to-r from-[#0F766E] to-[#0D9488] hover:brightness-110 text-white font-bold text-sm shadow-lg cursor-pointer transition-all"
                >
                  {formatKrw(paywallPriceKrw)} 결제하고 바로 시청하기
                </button>
              </div>
            ) : videoError ? (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#0d2137] text-white p-6 text-center">
                <AlertCircle size={32} className="text-red-400 mb-3" />
                <p className="font-medium">{t('err_load_title')}</p>
                <p className="text-sm text-slate-300 mt-1">{videoError}</p>
              </div>
            ) : resolvedSrc ? (
              <>
                <div
                  className="relative z-10 w-full flex items-center justify-center transition-transform duration-150 will-change-transform"
                  style={{
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    transformOrigin: 'center center',
                  }}
                >
                  <video
                    ref={videoElRef}
                    src={resolvedSrc}
                    controls
                    controlsList="nodownload"
                    onContextMenu={(e) => e.preventDefault()}
                    className="w-full max-h-[72vh] object-contain drop-shadow-2xl"
                    autoPlay
                    muted
                    playsInline
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) setMediaDuration(d);
                      e.currentTarget.playbackRate = playbackRate;
                    }}
                    onCanPlay={() => setIsLoading(false)}
                    onTimeUpdate={handleTimeUpdate}
                    onError={() => {
                      setIsLoading(false);
                      setVideoError(t('err_playback'));
                    }}
                  />
                </div>

                {/* 동적 반투명 시청자 워터마크 (줌 확대 시에도 뷰포트 고정, 비용 $0) */}
                <div
                  aria-hidden="true"
                  className={`pointer-events-none select-none absolute z-20 ${WATERMARK_POSITIONS[wmPosIdx]} px-2.5 py-1 rounded bg-black/30 text-white/45 text-[10px] sm:text-[11px] font-mono tracking-tight transition-all duration-700`}
                >
                  {watermarkText}
                </div>

                {/* 한/영 자막 오버레이 (줌 확대 시에도 선명하게 뷰포트 고정) */}
                {(activeKoText || activeEnText) && (
                  <div
                    aria-live="polite"
                    className="pointer-events-none select-none absolute bottom-14 left-1/2 -translate-x-1/2 z-20 w-[92%] max-w-2xl text-center space-y-1"
                  >
                    {activeKoText && (
                      <div className="inline-block px-3 py-1 rounded-lg bg-black/75 text-white text-xs sm:text-sm font-semibold leading-snug shadow-md whitespace-pre-line">
                        {activeKoText}
                      </div>
                    )}
                    {activeEnText && (
                      <div className="block">
                        <span className="inline-block px-3 py-1 rounded-lg bg-slate-900/75 text-teal-200 text-[11px] sm:text-xs font-medium leading-snug shadow-md whitespace-pre-line">
                          {activeEnText}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {zoom > 1 && (
                  <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-2.5 py-0.5 rounded-full bg-teal-600/90 text-white text-[10px] font-bold shadow">
                    {zoom}x 확대 중 · 화면을 드래그해 구강 부위 이동
                  </div>
                )}
              </>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="absolute top-3 right-3 w-8 h-8 bg-black/55 hover:bg-black/75 text-white rounded-full flex items-center justify-center transition-colors z-30 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          {/* ==============================================================
              학습 특화 컨트롤 바 (슬로우·프레임·A-B 반복·줌·한/영 자막)
          ============================================================== */}
          <div className="bg-[#0B1F3A] text-slate-200 px-3 sm:px-4 py-2.5 border-b border-slate-800 space-y-2 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* 1. 슬로우/배속 */}
              <div className="flex items-center gap-1 flex-wrap">
                <span className="inline-flex items-center gap-1 text-slate-400 font-semibold mr-1">
                  <Gauge size={12} className="text-teal-400" />
                  배속
                </span>
                {PLAYBACK_RATES.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setPlaybackRate(rate)}
                    className={`px-1.5 py-0.5 rounded font-bold tabular-nums transition-colors cursor-pointer ${
                      playbackRate === rate
                        ? 'bg-teal-500 text-white'
                        : 'bg-white/10 text-slate-300 hover:bg-white/20'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>

              {/* 2. 정밀 탐색 (±5s & 1프레임) */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleStepTime(-5)}
                  title="5초 뒤로 (←)"
                  className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-200 font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <SkipBack size={11} /> 5s
                </button>
                <button
                  type="button"
                  onClick={() => handleStepTime(-1 / 30, true)}
                  title="1프레임 뒤로 (,)"
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-200 font-semibold inline-flex items-center cursor-pointer"
                >
                  <ChevronLeft size={12} /> 1F
                </button>
                <button
                  type="button"
                  onClick={() => handleStepTime(1 / 30, true)}
                  title="1프레임 앞으로 (.)"
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-200 font-semibold inline-flex items-center cursor-pointer"
                >
                  1F <ChevronRight size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => handleStepTime(5)}
                  title="5초 앞으로 (→)"
                  className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-200 font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                >
                  5s <SkipForward size={11} />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/10">
              {/* 3. A-B 구간 반복 */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1 text-slate-400 font-semibold">
                  <Repeat size={12} className={isLoopActive ? 'text-teal-400' : 'text-slate-400'} />
                  반복
                </span>
                <button
                  type="button"
                  onClick={handleSetLoopA}
                  title="구간 시작점 A 지정 ([)"
                  className={`px-2 py-0.5 rounded font-bold tabular-nums cursor-pointer ${
                    loopA !== null
                      ? 'bg-teal-600 text-white'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  A {loopA !== null ? formatTimeSec(loopA) : '시작'}
                </button>
                <button
                  type="button"
                  onClick={handleSetLoopB}
                  title="구간 종료점 B 지정 (])"
                  className={`px-2 py-0.5 rounded font-bold tabular-nums cursor-pointer ${
                    loopB !== null
                      ? 'bg-teal-600 text-white'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  B {loopB !== null ? formatTimeSec(loopB) : '종료'}
                </button>
                {(loopA !== null || loopB !== null) && (
                  <button
                    type="button"
                    onClick={handleClearLoop}
                    title="반복 해제 (R)"
                    className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 font-bold inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <RotateCcw size={10} /> 해제
                  </button>
                )}
              </div>

              {/* 4. 화면 확대(Zoom) & 한/영 자막 전환 */}
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleZoomChange(zoom - 0.5)}
                    disabled={zoom <= 1}
                    aria-label="축소"
                    className="p-1 rounded bg-white/10 hover:bg-white/20 disabled:opacity-35 cursor-pointer"
                  >
                    <ZoomOut size={12} />
                  </button>
                  {ZOOM_LEVELS.map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => handleZoomChange(z)}
                      className={`px-1.5 py-0.5 rounded font-bold tabular-nums cursor-pointer ${
                        zoom === z
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-white/10 text-slate-300 hover:bg-white/20'
                      }`}
                    >
                      {z}x
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleZoomChange(zoom + 0.5)}
                    disabled={zoom >= 3}
                    aria-label="확대"
                    className="p-1 rounded bg-white/10 hover:bg-white/20 disabled:opacity-35 cursor-pointer"
                  >
                    <ZoomIn size={12} />
                  </button>
                </div>

                {/* 한/영 자막 모드 */}
                {hasAnySub && (
                  <div className="flex items-center gap-1 pl-2 border-l border-white/15">
                    <Subtitles size={12} className="text-teal-400" />
                    {(
                      [
                        { id: 'off' as SubtitleMode, label: '끄기', show: true },
                        { id: 'ko' as SubtitleMode, label: '한', show: hasKoSub },
                        { id: 'en' as SubtitleMode, label: 'EN', show: hasEnSub },
                        { id: 'both' as SubtitleMode, label: '한·EN', show: hasKoSub && hasEnSub },
                      ] as const
                    )
                      .filter((opt) => opt.show)
                      .map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSubtitleMode(opt.id)}
                          className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                            subtitleMode === opt.id
                              ? 'bg-teal-500 text-white'
                              : 'bg-white/10 text-slate-300 hover:bg-white/20'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowShortcuts((v) => !v)}
                  title="단축키 안내"
                  className="p-1 rounded bg-white/10 hover:bg-white/20 text-slate-300 cursor-pointer"
                >
                  <Keyboard size={12} />
                </button>
              </div>
            </div>

            {showShortcuts && (
              <div className="pt-1.5 border-t border-white/10 text-[10px] text-slate-300 flex flex-wrap gap-x-3 gap-y-1">
                <span><strong>Space</strong> 재생/일시정지</span>
                <span><strong>← / →</strong> ±5초</span>
                <span><strong>, / .</strong> 1프레임 앞·뒤</span>
                <span><strong>[ / ]</strong> A·B 반복 지정</span>
                <span><strong>R</strong> 반복 해제</span>
              </div>
            )}
          </div>

          {/* Info */}
          <div className="p-4">
            {/* 술식 챕터 빠른 이동 + 챕터별 구간 반복 바 */}
            {video.chapters && video.chapters.length > 0 && (
              <div className="mb-3 pb-3 border-b border-slate-100">
                <p className="text-[11px] font-bold text-slate-600 mb-1.5 flex items-center gap-1">
                  <Bookmark size={12} className="text-teal-600" />
                  술식 학습 챕터 ({video.chapters.length}) · 클릭 이동 / 🔁 구간 반복
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {video.chapters.map((ch, idx) => {
                    const isActive = activeChapterIdx === idx;
                    return (
                      <div
                        key={`${ch.timeSec}_${idx}`}
                        className={`inline-flex items-center rounded-lg border text-[11px] font-semibold overflow-hidden transition-colors ${
                          isActive
                            ? 'bg-teal-600 border-teal-600 text-white'
                            : 'bg-teal-50 border-teal-200 text-teal-900'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleJumpChapter(ch.timeSec)}
                          className="px-2.5 py-1 inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                        >
                          <span
                            className={`font-mono ${isActive ? 'text-teal-100' : 'text-teal-700'}`}
                          >
                            {formatTimeSec(ch.timeSec)}
                          </span>
                          <span>{ch.label}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLoopChapter(idx)}
                          title={`${ch.label} 구간 반복`}
                          className={`px-1.5 py-1 border-l cursor-pointer ${
                            isActive
                              ? 'border-teal-500 hover:bg-teal-700 text-white'
                              : 'border-teal-200 hover:bg-teal-100 text-teal-700'
                          }`}
                        >
                          <Repeat size={11} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-start gap-2 mb-3">
              <span
                className={`text-[10px] font-semibold px-2 py-1 rounded uppercase tracking-wide shrink-0 ${catStyle}`}
              >
                {CAT_KEYS[video.category] ? tHome(CAT_KEYS[video.category]) : video.category}
              </span>
              <h2 className="text-[15px] font-medium text-slate-800 leading-snug">{video.title}</h2>
            </div>

            {/* Tags */}
            <div className="flex flex-wrap gap-1.5 mb-3">
              {video.toothNumber && (
                <span className="text-[11px] px-2 py-0.5 bg-slate-50 border border-slate-100 rounded text-slate-500">
                  {video.toothNumber}
                </span>
              )}
              {video.tags?.map((tag) => (
                <span
                  key={tag}
                  className="text-[11px] px-2 py-0.5 bg-slate-50 border border-slate-100 rounded text-slate-500"
                >
                  {tag}
                </span>
              ))}
              <span className="text-[11px] px-2 py-0.5 bg-slate-50 border border-slate-100 rounded text-slate-500">
                {t('diff')}: {video.difficulty}
              </span>
            </div>

            {/* Description */}
            {video.description && (
              <p className="text-sm text-slate-500 leading-relaxed mb-3 border-t border-slate-50 pt-3">
                {video.description}
              </p>
            )}

            {/* Clinical Metadata */}
            {video.clinical && (
              <div className="mb-3 border-t border-slate-50 pt-3 text-[11px] text-slate-600">
                <h3 className="font-semibold text-slate-700 mb-1.5">{t('clinical_info')}</h3>
                <div className="grid grid-cols-2 gap-y-1.5 gap-x-4">
                  {video.clinical.diagnosis && video.clinical.diagnosis.length > 0 && (
                    <div>
                      <span className="text-slate-400 mr-1">{t('diag')}</span>
                      {video.clinical.diagnosis.join(', ')}
                    </div>
                  )}
                  {video.clinical.technique && video.clinical.technique.length > 0 && (
                    <div>
                      <span className="text-slate-400 mr-1">{t('tech')}</span>
                      {video.clinical.technique.join(', ')}
                    </div>
                  )}
                  {video.clinical.materials && video.clinical.materials.length > 0 && (
                    <div className="col-span-2">
                      <span className="text-slate-400 mr-1">{t('mat')}</span>
                      {video.clinical.materials.join(', ')}
                    </div>
                  )}
                  {video.clinical.boneClassification && (
                    <div>
                      <span className="text-slate-400 mr-1">{t('bone')}</span>
                      {video.clinical.boneClassification}
                    </div>
                  )}
                  {(video.clinical.patientAge || video.clinical.patientGender) && (
                    <div>
                      <span className="text-slate-400 mr-1">{t('pat')}</span>
                      {video.clinical.patientAge} {video.clinical.patientGender}
                    </div>
                  )}
                  {video.clinical.systemicConditions &&
                    video.clinical.systemicConditions.length > 0 && (
                      <div className="col-span-2">
                        <span className="text-slate-400 mr-1">{t('sys')}</span>
                        {video.clinical.systemicConditions.join(', ')}
                      </div>
                    )}
                </div>
              </div>
            )}

            {/* Footer: 업로더 채널 구독 + 좋아요 */}
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3.5">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#0F766E] to-[#0D9488] text-white text-sm font-bold flex items-center justify-center shrink-0">
                {video.userProfile.name.slice(0, 1)}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0F172A] truncate">
                  {t('doctor', { name: video.userProfile.name })}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {video.userProfile.hospital} · {video.userProfile.region}
                  <span className="ml-1.5 text-teal-700 font-semibold">
                    · {locale === 'en' ? `${subscriberCount.toLocaleString()} followers` : `팔로워 ${subscriberCount.toLocaleString()}명`}
                  </span>
                </p>
              </div>
              {!isOwnVideo && user && (
                <button
                  type="button"
                  disabled={subBusy}
                  onClick={handleSubscribe}
                  title={locale === 'en' ? 'Follow this clinician' : '이 원장님 팔로우'}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer disabled:opacity-60 ${
                    isSubscribed
                      ? 'bg-[#F4F0E8] border border-slate-900/15 text-[#0F172A] hover:bg-slate-200/70'
                      : 'text-white shadow-sm hover:brightness-105'
                  }`}
                  style={
                    !isSubscribed
                      ? { background: 'linear-gradient(135deg, #0F766E 0%, #0D9488 100%)' }
                      : undefined
                  }
                >
                  {isSubscribed
                    ? (locale === 'en' ? 'Following ✓' : '팔로잉 ✓')
                    : (locale === 'en' ? 'Follow' : '팔로우')}
                </button>
              )}
              <div className="ml-auto flex items-center gap-2">
                <span className="flex items-center gap-1 text-xs text-slate-400">
                  <Eye size={13} />
                  {video.views + 1}
                </span>
                <button
                  type="button"
                  onClick={handleLike}
                  aria-pressed={liked}
                  className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border transition-all cursor-pointer ${
                    liked
                      ? 'bg-rose-50 border-rose-200 text-rose-600'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-rose-200 hover:text-rose-600'
                  }`}
                >
                  <Heart size={13} fill={liked ? 'currentColor' : 'none'} />
                  <span>{likes.length}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showCheckoutModal && (
        <PurchaseModal
          itemType="video"
          itemId={video.id}
          itemTitle={video.title}
          priceKrw={paywallPriceKrw}
          onClose={() => setShowCheckoutModal(false)}
        />
      )}
    </div>
  );
}
