'use client';

import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import {
  Plus,
  Eye,
  Heart,
  Trash2,
  Edit3,
  Search,
  Globe,
  Users,
  Lock,
  Coins,
  Clock,
  Film,
  TrendingUp,
  Sparkles,
  Wand2,
  Gift,
  CheckCircle2,
  Play,
  ArrowUpRight,
  SlidersHorizontal,
  Wallet,
  Calendar,
  BookOpen,
  Smartphone,
  Copy,
  Glasses,
} from 'lucide-react';
import VideoPlayer from '@/components/VideoPlayer';
import { getMyCases, deleteCaseVideo, quickUpdateCase } from '@/lib/firebaseService';
import { getMyVideoDrafts, deleteVideoDraft } from '@/lib/draftService';
import { getAiGlassesPreset } from '@/lib/aiGlassesPresets';
import { formatBytes } from '@/lib/videoGate';
import { getBalance, getTransactions } from '@/lib/pointService';
import { useAuth } from '@/lib/AuthContext';
import { useUIStore } from '@/store/uiStore';
import type {
  CaseCategory,
  CaseVideo,
  PointBalance,
  PointTransaction,
  Visibility,
  VideoDraft,
} from '@/types';

type StudioTab = 'content' | 'revenue' | 'glasses' | 'editor';
type SortKey = 'newest' | 'revenue' | 'views' | 'price';

const CATEGORIES: CaseCategory[] = ['임플란트', '보철', '치주', '교정', '보존', '소아', '구강외과'];

const GLASSES_TARGET_COUNT = 10;
const GLASSES_TARGET_PAID_COUNT = 5;
const GLASSES_TARGET_MINUTES = 30;
const GLASSES_TARGET_SECONDS = GLASSES_TARGET_MINUTES * 60;

function formatVideoDuration(sec: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '--:--';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatTotalDurationKr(totalSec: number): string {
  if (!totalSec || totalSec <= 0) return '0분';
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const remM = mins % 60;
    return `${h}시간 ${remM}분`;
  }
  if (mins > 0) return secs > 0 ? `${mins}분 ${secs}초` : `${mins}분`;
  return `${secs}초`;
}

function formatDateKr(d: Date): string {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '-';
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
}

export default function MyCasesPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const { setIsUploaderGuideOpen } = useUIStore();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<StudioTab>('content');
  const [cases, setCases] = useState<CaseVideo[]>([]);
  const [drafts, setDrafts] = useState<VideoDraft[]>([]);
  const [copiedQuickLink, setCopiedQuickLink] = useState(false);
  const [deletingDraftId, setDeletingDraftId] = useState<string | null>(null);
  const [balance, setBalance] = useState<PointBalance | null>(null);
  const [transactions, setTransactions] = useState<PointTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedVideo, setSelectedVideo] = useState<CaseVideo | null>(null);

  // Content Table Filters & Bulk Selection
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('전체');
  const [visibilityFilter, setVisibilityFilter] = useState<string>('전체');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.push('/auth/login');
  }, [user, authLoading, router]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam === 'editor' || tabParam === 'glasses' || tabParam === 'revenue' || tabParam === 'content') {
        setActiveTab(tabParam);
      }
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    Promise.all([
      getMyCases(user.uid).catch(() => [] as CaseVideo[]),
      getMyVideoDrafts(user.uid).catch(() => [] as VideoDraft[]),
      getBalance(user.uid).catch(() => null),
      getTransactions(user.uid, 200).catch(() => [] as PointTransaction[]),
    ]).then(([myCases, myDrafts, myBal, myTxs]) => {
      setCases(myCases);
      setDrafts(myDrafts.filter((d) => d.status === 'pending_edit'));
      setBalance(myBal);
      setTransactions(myTxs);
      setLoading(false);
    });
  }, [user]);

  const handleDeleteDraft = async (draft: VideoDraft) => {
    if (!confirm(`"${draft.title}" 임시 초안을 삭제하시겠습니까?`)) return;
    setDeletingDraftId(draft.id);
    try {
      await deleteVideoDraft(draft);
      setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
    } catch (err) {
      console.error(err);
      alert('초안 삭제 중 오류가 발생했습니다.');
    } finally {
      setDeletingDraftId(null);
    }
  };

  const handleCopyQuickUploadUrl = () => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/ko/upload/quick`;
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedQuickLink(true);
      setTimeout(() => setCopiedQuickLink(false), 2500);
    }).catch(() => {});
  };

  // Per-video real revenue & paid unlock count from VIEW_SHARE transactions
  const revenueByCaseId = useMemo(() => {
    const map: Record<string, { rab: number; purchases: number }> = {};
    transactions.forEach((tx) => {
      if (tx.type === 'VIEW_SHARE' && tx.relatedCaseId && tx.amount > 0) {
        if (!map[tx.relatedCaseId]) {
          map[tx.relatedCaseId] = { rab: 0, purchases: 0 };
        }
        map[tx.relatedCaseId].rab += tx.amount;
        map[tx.relatedCaseId].purchases += 1;
      }
    });
    return map;
  }, [transactions]);

  // Creator income transactions (VIEW_SHARE, UPLOAD_REWARD, UPLOAD_QUALITY_BONUS, LIKE_RECEIVED)
  const incomeTransactions = useMemo(() => {
    const incomeTypes = new Set([
      'VIEW_SHARE',
      'UPLOAD_REWARD',
      'UPLOAD_QUALITY_BONUS',
      'LIKE_RECEIVED',
    ]);
    return transactions.filter((tx) => incomeTypes.has(tx.type) && tx.amount > 0);
  }, [transactions]);

  // Aggregate Studio Metrics
  const metrics = useMemo(() => {
    const totalCount = cases.length;
    const totalDurationSec = cases.reduce((acc, v) => acc + (Number(v.duration) || 0), 0);
    const totalViews = cases.reduce((acc, v) => acc + (Number(v.views) || 0), 0);
    const totalLikes = cases.reduce((acc, v) => acc + (v.likes?.length || 0), 0);
    const publicCount = cases.filter((v) => v.visibility !== '비공개').length;
    const privateCount = cases.filter((v) => v.visibility === '비공개').length;

    let totalViewShareRab = 0;
    let totalPaidUnlocks = 0;
    Object.values(revenueByCaseId).forEach((entry) => {
      totalViewShareRab += entry.rab;
      totalPaidUnlocks += entry.purchases;
    });

    const paidCount = cases.filter((v) => Number(v.price || 0) > 0).length;
    const countPct = Math.min(100, Math.round((totalCount / GLASSES_TARGET_COUNT) * 100));
    const paidPct = Math.min(100, Math.round((paidCount / GLASSES_TARGET_PAID_COUNT) * 100));
    const durationPct = Math.min(100, Math.round((totalDurationSec / GLASSES_TARGET_SECONDS) * 100));
    const isGlassesEligible =
      totalCount >= GLASSES_TARGET_COUNT &&
      paidCount >= GLASSES_TARGET_PAID_COUNT &&
      totalDurationSec >= GLASSES_TARGET_SECONDS;

    return {
      totalCount,
      paidCount,
      totalDurationSec,
      totalMinutes: Math.floor(totalDurationSec / 60),
      totalViews,
      totalLikes,
      publicCount,
      privateCount,
      totalViewShareRab,
      totalPaidUnlocks,
      countPct,
      paidPct,
      durationPct,
      isGlassesEligible,
      remainingCount: Math.max(0, GLASSES_TARGET_COUNT - totalCount),
      remainingPaidCount: Math.max(0, GLASSES_TARGET_PAID_COUNT - paidCount),
      remainingMinutes: Math.max(0, Math.ceil((GLASSES_TARGET_SECONDS - totalDurationSec) / 60)),
    };
  }, [cases, revenueByCaseId]);

  // Filtered & Sorted Case List
  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = cases.filter((v) => {
      if (categoryFilter !== '전체' && v.category !== categoryFilter) return false;
      if (visibilityFilter !== '전체' && v.visibility !== visibilityFilter) return false;
      if (q) {
        const hay = `${v.title} ${v.description || ''} ${v.toothNumber || ''} ${(v.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'revenue') {
        const ra = revenueByCaseId[a.id]?.rab || 0;
        const rb = revenueByCaseId[b.id]?.rab || 0;
        return rb - ra;
      }
      if (sortBy === 'views') return (b.views || 0) - (a.views || 0);
      if (sortBy === 'price') return (b.price || 0) - (a.price || 0);
      const ta = a.createdAt instanceof Date ? a.createdAt.getTime() : 0;
      const tb = b.createdAt instanceof Date ? b.createdAt.getTime() : 0;
      return tb - ta;
    });
  }, [cases, searchQuery, categoryFilter, visibilityFilter, sortBy, revenueByCaseId]);

  const allVisibleSelected =
    filteredCases.length > 0 && filteredCases.every((v) => selectedIds.includes(v.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredCases.map((v) => v.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleInlineVisibilityChange = async (caseId: string, nextVis: Visibility) => {
    setUpdatingId(caseId);
    try {
      await quickUpdateCase(caseId, { visibility: nextVis });
      setCases((prev) =>
        prev.map((item) => (item.id === caseId ? { ...item, visibility: nextVis } : item))
      );
    } catch (err) {
      console.error(err);
      alert('공개 상태 변경 중 오류가 발생했습니다.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (v: CaseVideo) => {
    if (!confirm(`"${v.title}" 케이스를 삭제하시겠습니까?\n삭제된 영상은 복구할 수 없습니다.`)) return;
    setUpdatingId(v.id);
    try {
      await deleteCaseVideo(v.id, v.videoUrl);
      setCases((prev) => prev.filter((x) => x.id !== v.id));
      setSelectedIds((prev) => prev.filter((id) => id !== v.id));
    } catch (err) {
      console.error(err);
      alert('삭제 중 오류가 발생했습니다.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleBulkVisibility = async (nextVis: Visibility) => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      await Promise.all(selectedIds.map((id) => quickUpdateCase(id, { visibility: nextVis })));
      setCases((prev) =>
        prev.map((item) => (selectedIds.includes(item.id) ? { ...item, visibility: nextVis } : item))
      );
      setSelectedIds([]);
    } catch (err) {
      console.error(err);
      alert('일괄 변경 중 오류가 발생했습니다.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (
      !confirm(
        `선택한 ${selectedIds.length}개의 케이스를 모두 삭제하시겠습니까?\n삭제된 영상은 복구할 수 없습니다.`
      )
    ) {
      return;
    }
    setBulkBusy(true);
    try {
      const targets = cases.filter((v) => selectedIds.includes(v.id));
      await Promise.all(targets.map((v) => deleteCaseVideo(v.id, v.videoUrl)));
      setCases((prev) => prev.filter((v) => !selectedIds.includes(v.id)));
      setSelectedIds([]);
    } catch (err) {
      console.error(err);
      alert('일괄 삭제 중 오류가 발생했습니다.');
    } finally {
      setBulkBusy(false);
    }
  };

  const topEarningCases = useMemo(() => {
    return [...cases]
      .sort((a, b) => (revenueByCaseId[b.id]?.rab || 0) - (revenueByCaseId[a.id]?.rab || 0))
      .slice(0, 5);
  }, [cases, revenueByCaseId]);

  const txLabelMap: Record<string, string> = {
    VIEW_SHARE: '시청료 수익 배분',
    UPLOAD_REWARD: '업로드 보상',
    UPLOAD_QUALITY_BONUS: '품질 보너스',
    LIKE_RECEIVED: '좋아요 보상',
  };

  const renderVisibilityIcon = (vis: Visibility) => {
    if (vis === '전체공개') return <Globe size={13} className="text-teal-600 shrink-0" />;
    if (vis === '회원전용') return <Users size={13} className="text-blue-600 shrink-0" />;
    return <Lock size={13} className="text-slate-400 shrink-0" />;
  };

  return (
    <div className="min-h-screen bg-[#EDF2F7]">
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* ================================================================
            STUDIO HEADER
        ================================================================ */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              aria-hidden="true"
              className="w-11 h-11 rounded-2xl bg-[#0B1F3A] text-white font-extrabold text-base flex items-center justify-center shrink-0"
            >
              {(profile?.name || 'R').slice(0, 1)}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A] tracking-[-0.025em]">
                크리에이터 스튜디오
              </h1>
              <p className="text-xs sm:text-sm text-[#516178] truncate mt-0.5">
                {profile?.name ? `${profile.name} 원장` : '크리에이터'}
                {profile?.hospital ? ` · ${profile.hospital}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/points"
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#DCE3EC] text-[#0B1F3A] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors tabular-nums"
            >
              <Wallet size={15} className="text-amber-600" aria-hidden="true" />
              <span>{(balance?.balance ?? 0).toLocaleString()} RAB</span>
            </Link>
            <Link
              href="/upload"
              className="px-4 sm:px-5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus size={15} aria-hidden="true" />
              <span>동영상 업로드</span>
            </Link>
          </div>
        </div>

        {/* ================================================================
            TOP KPI CARDS (High-Clarity Bordered Surfaces)
        ================================================================ */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl border border-[#B8C4D4] shadow-[0_1px_3px_rgba(11,31,58,0.06)] p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[#516178] mb-2">
              <span>업로드 영상</span>
              <Film size={15} className="text-slate-400" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
              {metrics.totalCount}
              <span className="text-sm font-semibold text-slate-400 ml-1">건</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              공개 {metrics.publicCount} · 비공개 {metrics.privateCount}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#B8C4D4] shadow-[0_1px_3px_rgba(11,31,58,0.06)] p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[#516178] mb-2">
              <span>누적 영상 시간</span>
              <Clock size={15} className="text-teal-600" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
              {formatTotalDurationKr(metrics.totalDurationSec)}
            </p>
            <p className="text-[11px] text-teal-700 font-semibold mt-1 tabular-nums">
              AI 안경 목표 30분 대비 {metrics.durationPct}%
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#B8C4D4] shadow-[0_1px_3px_rgba(11,31,58,0.06)] p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[#516178] mb-2">
              <span>총 조회수 · 좋아요</span>
              <Eye size={15} className="text-slate-400" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
              {metrics.totalViews.toLocaleString()}
              <span className="text-sm font-semibold text-slate-400 ml-1">회</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-1 inline-flex items-center gap-1 tabular-nums">
              <Heart size={11} className="text-rose-500" aria-hidden="true" /> 좋아요 {metrics.totalLikes.toLocaleString()}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#B8C4D4] shadow-[0_1px_3px_rgba(11,31,58,0.06)] p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[#516178] mb-2">
              <span>누적 시청 수익</span>
              <Coins size={15} className="text-amber-600" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold text-amber-700 tabular-nums">
              +{metrics.totalViewShareRab.toLocaleString()}
              <span className="text-xs font-bold ml-1">RAB</span>
            </p>
            <p className="text-[11px] text-slate-500 font-medium mt-1 tabular-nums">
              유료 시청 {metrics.totalPaidUnlocks}건 · 정산 대기 {(balance?.pendingBalance ?? 0).toLocaleString()}
            </p>
          </div>
        </div>

        {/* ================================================================
            AI GLASSES FREE RENTAL ELIGIBILITY TRACKER (High-Clarity White Card)
        ================================================================ */}
        <section
          aria-label="AI 안경 무료 임대 자격 현황"
          className="bg-white rounded-2xl border border-[#B8C4D4] shadow-[0_1px_3px_rgba(11,31,58,0.06)] overflow-hidden"
        >
          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-bold text-[#0B1F3A] tracking-[-0.015em]">
                AI 안경 무료 임대 자격 현황
              </h2>
              <p className="text-xs text-[#516178] mt-0.5">
                {metrics.isGlassesEligible
                  ? '모든 기본 조건을 충족했습니다. 무료 임대 대상자로 신청할 수 있습니다.'
                  : '회원가입, 업로드 10건 이상(유료 5건 이상), 누적 영상 시간 30분 이상 충족 시 지급 대상이 됩니다.'}
              </p>
            </div>
            <div className="shrink-0">
              {metrics.isGlassesEligible ? (
                <a
                  href="/landing.html?event=ai-glasses#waitlist"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs font-semibold transition-colors"
                >
                  <span>대상자 신청 확인</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              ) : (
                <Link
                  href="/upload"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-[#F7F9FB] border border-[#B8C4D4] text-[#0B1F3A] text-xs font-semibold transition-colors"
                >
                  <span>영상 올리기</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x-2 divide-[#CBD5E1] border-t-2 border-[#CBD5E1] bg-[#F8FAFC]">
            <div className="px-5 py-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-[#516178]">회원가입</p>
                <p className="text-sm font-bold text-[#0B1F3A] mt-0.5">충족됨</p>
              </div>
              <CheckCircle2 size={18} className="text-teal-700 shrink-0" aria-hidden="true" />
            </div>

            <div className="px-5 py-3.5 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-[#516178]">업로드 영상</span>
                <span className="text-xs font-bold text-[#0B1F3A] tabular-nums">
                  {metrics.totalCount}
                  <span className="text-[#64748B] font-medium"> / {GLASSES_TARGET_COUNT}건</span>
                </span>
              </div>
              <div className="h-1 bg-[#E2E8F0] rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-700 rounded-full transition-all duration-300"
                  style={{ width: `${metrics.countPct}%` }}
                />
              </div>
            </div>

            <div className="px-5 py-3.5 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-[#516178]">유료 설정 영상</span>
                <span className="text-xs font-bold text-[#0B1F3A] tabular-nums">
                  {metrics.paidCount}
                  <span className="text-[#64748B] font-medium"> / {GLASSES_TARGET_PAID_COUNT}건</span>
                </span>
              </div>
              <div className="h-1 bg-[#E2E8F0] rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-700 rounded-full transition-all duration-300"
                  style={{ width: `${metrics.paidPct}%` }}
                />
              </div>
            </div>

            <div className="px-5 py-3.5 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-[#516178]">누적 영상 시간</span>
                <span className="text-xs font-bold text-[#0B1F3A] tabular-nums">
                  {metrics.totalMinutes}
                  <span className="text-[#64748B] font-medium"> / {GLASSES_TARGET_MINUTES}분</span>
                </span>
              </div>
              <div className="h-1 bg-[#E2E8F0] rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-700 rounded-full transition-all duration-300"
                  style={{ width: `${metrics.durationPct}%` }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            STUDIO NAVIGATION TABS (Focused 4 Tabs for Dentists)
        ================================================================ */}
        <div
          role="tablist"
          aria-label="크리에이터 스튜디오 탭"
          className="border-b-2 border-[#CBD5E1] flex items-center gap-1 sm:gap-2 overflow-x-auto scrollbar-hide"
        >
          {[
            { id: 'content' as StudioTab, label: '콘텐츠', count: metrics.totalCount, icon: Film },
            { id: 'revenue' as StudioTab, label: '수익 · 정산', icon: TrendingUp },
            { id: 'glasses' as StudioTab, label: 'AI 안경 임대', icon: Gift },
            { id: 'editor' as StudioTab, label: 'AI 자동 편집함', count: drafts.length, icon: Wand2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 sm:px-4 py-3 text-xs sm:text-sm font-bold inline-flex items-center gap-2 border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'border-[#0B1F3A] text-[#0B1F3A]'
                    : 'border-transparent text-[#516178] hover:text-[#0B1F3A]'
                }`}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                      active ? 'bg-[#0B1F3A] text-white' : 'bg-slate-200/80 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ================================================================
            TAB 1: YOUTUBE STUDIO STYLE CONTENT TABLE
        ================================================================ */}
        {activeTab === 'content' && (
          <div className="bg-white rounded-2xl border border-[#B8C4D4] shadow-[0_1px_3px_rgba(11,31,58,0.06)] overflow-hidden">
            {/* Filter & Search Toolbar */}
            <div className="p-4 border-b border-[#CBD5E1] flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="제목, 태그, 치아번호로 필터링…"
                  aria-label="내 영상 검색"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DCE3EC] bg-[#F7F9FB] focus:bg-white text-xs sm:text-sm text-[#0B1F3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 focus-visible:border-teal-600 transition-colors"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 text-xs text-slate-400 mr-1">
                  <SlidersHorizontal size={13} />
                </div>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-teal-500"
                >
                  <option value="전체">전체 과목</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <select
                  value={visibilityFilter}
                  onChange={(e) => setVisibilityFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-teal-500"
                >
                  <option value="전체">전체 공개상태</option>
                  <option value="회원전용">회원전용</option>
                  <option value="전체공개">전체공개</option>
                  <option value="비공개">비공개</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-teal-500"
                >
                  <option value="newest">최신순</option>
                  <option value="revenue">수익 높은 순</option>
                  <option value="views">조회수 높은 순</option>
                  <option value="price">가격 높은 순</option>
                </select>
              </div>
            </div>

            {/* Bulk Action Bar (YouTube Studio style) */}
            {selectedIds.length > 0 && (
              <div className="px-4 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs font-bold">
                  <span>{selectedIds.length}개 선택됨</span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-slate-300 hover:text-white underline font-medium"
                  >
                    선택 해제
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkVisibility('회원전용')}
                    className="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold disabled:opacity-50"
                  >
                    회원전용으로 변경
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkVisibility('전체공개')}
                    className="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold disabled:opacity-50"
                  >
                    전체공개로 변경
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkVisibility('비공개')}
                    className="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold disabled:opacity-50"
                  >
                    비공개로 변경
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={handleBulkDelete}
                    className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold disabled:opacity-50"
                  >
                    선택 삭제
                  </button>
                </div>
              </div>
            )}

            {/* Loading / Empty / Table */}
            {loading ? (
              <div className="flex items-center justify-center py-24">
                <div className="w-6 h-6 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : cases.length === 0 ? (
              <div className="py-20 px-6 text-center">
                <div className="w-16 h-16 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-4">
                  <Film size={28} />
                </div>
                <h3 className="text-base font-bold text-slate-800">
                  아직 업로드한 임상 영상이 없습니다
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 mt-1.5 max-w-md mx-auto">
                  첫 임상 영상을 업로드하면 이곳에서 조회수·건별 수익·AI 안경 무료 임대 진행 현황을 한눈에 관리할 수 있습니다.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <Link
                    href="/upload"
                    className="px-6 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-sm font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Plus size={15} aria-hidden="true" /> 첫 동영상 업로드
                  </Link>
                  <button
                    type="button"
                    onClick={() => setIsUploaderGuideOpen(true)}
                    className="px-5 py-2.5 rounded-xl bg-white hover:bg-[#F7F9FB] border-2 border-[#94A3B8] text-[#0B1F3A] text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <BookOpen size={15} className="text-teal-700" aria-hidden="true" /> 업로더 가이드
                  </button>
                </div>
              </div>
            ) : filteredCases.length === 0 ? (
              <div className="py-16 px-6 text-center text-sm text-slate-500">
                검색 또는 필터 조건에 일치하는 영상이 없습니다.
              </div>
            ) : (
              <>
                {/* Desktop YouTube Studio Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#CBD5E1] bg-[#F8FAFC] text-[12px] font-semibold text-[#516178]">
                        <th className="py-3 pl-4 pr-2 w-10">
                          <input
                            type="checkbox"
                            checked={allVisibleSelected}
                            onChange={toggleSelectAll}
                            aria-label="전체 선택"
                            className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
                          />
                        </th>
                        <th className="py-3 px-3 min-w-[300px]">동영상</th>
                        <th className="py-3 px-3 w-36">공개 상태</th>
                        <th className="py-3 px-3 w-28">가격</th>
                        <th className="py-3 px-3 w-28">날짜</th>
                        <th className="py-3 px-3 w-28 text-right">조회 · 결제</th>
                        <th className="py-3 px-3 w-32 text-right">누적 수익</th>
                        <th className="py-3 pl-3 pr-4 w-24 text-right">관리</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#CBD5E1]/70">
                      {filteredCases.map((v) => {
                        const rev = revenueByCaseId[v.id] || { rab: 0, purchases: 0 };
                        const isChecked = selectedIds.includes(v.id);
                        const isRowBusy = updatingId === v.id;

                        return (
                          <tr
                            key={v.id}
                            className={`group transition-colors ${
                              isChecked ? 'bg-teal-50/40' : 'hover:bg-slate-50/90'
                            } ${isRowBusy ? 'opacity-60' : ''}`}
                          >
                            <td className="py-3.5 pl-4 pr-2 align-top pt-5">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectOne(v.id)}
                                aria-label={`${v.title} 선택`}
                                className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
                              />
                            </td>

                            {/* Video Thumbnail + Title + Description + Quick Hover Actions */}
                            <td className="py-3.5 px-3">
                              <div className="flex items-start gap-3.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedVideo(v)}
                                  className="relative w-32 h-[72px] rounded-lg bg-slate-900 overflow-hidden shrink-0 group/thumb cursor-pointer border border-slate-200"
                                >
                                  {v.thumbnailUrl ? (
                                    <Image
                                      src={v.thumbnailUrl}
                                      alt={v.title}
                                      fill
                                      className="object-cover group-hover/thumb:scale-105 transition-transform duration-200"
                                      sizes="128px"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-slate-500">
                                      <Film size={20} />
                                    </div>
                                  )}
                                  <div className="absolute inset-0 bg-black/0 group-hover/thumb:bg-black/35 flex items-center justify-center transition-colors">
                                    <Play
                                      size={20}
                                      className="text-white opacity-0 group-hover/thumb:opacity-100 transition-opacity fill-white"
                                    />
                                  </div>
                                  {v.duration > 0 && (
                                    <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-bold tabular-nums">
                                      {formatVideoDuration(v.duration)}
                                    </span>
                                  )}
                                </button>

                                <div className="min-w-0 flex-1">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedVideo(v)}
                                    className="text-sm font-bold text-slate-900 hover:text-teal-700 text-left line-clamp-1 transition-colors cursor-pointer"
                                  >
                                    {v.title}
                                  </button>
                                  <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">
                                    {v.description || '설명 없음'}
                                  </p>
                                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                      {v.category}
                                    </span>
                                    {v.toothNumber && (
                                      <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 text-[10px] font-semibold">
                                        {v.toothNumber}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Inline Visibility Selector */}
                            <td className="py-3.5 px-3 align-top pt-4">
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white">
                                {renderVisibilityIcon(v.visibility)}
                                <select
                                  value={v.visibility}
                                  disabled={isRowBusy}
                                  onChange={(e) =>
                                    handleInlineVisibilityChange(v.id, e.target.value as Visibility)
                                  }
                                  className="text-xs font-semibold text-slate-700 bg-transparent focus:outline-none cursor-pointer"
                                >
                                  <option value="회원전용">회원전용</option>
                                  <option value="전체공개">전체공개</option>
                                  <option value="비공개">비공개</option>
                                </select>
                              </div>
                            </td>

                            {/* Price (RAB) */}
                            <td className="py-3.5 px-3 align-top pt-4">
                              {v.price > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold tabular-nums">
                                  <Coins size={12} className="text-amber-500" />
                                  {v.price.toLocaleString()} RAB
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
                                  무료
                                </span>
                              )}
                            </td>

                            {/* Date */}
                            <td className="py-3.5 px-3 align-top pt-4">
                              <p className="text-xs font-semibold text-slate-700 tabular-nums">
                                {formatDateKr(v.createdAt)}
                              </p>
                              <p className="text-[10px] text-slate-400 mt-0.5">게시일</p>
                            </td>

                            {/* Views & Paid Unlocks */}
                            <td className="py-3.5 px-3 align-top pt-4 text-right tabular-nums">
                              <p className="text-xs font-bold text-slate-800">
                                {(v.views || 0).toLocaleString()}회
                              </p>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                결제 {rev.purchases}건
                              </p>
                            </td>

                            {/* Real Revenue */}
                            <td className="py-3.5 px-3 align-top pt-4 text-right tabular-nums">
                              <p
                                className={`text-xs font-extrabold ${
                                  rev.rab > 0 ? 'text-teal-700' : 'text-slate-400'
                                }`}
                              >
                                {rev.rab > 0 ? `+${rev.rab.toLocaleString()} RAB` : '0 RAB'}
                              </p>
                              <p className="text-[10px] text-slate-400 mt-0.5 inline-flex items-center gap-0.5 justify-end">
                                <Heart size={10} className="text-rose-400" /> {v.likes?.length ?? 0}
                              </p>
                            </td>

                            {/* Row Actions */}
                            <td className="py-3.5 pl-3 pr-4 align-top pt-3.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <Link
                                  href={`/edit/${v.id}`}
                                  title="세부정보 수정"
                                  className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
                                >
                                  <Edit3 size={16} />
                                </Link>
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => handleDelete(v)}
                                  title="삭제"
                                  className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Card List */}
                <div className="md:hidden divide-y divide-slate-100">
                  {filteredCases.map((v) => {
                    const rev = revenueByCaseId[v.id] || { rab: 0, purchases: 0 };
                    const isRowBusy = updatingId === v.id;
                    return (
                      <div key={v.id} className={`p-4 space-y-3 ${isRowBusy ? 'opacity-60' : ''}`}>
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => setSelectedVideo(v)}
                            className="relative w-28 h-16 rounded-lg bg-slate-900 overflow-hidden shrink-0"
                          >
                            {v.thumbnailUrl ? (
                              <Image
                                src={v.thumbnailUrl}
                                alt={v.title}
                                fill
                                className="object-cover"
                                sizes="112px"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-500">
                                <Film size={18} />
                              </div>
                            )}
                            {v.duration > 0 && (
                              <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-white text-[9px] font-bold">
                                {formatVideoDuration(v.duration)}
                              </span>
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-slate-900 line-clamp-1">{v.title}</p>
                            <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-500 flex-wrap">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 font-semibold">
                                {v.category}
                              </span>
                              <span>{v.price > 0 ? `${v.price} RAB` : '무료'}</span>
                              <span>·</span>
                              <span>조회 {v.views || 0}</span>
                              <span>·</span>
                              <span className="font-bold text-teal-700">+{rev.rab} RAB</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50">
                            {renderVisibilityIcon(v.visibility)}
                            <select
                              value={v.visibility}
                              disabled={isRowBusy}
                              onChange={(e) =>
                                handleInlineVisibilityChange(v.id, e.target.value as Visibility)
                              }
                              className="text-xs font-semibold text-slate-700 bg-transparent focus:outline-none"
                            >
                              <option value="회원전용">회원전용</option>
                              <option value="전체공개">전체공개</option>
                              <option value="비공개">비공개</option>
                            </select>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <Link
                              href={`/edit/${v.id}`}
                              className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Edit3 size={13} /> 수정
                            </Link>
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => handleDelete(v)}
                              className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-600 text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Trash2 size={13} /> 삭제
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* ================================================================
            TAB 2: REVENUE & SETTLEMENT (수익 · 정산)
        ================================================================ */}
        {activeTab === 'revenue' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Balance & Top Earning Videos */}
            <div className="lg:col-span-5 space-y-5">
              <div className="bg-white rounded-2xl border border-[#B8C4D4] shadow-[0_1px_3px_rgba(11,31,58,0.06)] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">내 RAB 수익 지갑</h2>
                  <Link
                    href="/points"
                    className="text-xs font-bold text-teal-600 hover:underline inline-flex items-center gap-1"
                  >
                    출금·상세 내역 <ArrowUpRight size={13} />
                  </Link>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-teal-50/70 border border-teal-100 p-3.5">
                    <p className="text-[11px] font-semibold text-teal-800">출금 가능 잔액</p>
                    <p className="text-xl font-extrabold text-teal-900 mt-1 tabular-nums">
                      {(balance?.balance ?? 0).toLocaleString()} <span className="text-xs">RAB</span>
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-50/70 border border-amber-100 p-3.5">
                    <p className="text-[11px] font-semibold text-amber-800">정산 대기(Pending)</p>
                    <p className="text-xl font-extrabold text-amber-900 mt-1 tabular-nums">
                      {(balance?.pendingBalance ?? 0).toLocaleString()}{' '}
                      <span className="text-xs">RAB</span>
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">누적 총 획득 RAB</span>
                  <span className="font-extrabold text-slate-900 tabular-nums">
                    {(balance?.totalEarned ?? 0).toLocaleString()} RAB
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-[#B8C4D4] shadow-[0_1px_3px_rgba(11,31,58,0.06)] p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">수익 TOP 영상</h2>
                {topEarningCases.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    아직 등록된 영상이 없습니다.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {topEarningCases.map((v, idx) => {
                      const rev = revenueByCaseId[v.id] || { rab: 0, purchases: 0 };
                      return (
                        <div
                          key={v.id}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-100"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-800 truncate">{v.title}</p>
                              <p className="text-[10px] text-slate-400">
                                조회 {v.views || 0} · 유료 결제 {rev.purchases}건
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-extrabold text-teal-700 shrink-0 tabular-nums">
                            +{rev.rab.toLocaleString()} RAB
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Recent Creator Income Transactions */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#B8C4D4] shadow-[0_1px_3px_rgba(11,31,58,0.06)] p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold text-slate-900">최근 크리에이터 수익 내역</h2>
                <span className="text-[11px] text-slate-400">최근 {incomeTransactions.length}건</span>
              </div>

              {incomeTransactions.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <Coins size={28} className="text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-600">
                    아직 발생한 시청료·보상 내역이 없습니다
                  </p>
                  <p className="text-xs text-slate-400">
                    동료 치과의사가 원장님의 임상 영상을 시청할 때마다 실시간으로 RAB 수익이 적립됩니다.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {incomeTransactions.slice(0, 20).map((tx) => (
                    <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 text-[10px] font-bold">
                            {txLabelMap[tx.type] || tx.type}
                          </span>
                          <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                            <Calendar size={10} /> {formatDateKr(tx.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 font-medium truncate mt-1">
                          {tx.description}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-extrabold text-teal-700 tabular-nums">
                          +{tx.amount.toLocaleString()} RAB
                        </p>
                        {tx.status === 'pending' && (
                          <span className="text-[10px] font-semibold text-amber-600">정산 대기</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 3: AI GLASSES FREE RENTAL STATUS (AI 안경 임대)
        ================================================================ */}
        {activeTab === 'glasses' && (
          <div className="bg-white rounded-2xl border border-[#B8C4D4] shadow-[0_1px_3px_rgba(11,31,58,0.06)] p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#CBD5E1] pb-5">
              <div>
                <h2 className="text-lg font-extrabold text-[#0B1F3A]">
                  AI 안경 무료 임대 대상자 기준
                </h2>
                <p className="text-xs sm:text-sm text-[#516178] mt-1">
                  아래 4가지 조건을 모두 충족하면 진료 중 1인칭 촬영이 가능한 AI 안경 무료 임대 대상자가 됩니다.
                </p>
              </div>
              <Link
                href="/upload"
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <Plus size={15} aria-hidden="true" /> 영상 업로드
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#CBD5E1] border border-[#B8C4D4] rounded-xl overflow-hidden">
              <div className="p-5 space-y-1.5 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#516178]">회원가입</span>
                  <CheckCircle2 size={18} className="text-teal-700" aria-hidden="true" />
                </div>
                <p className="text-xl font-extrabold text-[#0B1F3A]">충족됨</p>
                <p className="text-xs text-[#64748B]">RabTube 정회원 계정 확인</p>
              </div>

              <div className="p-5 space-y-2.5 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#516178]">업로드 10건 이상</span>
                  <span className="text-xs font-bold text-teal-700 tabular-nums">{metrics.countPct}%</span>
                </div>
                <p className="text-xl font-extrabold text-[#0B1F3A] tabular-nums">
                  {metrics.totalCount} <span className="text-sm font-medium text-[#64748B]">/ 10건</span>
                </p>
                <div className="h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-700 rounded-full"
                    style={{ width: `${metrics.countPct}%` }}
                  />
                </div>
                <p className="text-xs text-[#64748B]">
                  {metrics.remainingCount === 0
                    ? '목표 건수를 충족했습니다.'
                    : `앞으로 ${metrics.remainingCount}건 추가 업로드 시 충족`}
                </p>
              </div>

              <div className="p-5 space-y-2.5 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#516178]">유료 영상 5건 이상</span>
                  <span className="text-xs font-bold text-teal-700 tabular-nums">{metrics.paidPct}%</span>
                </div>
                <p className="text-xl font-extrabold text-[#0B1F3A] tabular-nums">
                  {metrics.paidCount} <span className="text-sm font-medium text-[#64748B]">/ 5건</span>
                </p>
                <div className="h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-700 rounded-full"
                    style={{ width: `${metrics.paidPct}%` }}
                  />
                </div>
                <p className="text-xs text-[#64748B]">
                  {metrics.remainingPaidCount === 0
                    ? '유료 영상 기준을 충족했습니다.'
                    : `유료 설정(1 RAB 이상) ${metrics.remainingPaidCount}건 추가 시 충족`}
                </p>
              </div>

              <div className="p-5 space-y-2.5 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#516178]">
                    업로드 영상 시간 30분 이상
                  </span>
                  <span className="text-xs font-bold text-teal-700 tabular-nums">
                    {metrics.durationPct}%
                  </span>
                </div>
                <p className="text-xl font-extrabold text-[#0B1F3A] tabular-nums">
                  {metrics.totalMinutes}분 <span className="text-sm font-medium text-[#64748B]">/ 30분</span>
                </p>
                <div className="h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-700 rounded-full"
                    style={{ width: `${metrics.durationPct}%` }}
                  />
                </div>
                <p className="text-xs text-[#64748B]">
                  {metrics.remainingMinutes === 0
                    ? '목표 누적 시간을 충족했습니다.'
                    : `앞으로 약 ${metrics.remainingMinutes}분 분량 추가 시 충족`}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#F7F9FB] border border-[#E5EAF0] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#334155] leading-relaxed">
                업로드하는 모든 영상의 재생 시간(초)은 자동으로 합산됩니다. 사전 지원 접수를 남겨두시면 조건 충족 즉시 우선 안내해 드립니다.
              </p>
              <a
                href="/landing.html?event=ai-glasses#waitlist"
                className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 border border-[#CBD5E1] text-[#0B1F3A] text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 shrink-0 transition-colors"
              >
                무료 임대 사전 지원 <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 4: AI AUTO-EDITOR DRAFTS (AI 안경 · 모바일 48시간 초안함)
        ================================================================ */}
        {activeTab === 'editor' && (
          <div className="bg-white rounded-2xl border border-[#B8C4D4] shadow-[0_1px_3px_rgba(11,31,58,0.06)] p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#CBD5E1] pb-5">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-xs font-extrabold">
                    <Sparkles size={12} /> 사용 가능 · 48시간 임시 보관
                  </span>
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1F3A]">
                  AI 안경 · 모바일 초안함 ({drafts.length}건)
                </h2>
                <p className="text-xs sm:text-sm text-[#516178] max-w-2xl">
                  진료 직후 스마트폰에서 빠른 전송한 촬영본이 48시간 동안 보관됩니다. PC에서 클릭 한 번에 초간단 편집기(블러·배속·자막)로 이어서 게시할 수 있습니다.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <Link
                  href="/upload/quick"
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Smartphone size={14} /> 모바일 빠른 전송
                </Link>
                <Link
                  href="/upload"
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus size={14} /> PC 편집기 바로 열기
                </Link>
              </div>
            </div>

            {/* Mobile Quick-Transfer Link Helper */}
            <div className="rounded-xl bg-[#F7F9FB] border border-[#CBD5E1] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-extrabold text-[#0B1F3A] flex items-center gap-1.5">
                  <Glasses size={14} className="text-teal-700" />
                  스마트폰 북마크용 AI 안경 빠른 전송 주소
                </p>
                <p className="text-[11px] text-[#516178]">
                  진료실 스마트폰에 저장해 두면 AI 안경 앱 촬영 직후 3초 만에 초안함으로 보낼 수 있습니다.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyQuickUploadUrl}
                className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 border border-[#94A3B8] text-[#0B1F3A] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Copy size={13} className="text-teal-700" />
                {copiedQuickLink ? '주소 복사됨!' : '빠른 전송 링크 복사'}
              </button>
            </div>

            {/* Draft List */}
            {drafts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-3">
                <Wand2 size={28} className="text-slate-400 mx-auto" />
                <p className="text-sm font-bold text-[#0B1F3A]">
                  대기 중인 임시 초안이 없습니다
                </p>
                <p className="text-xs text-[#516178] max-w-md mx-auto leading-relaxed">
                  스마트폰에서 <strong>모바일 빠른 전송</strong>으로 촬영본을 보내거나, PC <strong>업로드 화면</strong>에서 USB 연결된 AI 안경 폴더를 통째로 불러와 수술 세션별로 자동 정리해 보세요.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {drafts.map((draft) => {
                  const presetInfo = getAiGlassesPreset(draft.glassesPreset);
                  const remainHours = Math.max(
                    0,
                    Math.ceil((draft.expiresAt.getTime() - Date.now()) / (3600 * 1000))
                  );
                  return (
                    <div
                      key={draft.id}
                      className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md bg-[#0B1F3A] text-white text-[10px] font-bold">
                            {presetInfo.shortName}
                          </span>
                          {draft.category && (
                            <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-bold">
                              {draft.category}
                            </span>
                          )}
                          <span className="text-[11px] font-semibold text-amber-700 tabular-nums">
                            만료까지 약 {remainHours}시간
                          </span>
                        </div>
                        <p className="text-sm font-extrabold text-[#0B1F3A] truncate">
                          {draft.title}
                        </p>
                        <p className="text-[11px] text-[#516178] tabular-nums">
                          {draft.fileName} · {formatBytes(draft.fileSizeBytes)} ·{' '}
                          {formatVideoDuration(draft.durationSec)}
                          {draft.toothNumber ? ` · ${draft.toothNumber}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Link
                          href={`/upload?draftId=${draft.id}`}
                          className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold inline-flex items-center gap-1"
                        >
                          <Sparkles size={13} /> 편집기로 이어하기
                        </Link>
                        <button
                          type="button"
                          disabled={deletingDraftId === draft.id}
                          onClick={() => handleDeleteDraft(draft)}
                          className="p-2 rounded-lg bg-white hover:bg-rose-50 border border-slate-300 text-rose-600 cursor-pointer disabled:opacity-40"
                          title="초안 삭제"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {selectedVideo && (
        <VideoPlayer video={selectedVideo} onClose={() => setSelectedVideo(null)} />
      )}
    </div>
  );
}
