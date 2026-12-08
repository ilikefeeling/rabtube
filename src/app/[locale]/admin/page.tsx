'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Users, TrendingUp, Clock,
  RefreshCw, ChevronRight, AlertTriangle, CheckCircle,
  Search, X, ImagePlus, ShieldCheck, Glasses, Download, ArrowDownToLine,
} from 'lucide-react';
import StatCard from '@/components/admin/StatCard';
import AdjustModal from '@/components/admin/AdjustModal';
import FeeSimulator from '@/components/admin/FeeSimulator';
import ScaleAlertsBanner from '@/components/admin/ScaleAlertsBanner';
import { useAuth } from '@/lib/AuthContext';
import { db } from '@/lib/firebase';
import {
  doc, getDoc, setDoc, collection, getDocs, addDoc, updateDoc, deleteDoc,
  query, orderBy, serverTimestamp
} from 'firebase/firestore';
import { uploadGenericImage } from '@/lib/firebaseService';
import { useAdmin } from '@/hooks/useAdmin';
import {
  updateMemberStatus,
  confirmAllPendingTransactions,
  getCreatorUploadStats,
  type MemberWithBalance,
  type CreatorUploadStat,
} from '@/lib/adminService';
import type { PointTxType } from '@/types';

interface WaitlistEntry {
  id: string;
  role: 'creator' | 'learner' | 'both' | string;
  name: string;
  org: string;
  email: string;
  phone: string;
  source: string;
  wantsAiGlasses: boolean;
  status: string;
  createdAt: string | null;
}

const WAITLIST_ROLE_LABEL: Record<string, string> = {
  creator: '크리에이터',
  learner: '시청자',
  both: '크리에이터 · 시청자',
};

const AI_GLASSES_REQUIRED_CASES = 10;
const AI_GLASSES_REQUIRED_PAID_CASES = 5;
const AI_GLASSES_REQUIRED_SECONDS = 30 * 60;

const TX_LABELS: Record<PointTxType, string> = {
  SIGNUP_BONUS:         '가입 보너스',
  UPLOAD_REWARD:        '업로드 보상',
  UPLOAD_QUALITY_BONUS: '품질 보너스',
  LIKE_RECEIVED:        '좋아요 수신',
  VIEW_SHARE:           '시청료 수익',
  VIEW_SPEND:           '케이스 시청',
  DOWNLOAD_SPEND:       '다운로드',
  BOOST_SPEND:          '피드 부스트',
  ADMIN_GRANT:          '관리자 지급',
  ADMIN_DEDUCT:         '관리자 차감',
  REPORT_REWARD:        '신고 보상',
  PENALTY_DEDUCT:       '패널티',
  RAB_PURCHASE:         'RAB 충전',
  UPLOAD_FEE_SPEND:     '업로드 수수료',
  BOUNTY_ESCROW:        '바운티 에스크로',
  BOUNTY_RELEASE:       '바운티 정산',
  BOUNTY_REFUND:        '바운티 환급',
  BOUNTY_FEE:           '바운티 수수료',
  BOUNTY_BURN:          '바운티 소각',
  SHOP_PURCHASE:        '쇼핑몰 구매',
  SHOP_REVENUE:         '쇼핑몰 수익',
};

const TX_COLOR: Record<string, string> = {
  SIGNUP_BONUS: 'text-teal-600', UPLOAD_REWARD: 'text-teal-600',
  UPLOAD_QUALITY_BONUS: 'text-teal-600', LIKE_RECEIVED: 'text-teal-600',
  VIEW_SHARE: 'text-teal-600', ADMIN_GRANT: 'text-blue-600',
  REPORT_REWARD: 'text-teal-600', RAB_PURCHASE: 'text-teal-600',
  BOUNTY_RELEASE: 'text-teal-600', BOUNTY_REFUND: 'text-teal-600',
  SHOP_REVENUE: 'text-teal-600',
  VIEW_SPEND: 'text-red-500', DOWNLOAD_SPEND: 'text-red-500',
  BOOST_SPEND: 'text-red-500', ADMIN_DEDUCT: 'text-red-500',
  PENALTY_DEDUCT: 'text-red-500', UPLOAD_FEE_SPEND: 'text-red-500',
  BOUNTY_ESCROW: 'text-amber-600', BOUNTY_FEE: 'text-red-500',
  BOUNTY_BURN: 'text-red-500', SHOP_PURCHASE: 'text-red-500',
};

const fmt = (n: number) => n >= 1e6 ? `${(n/1e6).toFixed(1)}M` : n >= 1e3 ? `${(n/1e3).toFixed(1)}K` : String(Math.round(n ?? 0));

export default function AdminPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const router = useRouter();
  const { stats, members, recentTxs, loading, error, refresh, isAdmin } = useAdmin();

  const [activeTab, setActiveTab]       = useState<'overview' | 'waitlist' | 'marketplace' | 'members' | 'txs' | 'materials' | 'supply' | 'settings' | 'simulator'>('overview');
  const [searchQuery, setSearchQuery]   = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'deleted'>('all');

  const [waitlistItems, setWaitlistItems] = useState<WaitlistEntry[]>([]);
  const [waitlistLoading, setWaitlistLoading] = useState(false);
  const [waitlistError, setWaitlistError] = useState('');
  const [onlyAiGlasses, setOnlyAiGlasses] = useState(false);
  const [waitlistSearch, setWaitlistSearch] = useState('');
  const [uploadStats, setUploadStats] = useState<Record<string, CreatorUploadStat>>({});
  const [creatorFilter, setCreatorFilter] = useState<'qualified' | 'active' | 'all'>('active');

  const [adminMaterials, setAdminMaterials] = useState<string[]>([]);
  const [newMaterialName, setNewMaterialName] = useState('');
  const [materialSearch, setMaterialSearch] = useState('');
  const [selectedMember, setSelectedMember] = useState<MemberWithBalance | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<MemberWithBalance | null>(null);
  const [confirmingPending, setConfirmingPending] = useState(false);
  const [confirmResult, setConfirmResult] = useState('');

  const [shopProducts, setShopProducts] = useState<any[]>([]);
  const [productRequests, setProductRequests] = useState<any[]>([]);
  const [marketLoading, setMarketLoading] = useState(false);
  const [marketSubTab, setMarketSubTab] = useState<'products' | 'requests'>('products');

  const [newProd, setNewProd] = useState({
    name: '',
    brand: '',
    modelNumber: '',
    category: '',
    priceRab: 100,
    priceCash: 10000,
    stock: 50,
    unit: '개',
    imageUrl: '',
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tab = urlParams.get('tab');
      if (tab) {
        setActiveTab(tab as any);
      }
    }
  }, []);
  const [adminImageFile, setAdminImageFile] = useState<File | null>(null);
  const [adminImagePreview, setAdminImagePreview] = useState<string>('');
  const [linkedReqId, setLinkedReqId] = useState<string>('');

  useEffect(() => {
    if (!authLoading && (!user || !isAdmin)) router.push('/');
  }, [user, authLoading, isAdmin, router]);

  const [commissionRate, setCommissionRate] = useState<number>(30);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (activeTab === 'settings') {
      getDoc(doc(db, 'settings', 'admin')).then(snap => {
        if (snap.exists() && typeof snap.data().platformCommissionRate === 'number') {
          setCommissionRate(Math.round(snap.data().platformCommissionRate * 100));
        }
      });
    }
  }, [activeTab]);

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      await setDoc(doc(db, 'settings', 'admin'), { platformCommissionRate: commissionRate / 100 }, { merge: true });
      alert('설정이 저장되었습니다.');
    } catch (e) {
      alert('설정 저장 실패');
    }
    setSavingSettings(false);
  };

  const loadMarketplaceData = useCallback(async () => {
    setMarketLoading(true);
    try {
      const prodSnap = await getDocs(query(collection(db, 'shop_products'), orderBy('createdAt', 'desc')));
      const prods = prodSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      setShopProducts(prods);

      const reqSnap = await getDocs(query(collection(db, 'product_requests'), orderBy('upvoteCount', 'desc')));
      const reqs = reqSnap.docs.map(d => {
        const dData = d.data();
        return {
          id: d.id,
          ...dData,
          createdAt: dData.createdAt?.toDate() || new Date(),
        };
      });
      setProductRequests(reqs);
    } catch (err) {
      console.error('Failed to load marketplace data', err);
    } finally {
      setMarketLoading(false);
    }
  }, []);

  const loadWaitlistAndEligibility = useCallback(async () => {
    if (!user) return;
    setWaitlistLoading(true);
    setWaitlistError('');
    try {
      const token = await user.getIdToken();
      const [res, statsMap] = await Promise.all([
        fetch('/api/waitlist', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        getCreatorUploadStats(),
      ]);
      setUploadStats(statsMap);
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || '사전 등록 목록을 불러오지 못했습니다.');
      }
      setWaitlistItems(Array.isArray(data.items) ? data.items : []);
    } catch (err: any) {
      console.error('Failed to load waitlist:', err);
      setWaitlistError(err?.message || '사전 등록 목록 조회 중 오류가 발생했습니다.');
    } finally {
      setWaitlistLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (activeTab === 'waitlist' && isAdmin) {
      loadWaitlistAndEligibility();
    }
  }, [activeTab, isAdmin, loadWaitlistAndEligibility]);

  const filteredWaitlist = useMemo(() => {
    const q = waitlistSearch.trim().toLowerCase();
    return waitlistItems.filter((item) => {
      if (onlyAiGlasses && !item.wantsAiGlasses) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.org.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q)
      );
    });
  }, [waitlistItems, onlyAiGlasses, waitlistSearch]);

  const creatorEligibilityRows = useMemo(() => {
    return members
      .map((m) => {
        const st = uploadStats[m.uid] ?? { caseCount: 0, paidCaseCount: 0, totalDurationSec: 0 };
        const isQualified =
          st.caseCount >= AI_GLASSES_REQUIRED_CASES &&
          st.paidCaseCount >= AI_GLASSES_REQUIRED_PAID_CASES &&
          st.totalDurationSec >= AI_GLASSES_REQUIRED_SECONDS;
        return {
          ...m,
          caseCount: st.caseCount,
          paidCaseCount: st.paidCaseCount,
          totalDurationSec: st.totalDurationSec,
          isQualified,
        };
      })
      .filter((row) => {
        if (creatorFilter === 'qualified') return row.isQualified;
        if (creatorFilter === 'active') return row.caseCount > 0;
        return true;
      })
      .sort((a, b) => {
        if (a.isQualified !== b.isQualified) return a.isQualified ? -1 : 1;
        if (b.caseCount !== a.caseCount) return b.caseCount - a.caseCount;
        return b.totalDurationSec - a.totalDurationSec;
      });
  }, [members, uploadStats, creatorFilter]);

  const qualifiedCreatorCount = useMemo(
    () =>
      members.filter((m) => {
        const st = uploadStats[m.uid];
        return (
          st &&
          st.caseCount >= AI_GLASSES_REQUIRED_CASES &&
          st.paidCaseCount >= AI_GLASSES_REQUIRED_PAID_CASES &&
          st.totalDurationSec >= AI_GLASSES_REQUIRED_SECONDS
        );
      }).length,
    [members, uploadStats]
  );

  const handleDownloadWaitlistCsv = () => {
    const headers = ['등록일', '이름', '소속/병원', '역할', '연락처', '이메일', 'AI안경지원', '유입경로'];
    const escapeCell = (v: string) => {
      const raw = String(v ?? '');
      // Excel CSV 수식 인젝션(=, +, -, @, 탭/개행 선행) 중화
      const safe = /^[\t\r\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = filteredWaitlist.map((w) => [
      w.createdAt ? new Date(w.createdAt).toLocaleString('ko-KR') : '-',
      w.name,
      w.org,
      WAITLIST_ROLE_LABEL[w.role] || w.role,
      w.phone,
      w.email,
      w.wantsAiGlasses ? '지원' : '미선택',
      w.source,
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(escapeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rabtube-waitlist-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (activeTab === 'marketplace') {
      loadMarketplaceData();
    }
  }, [activeTab, loadMarketplaceData]);

  const handleDeleteProduct = async (id: string, name: string) => {
    if (!confirm(`정말 '${name}' 상품을 삭제하시겠습니까?`)) return;
    try {
      await deleteDoc(doc(db, 'shop_products', id));
      alert('상품이 성공적으로 삭제되었습니다.');
      loadMarketplaceData();
    } catch (e: any) {
      alert(`삭제 실패: ${e.message}`);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProd.name || !newProd.category || !newProd.priceRab) {
      return alert('필수 항목을 입력해주세요.');
    }
    try {
      let finalImageUrl = newProd.imageUrl;
      if (adminImageFile) {
        finalImageUrl = await uploadGenericImage(adminImageFile, 'products');
      }

      const productData = {
        name: newProd.name,
        brand: newProd.brand || '',
        modelNumber: newProd.modelNumber || '',
        category: newProd.category,
        priceRab: Number(newProd.priceRab),
        priceCash: Number(newProd.priceCash || 0),
        stock: Number(newProd.stock || 0),
        unit: newProd.unit || '개',
        imageUrl: finalImageUrl,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      
      const docRef = await addDoc(collection(db, 'shop_products'), productData);
      
      if (linkedReqId) {
        await updateDoc(doc(db, 'product_requests', linkedReqId), {
          status: 'LISTED',
          linkedProductId: docRef.id,
          updatedAt: serverTimestamp(),
        });
      }
      
      alert('상품이 성공적으로 등록되었습니다.');
      setNewProd({
        name: '',
        brand: '',
        modelNumber: '',
        category: '',
        priceRab: 100,
        priceCash: 10000,
        stock: 50,
        unit: '개',
        imageUrl: '',
      });
      setAdminImageFile(null);
      setAdminImagePreview('');
      setLinkedReqId('');
      loadMarketplaceData();
    } catch (e: any) {
      alert(`등록 실패: ${e.message}`);
    }
  };

  const handleRequestStatusChange = async (reqId: string, newStatus: string) => {
    try {
      await updateDoc(doc(db, 'product_requests', reqId), {
        status: newStatus,
        updatedAt: serverTimestamp(),
      });
      alert('상태가 변경되었습니다.');
      loadMarketplaceData();
    } catch (e: any) {
      alert(`상태 변경 실패: ${e.message}`);
    }
  };

  const filteredMembers = members.filter(m => {
    const matchesSearch = searchQuery === '' ||
      m.name.includes(searchQuery) ||
      m.hospital?.includes(searchQuery) ||
      m.email?.includes(searchQuery) ||
      m.phoneNumber?.includes(searchQuery);

    const effStatus = m.status || 'pending';
    const matchesStatus = statusFilter === 'all' || effStatus === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const handleConfirmPending = async () => {
    setConfirmingPending(true);
    try {
      const n = await confirmAllPendingTransactions();
      setConfirmResult(`${n}건 확정 완료`);
      refresh();
      setTimeout(() => setConfirmResult(''), 3000);
    } catch (e: any) { setConfirmResult(`오류: ${e.message}`); }
    finally { setConfirmingPending(false); }
  };

  const handleStatusChange = async (uid: string, status: 'pending' | 'approved' | 'rejected' | 'deleted') => {
    if (!user) return;
    await updateMemberStatus(uid, status, user.uid);
    refresh();
  };

  const handleDeleteMemberClick = async (m: MemberWithBalance) => {
    if (!user) return;
    const confirmMsg = `정말 ${m.name} 원장님(이메일: ${m.email})의 계정을 영구 삭제하시겠습니까?\n\n삭제 시 회원 정보와 가입 시 등록된 휴대폰 번호 중복 방지 데이터가 완전히 소멸되며, 해당 번호로 재가입이 즉시 가능해집니다.`;
    if (!confirm(confirmMsg)) return;

    try {
      const { deleteMember } = await import('@/lib/adminService');
      await deleteMember(m.uid, m.phoneNumber, user.uid);
      alert('회원이 완전히 영구 삭제되었습니다.');
      refresh();
    } catch (e: any) {
      alert(`삭제 실패: ${e.message}`);
    }
  };

  const loadAdminMaterials = useCallback(async () => {
    const { getCustomMaterials } = await import('@/lib/firebaseService');
    const list = await getCustomMaterials();
    setAdminMaterials(list);
  }, []);

  useEffect(() => {
    if (activeTab === 'materials') {
      loadAdminMaterials();
    }
  }, [activeTab, loadAdminMaterials]);

  const handleAddMaterial = async () => {
    if (!newMaterialName.trim()) return;
    const { addCustomMaterial } = await import('@/lib/firebaseService');
    await addCustomMaterial(newMaterialName.trim());
    setNewMaterialName('');
    loadAdminMaterials();
  };

  const handleDeleteMaterial = async (name: string) => {
    if (!confirm(`'${name}' 재료를 삭제하시겠습니까?`)) return;
    const { deleteCustomMaterial } = await import('@/lib/firebaseService');
    await deleteCustomMaterial(name);
    loadAdminMaterials();
  };

  const fmtTime = (d: Date) => new Intl.DateTimeFormat('ko-KR', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(d instanceof Date ? d : new Date());

  if (authLoading || loading) return (
    <div className="flex items-center justify-center min-h-screen bg-[#EDF2F7]">
      <div className="w-6 h-6 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  if (!isAdmin) return null;

  const TABS = [
    { id: 'overview', label: '개요' },
    { id: 'waitlist', label: '사전 등록 · AI 안경' },
    { id: 'marketplace', label: '마켓플레이스 관리' },
    { id: 'members',  label: `회원 관리 (${members.length})` },
    { id: 'txs',      label: '트랜잭션 (실시간)' },
    { id: 'materials', label: '재료 관리' },
    { id: 'supply',   label: 'RAB 공급 현황' },
    { id: 'settings', label: '플랫폼 설정' },
    { id: 'simulator', label: '수수료 시뮬레이터' },
  ];

  return (
    <div className="min-h-screen bg-[#EDF2F7]">
      <div className="bg-white border-b-2 border-[#CBD5E1]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0B1F3A] text-white flex items-center justify-center shrink-0">
              <ShieldCheck size={16} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-[#0B1F3A] leading-tight">
                RabTube 관리자 콘솔
              </p>
              <p className="text-[11px] font-medium text-[#516178]">
                {profile?.name || '최고'} 관리자
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {confirmResult && (
              <span className="text-xs font-bold text-teal-700 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-lg">
                {confirmResult}
              </span>
            )}
            <Link
              href="/admin/users"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] bg-[#F8FAFC] hover:bg-slate-100 border-2 border-[#94A3B8] px-3 py-1.5 rounded-xl transition-colors"
            >
              <Users size={13} />
              <span>회원 승인</span>
            </Link>
            <Link
              href="/admin/cashout"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] bg-[#F8FAFC] hover:bg-slate-100 border-2 border-[#94A3B8] px-3 py-1.5 rounded-xl transition-colors"
            >
              <ArrowDownToLine size={13} />
              <span>출금·환전 관리</span>
            </Link>
            <button
              type="button"
              onClick={handleConfirmPending}
              disabled={confirmingPending}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-teal-600 hover:bg-teal-700 px-3 py-1.5 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              <CheckCircle size={13} />
              <span>{confirmingPending ? '처리 중…' : `Pending 확정 (${stats?.pendingTxCount ?? 0}건)`}</span>
            </button>
            <button
              type="button"
              onClick={refresh}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] bg-white hover:bg-slate-50 border-2 border-[#94A3B8] px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
            >
              <RefreshCw size={13} />
              <span>새로고침</span>
            </button>
          </div>
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">

        {error && (
          <div className="flex items-center gap-2 bg-rose-50 text-rose-700 text-sm font-semibold p-3.5 rounded-xl mb-5 border-2 border-rose-200">
            <AlertTriangle size={15} />{error}
          </div>
        )}

        <ScaleAlertsBanner />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <StatCard label="총 유통 RAB"     value={fmt(stats?.totalSupply ?? 0)}         sub={`평균 ${fmt(stats?.avgBalance ?? 0)} RAB/회원`}    color="#0B1F3A" />
          <StatCard label="누적 발행 RAB"   value={fmt(stats?.totalEverIssued ?? 0)}      sub={`소각 ${fmt(stats?.totalEverBurned ?? 0)} RAB`}    color="#0F766E" />
          <StatCard label="플랫폼 누적 수익" value={fmt(stats?.totalPlatformRevenue ?? 0)} sub={`오늘 트랜잭션 ${stats?.todayTxCount ?? 0}건`}    color="#1D4ED8" />
          <StatCard label="전체 회원"        value={fmt(stats?.totalMembers ?? 0)}         sub={`케이스 ${fmt(stats?.totalCases ?? 0)}개`}         color="#B45309" />
        </div>

        <div className="flex flex-wrap gap-1.5 mb-5 border-b-2 border-[#CBD5E1] pb-0.5">
          {TABS.map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as any)}
              className={`px-3.5 py-2 text-xs sm:text-sm font-bold border-b-2 -mb-[2px] transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'border-teal-600 text-[#0B1F3A]'
                  : 'border-transparent text-[#516178] hover:text-[#0B1F3A]'
              }`}
            >{t.label}</button>
          ))}
        </div>

        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="card p-5">
              <h3 className="text-sm font-medium text-slate-700 mb-4">RAB 공급 구성</h3>
              {[
                { label:'유통 중 (확정 잔액)', val: stats?.totalSupply ?? 0, color:'#7c5cbf', pct: stats ? Math.round((stats.totalSupply / Math.max(stats.totalEverIssued, 1)) * 100) : 0 },
                { label:'누적 소각 (소비)',    val: stats?.totalEverBurned ?? 0, color:'#e24b4a', pct: stats ? Math.round((stats.totalEverBurned / Math.max(stats.totalEverIssued, 1)) * 100) : 0 },
                { label:'플랫폼 수익',         val: stats?.totalPlatformRevenue ?? 0, color:'#1a9e75', pct: stats ? Math.round((stats.totalPlatformRevenue / Math.max(stats.totalEverIssued, 1)) * 100) : 0 },
              ].map(r => (
                <div key={r.label} className="mb-3">
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-500">{r.label}</span>
                    <span className="font-medium text-slate-700">{fmt(r.val)} RAB ({r.pct}%)</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all" style={{ width: `${r.pct}%`, background: r.color }} />
                  </div>
                </div>
              ))}
            </div>

            <div className="card p-5">
              <h3 className="text-sm font-medium text-slate-700 mb-4">대기 현황</h3>
              <div className="space-y-3">
                {[
                  { label:'Pending 트랜잭션', val: `${stats?.pendingTxCount ?? 0}건`, icon:<Clock size={14}/>, color:'text-amber-500', bg:'bg-amber-50' },
                  { label:'오늘 발생 트랜잭션', val: `${stats?.todayTxCount ?? 0}건`, icon:<TrendingUp size={14}/>, color:'text-blue-500', bg:'bg-blue-50' },
                  { label:'전체 회원', val: `${stats?.totalMembers ?? 0}명`, icon:<Users size={14}/>, color:'text-teal-600', bg:'bg-teal-50' },
                ].map(r => (
                  <div key={r.label} className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${r.bg} ${r.color}`}>
                      {r.icon}
                    </div>
                    <span className="text-sm text-slate-600 flex-1">{r.label}</span>
                    <span className="text-sm font-medium text-slate-800">{r.val}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="card lg:col-span-2 overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-50 flex items-center justify-between">
                <h3 className="text-sm font-medium text-slate-700">최근 트랜잭션 (실시간)</h3>
                <button onClick={() => setActiveTab('txs')} className="text-xs text-teal-600 hover:underline flex items-center gap-1">
                  전체 보기 <ChevronRight size={12} />
                </button>
              </div>
              <div>
                {recentTxs.slice(0, 8).map(tx => (
                  <div key={tx.id} className="flex items-center gap-3 px-5 py-2.5 border-b border-slate-50 hover:bg-slate-50 transition-colors">
                    <div className={`text-xs font-medium w-24 shrink-0 ${TX_COLOR[tx.type] ?? 'text-slate-500'}`}>
                      {TX_LABELS[tx.type]}
                    </div>
                    <div className="text-xs text-slate-400 truncate flex-1">{tx.description}</div>
                    <div className={`text-xs font-medium w-20 text-right shrink-0 ${tx.amount > 0 ? 'text-teal-600' : 'text-red-500'}`}>
                      {tx.amount > 0 ? '+' : ''}{tx.amount} RAB
                    </div>
                    <div className="text-[11px] text-slate-300 w-28 text-right shrink-0">
                      {fmtTime(tx.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'waitlist' && (
          <div className="space-y-6">
            {/* 상단 요약 KPI */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white rounded-2xl border-2 border-[#94A3B8] p-5">
                <p className="text-[11px] font-bold text-[#516178] mb-1">랜딩 사전 등록</p>
                <p className="text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                  {waitlistItems.length.toLocaleString()}명
                </p>
                <p className="text-[11px] text-[#516178] mt-1">landing.html / 홍보영상 유입 전체</p>
              </div>
              <div className="bg-white rounded-2xl border-2 border-[#94A3B8] p-5">
                <p className="text-[11px] font-bold text-[#516178] mb-1">AI 안경 무료 임대 지원</p>
                <p className="text-2xl font-extrabold text-teal-700 tabular-nums">
                  {waitlistItems.filter((w) => w.wantsAiGlasses).length.toLocaleString()}명
                </p>
                <p className="text-[11px] text-[#516178] mt-1">사전 등록 시 이벤트 지원 체크</p>
              </div>
              <div className="bg-white rounded-2xl border-2 border-[#94A3B8] p-5">
                <p className="text-[11px] font-bold text-[#516178] mb-1">가입 회원 중 자격 달성</p>
                <p className="text-2xl font-extrabold text-blue-700 tabular-nums">
                  {qualifiedCreatorCount.toLocaleString()}명
                </p>
                <p className="text-[11px] text-[#516178] mt-1">업로드 10건(유료 5건 이상) · 누적 영상 30분 이상</p>
              </div>
            </div>

            {waitlistError && (
              <div className="flex items-center gap-2 bg-rose-50 text-rose-700 border-2 border-rose-200 rounded-xl p-3.5 text-xs font-semibold">
                <AlertTriangle size={15} />
                <span>{waitlistError}</span>
              </div>
            )}

            {/* 섹션 A: 랜딩 사전 등록자 목록 */}
            <div className="bg-white rounded-2xl border-2 border-[#94A3B8] overflow-hidden">
              <div className="px-5 py-4 border-b-2 border-[#CBD5E1] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Glasses size={18} className="text-teal-700 shrink-0" />
                  <div>
                    <h3 className="text-sm font-extrabold text-[#0B1F3A]">
                      랜딩 사전 등록 · AI 안경 지원자 ({filteredWaitlist.length}명)
                    </h3>
                    <p className="text-[11px] text-[#516178]">
                      홍보영상 및 랜딩페이지 사전 등록 내역입니다.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search
                      size={13}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={waitlistSearch}
                      onChange={(e) => setWaitlistSearch(e.target.value)}
                      placeholder="이름 · 병원 · 이메일 · 연락처"
                      className="pl-8 pr-3 py-1.5 text-xs bg-white border-2 border-[#94A3B8] rounded-xl focus:outline-none focus:border-[#0B1F3A] w-52"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setOnlyAiGlasses((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border-2 transition-colors cursor-pointer ${
                      onlyAiGlasses
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-white text-[#516178] border-[#94A3B8] hover:border-[#0B1F3A]'
                    }`}
                  >
                    AI 안경 지원자만
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadWaitlistCsv}
                    disabled={filteredWaitlist.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white transition-colors cursor-pointer disabled:opacity-40"
                  >
                    <Download size={13} />
                    <span>CSV 다운로드</span>
                  </button>
                  <button
                    type="button"
                    onClick={loadWaitlistAndEligibility}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-white border-2 border-[#94A3B8] hover:border-[#0B1F3A] text-[#0B1F3A] cursor-pointer"
                  >
                    <RefreshCw size={12} />
                    <span>새로고침</span>
                  </button>
                </div>
              </div>

              {waitlistLoading ? (
                <div className="py-12 flex items-center justify-center">
                  <div className="w-5 h-5 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : filteredWaitlist.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#516178]">
                  조건에 맞는 사전 등록 내역이 없습니다.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b-2 border-[#CBD5E1] text-[#516178] font-bold">
                        <th className="px-4 py-2.5 whitespace-nowrap">등록일</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">이름</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">소속 / 병원</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">참여 역할</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">연락처</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">이메일</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">AI 안경</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">유입 경로</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#CBD5E1]">
                      {filteredWaitlist.map((w) => (
                        <tr key={w.id} className="hover:bg-[#F8FAFC] transition-colors">
                          <td className="px-4 py-3 text-[#516178] tabular-nums whitespace-nowrap">
                            {w.createdAt ? new Date(w.createdAt).toLocaleDateString('ko-KR') : '-'}
                          </td>
                          <td className="px-4 py-3 font-bold text-[#0B1F3A] whitespace-nowrap">
                            {w.name}
                          </td>
                          <td className="px-4 py-3 text-[#334155]">{w.org || '-'}</td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[#334155] font-semibold">
                              {WAITLIST_ROLE_LABEL[w.role] || w.role}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[#0B1F3A] tabular-nums whitespace-nowrap">
                            {w.phone}
                          </td>
                          <td className="px-4 py-3 text-[#516178]">{w.email}</td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {w.wantsAiGlasses ? (
                              <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 font-bold">
                                무료 임대 지원
                              </span>
                            ) : (
                              <span className="text-slate-400">미선택</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-400 whitespace-nowrap">{w.source}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 섹션 B: 가입 회원별 AI 안경 무료 임대 자격 달성 현황 */}
            <div className="bg-white rounded-2xl border-2 border-[#94A3B8] overflow-hidden">
              <div className="px-5 py-4 border-b-2 border-[#CBD5E1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-[#0B1F3A]">
                    정회원 AI 안경 무료 임대 자격 현황
                  </h3>
                  <p className="text-[11px] text-[#516178] mt-0.5">
                    자격 요건: 회원가입 · 업로드 10건 이상 · 유료 영상 5건 이상 · 누적 영상 시간 30분 이상
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {[
                    { id: 'qualified', label: `자격 달성 (${qualifiedCreatorCount})` },
                    { id: 'active', label: '업로드 1건 이상' },
                    { id: 'all', label: `전체 회원 (${members.length})` },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCreatorFilter(f.id as any)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border-2 transition-colors cursor-pointer ${
                        creatorFilter === f.id
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-white text-[#516178] border-[#94A3B8] hover:border-[#0B1F3A]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {creatorEligibilityRows.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#516178]">
                  해당 조건의 회원이 없습니다.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b-2 border-[#CBD5E1] text-[#516178] font-bold">
                        <th className="px-4 py-2.5 whitespace-nowrap">이름 / 이메일</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">병원명</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">연락처</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">업로드 건수</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">유료 건수</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">누적 영상 시간</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">자격 판정</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#CBD5E1]">
                      {creatorEligibilityRows.map((row) => {
                        const mins = Math.floor(row.totalDurationSec / 60);
                        const secs = Math.floor(row.totalDurationSec % 60);
                        return (
                          <tr key={row.uid} className="hover:bg-[#F8FAFC] transition-colors">
                            <td className="px-4 py-3">
                              <p className="font-bold text-[#0B1F3A]">{row.name}</p>
                              <p className="text-[11px] text-[#516178]">{row.email}</p>
                            </td>
                            <td className="px-4 py-3 text-[#334155] font-medium">
                              {row.hospital || '-'}
                            </td>
                            <td className="px-4 py-3 font-mono text-[#0B1F3A] tabular-nums whitespace-nowrap">
                              {row.phoneNumber || '-'}
                            </td>
                            <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                              <span
                                className={`font-bold ${
                                  row.caseCount >= AI_GLASSES_REQUIRED_CASES
                                    ? 'text-teal-700'
                                    : 'text-[#0B1F3A]'
                                }`}
                              >
                                {row.caseCount}건
                              </span>{' '}
                              <span className="text-slate-400">/ 10건</span>
                            </td>
                            <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                              <span
                                className={`font-bold ${
                                  row.paidCaseCount >= AI_GLASSES_REQUIRED_PAID_CASES
                                    ? 'text-teal-700'
                                    : 'text-[#0B1F3A]'
                                }`}
                              >
                                {row.paidCaseCount}건
                              </span>{' '}
                              <span className="text-slate-400">/ 5건</span>
                            </td>
                            <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                              <span
                                className={`font-bold ${
                                  row.totalDurationSec >= AI_GLASSES_REQUIRED_SECONDS
                                    ? 'text-teal-700'
                                    : 'text-[#0B1F3A]'
                                }`}
                              >
                                {mins}분 {secs}초
                              </span>{' '}
                              <span className="text-slate-400">/ 30분</span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              {row.isQualified ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 font-bold">
                                  <CheckCircle size={12} />
                                  자격 달성
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-[#516178] font-semibold">
                                  진행 중
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'members' && (
          <div>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3">
                <div className="relative w-64">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    className="input-field pl-8 text-xs py-1.5"
                    placeholder="이름, 병원명, 이메일, 연락처 검색"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                  />
                </div>
                <span className="text-xs text-slate-400">검색 결과 {filteredMembers.length}명</span>
              </div>

              <div className="flex items-center gap-1 bg-slate-200/60 p-0.5 rounded-lg border border-slate-200">
                {[
                  { id: 'all', label: '전체' },
                  { id: 'pending', label: '승인 대기' },
                  { id: 'approved', label: '승인 완료' },
                  { id: 'rejected', label: '반려/정지' },
                  { id: 'deleted', label: '삭제됨' },
                ].map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => setStatusFilter(tab.id as any)}
                    className={`px-3 py-1 rounded-[6px] text-[11px] font-semibold transition-all ${
                      statusFilter === tab.id
                        ? 'bg-white text-teal-800 shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    {['이름/이메일', '병원명', '연락처', '지역', 'RAB 잔액', '누적획득', '누적소비', '상태', '회원작업'].map(h => (
                      <th key={h} className="px-4 py-2.5 text-left text-[11px] font-medium text-slate-400 uppercase tracking-wide whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredMembers.map(m => (
                    <tr key={m.uid} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-slate-700 text-blue-300 text-xs font-semibold flex items-center justify-center shrink-0">
                            {m.name?.slice(0, 1)}
                          </div>
                          <div>
                            <p className="text-xs font-medium text-slate-800">{m.name}</p>
                            <p className="text-[10px] text-slate-400">{m.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 font-medium">{m.hospital}</td>
                      <td className="px-4 py-3 text-xs text-slate-500 font-mono whitespace-nowrap">{m.phoneNumber || '-'}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{m.region}</td>
                      <td className="px-4 py-3">
                        <span className="text-sm font-medium text-slate-800">{fmt(m.balance)}</span>
                        <span className="text-[10px] text-amber-500 ml-1">RAB</span>
                        {m.pendingBalance > 0 && (
                          <span className="text-[10px] text-amber-400 ml-1">(+{fmt(m.pendingBalance)}↻)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-teal-600">+{fmt(m.totalEarned)}</td>
                      <td className="px-4 py-3 text-xs text-red-400">-{fmt(m.totalSpent)}</td>
                      <td className="px-4 py-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded tracking-wide ${
                          m.status === 'approved' ? 'bg-teal-50 text-teal-700' :
                          m.status === 'rejected' ? 'bg-rose-50 text-rose-600' :
                          m.status === 'deleted'  ? 'bg-slate-100 text-slate-600' :
                          'bg-amber-50 text-amber-600'
                        }`}>
                          {m.status === 'approved' ? '승인 완료' : m.status === 'rejected' ? '반려/정지' : m.status === 'deleted' ? '삭제됨' : '승인 대기'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            onClick={() => setAdjustTarget(m)}
                            className="text-[11px] px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors font-medium border border-slate-200"
                            title="RAB 수동 지급 및 차감"
                          >
                            RAB 조정
                          </button>
                          
                          {(!m.status || m.status === 'pending') && (
                            <>
                              <button
                                onClick={() => handleStatusChange(m.uid, 'approved')}
                                className="text-[11px] px-2.5 py-1 rounded-md bg-teal-600 text-white hover:bg-teal-700 transition-colors font-semibold"
                              >
                                승인
                              </button>
                              <button
                                onClick={() => handleStatusChange(m.uid, 'rejected')}
                                className="text-[11px] px-2.5 py-1 rounded-md bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors font-medium border border-rose-100"
                              >
                                반려
                              </button>
                            </>
                          )}

                          {m.status === 'approved' && (
                            <button
                              onClick={() => handleStatusChange(m.uid, 'rejected')}
                              className="text-[11px] px-2.5 py-1 rounded-md bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors border border-amber-200"
                            >
                              정지
                            </button>
                          )}

                          {(m.status === 'rejected' || m.status === 'deleted') && (
                            <button
                              onClick={() => handleStatusChange(m.uid, 'approved')}
                              className="text-[11px] px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors border border-blue-200 font-medium"
                            >
                              재승인
                            </button>
                          )}

                          <button
                            onClick={() => handleStatusChange(m.uid, 'deleted')}
                            className="text-[11px] px-2 py-1 rounded-md bg-slate-50 hover:bg-slate-100 text-slate-600 transition-colors border border-slate-200 font-medium ml-auto"
                            title="회원 데이터 유지한 채 계정 비활성화"
                          >
                            비활성화
                          </button>

                          <button
                            onClick={() => handleDeleteMemberClick(m)}
                            className="text-[11px] px-2 py-1 rounded-md bg-red-50 hover:bg-red-100 text-red-600 transition-colors border border-red-200 font-medium"
                            title="회원 데이터 영구 삭제"
                          >
                            영구삭제
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'txs' && (
          <div className="card overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-medium text-slate-700">전체 트랜잭션 (실시간 · 최근 50건)</h3>
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse" />
                <span className="text-[11px] text-teal-600">Live</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    {['시각', '유형', '금액', '잔액후', '상태', '설명', 'UserID'].map(h => (
                      <th key={h} className="px-4 py-2.5 text-left font-medium text-[10px] text-slate-400 uppercase tracking-wide whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {recentTxs.map(tx => (
                    <tr key={tx.id} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-2.5 text-slate-400 whitespace-nowrap">{fmtTime(tx.createdAt)}</td>
                      <td className={`px-4 py-2.5 font-medium whitespace-nowrap ${TX_COLOR[tx.type] ?? 'text-slate-500'}`}>
                        {TX_LABELS[tx.type]}
                      </td>
                      <td className={`px-4 py-2.5 font-medium whitespace-nowrap ${tx.amount > 0 ? 'text-teal-600' : 'text-red-500'}`}>
                        {tx.amount > 0 ? '+' : ''}{tx.amount} RAB
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{tx.balanceAfter} RAB</td>
                      <td className="px-4 py-2.5">
                        <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded uppercase ${
                          tx.status === 'confirmed' ? 'bg-teal-50 text-teal-700' :
                          tx.status === 'pending'   ? 'bg-amber-50 text-amber-600' :
                          'bg-red-50 text-red-500'
                        }`}>{tx.status}</span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 max-w-[200px] truncate">{tx.description}</td>
                      <td className="px-4 py-2.5 text-slate-300 font-mono text-[10px]">{tx.userId?.slice(0, 8)}…</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'supply' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { label:'소각률 (소비/발행)', val: stats ? `${Math.round((stats.totalEverBurned / Math.max(stats.totalEverIssued, 1)) * 100)}%` : '-', good: true, desc:'목표: 15% 이상' },
              { label:'유통 공급량',        val: fmt(stats?.totalSupply ?? 0) + ' RAB', good: true, desc:'확정 잔액 합계' },
              { label:'평균 회원 잔액',     val: fmt(stats?.avgBalance ?? 0) + ' RAB', good: (stats?.avgBalance ?? 0) > 20, desc:'권장: 25 RAB 이상' },
            ].map(r => (
              <div key={r.label} className="card p-5">
                <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wide mb-3">{r.label}</p>
                <p className={`text-2xl font-medium mb-1 ${r.good ? 'text-teal-600' : 'text-red-500'}`}>{r.val}</p>
                <p className="text-xs text-slate-400">{r.desc}</p>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'materials' && (
          <div className="card p-6">
            <div className="flex items-center justify-between mb-5 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">임상 사용 재료 관리</h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  원장님들이 케이스 업로드 시 선택할 수 있는 치과 재료 목록을 추가하거나 삭제할 수 있습니다.
                </p>
              </div>
            </div>

            <div className="flex gap-3 mb-6 bg-slate-50 p-4 rounded-xl border border-slate-100">
              <input
                type="text"
                className="input-field flex-1"
                placeholder="추가할 재료명 입력 (예: Osstem TS IV)"
                value={newMaterialName}
                onChange={e => setNewMaterialName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') handleAddMaterial();
                }}
              />
              <button
                onClick={handleAddMaterial}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-xl transition-colors shrink-0"
              >
                + 재료 추가
              </button>
            </div>

            <div className="space-y-4">
              <div className="relative max-w-xs">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  className="input-field pl-8"
                  placeholder="재료 검색"
                  value={materialSearch}
                  onChange={e => setMaterialSearch(e.target.value)}
                />
              </div>

              <div className="max-h-[50vh] overflow-y-auto border border-slate-100 rounded-xl bg-white p-4">
                <div className="flex flex-wrap gap-2">
                  {adminMaterials
                    .filter(m => m.toLowerCase().includes(materialSearch.toLowerCase()))
                    .map(m => (
                      <div
                        key={m}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:border-slate-300 transition-all group"
                      >
                        <span>{m}</span>
                        <button
                          onClick={() => handleDeleteMaterial(m)}
                          className="text-slate-400 hover:text-red-600 p-0.5 rounded-md hover:bg-slate-200 transition-colors font-bold"
                          title="재료 삭제"
                        >
                          &times;
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'marketplace' && (
          <div className="space-y-6">
            <div className="flex gap-4 border-b pb-3 border-slate-200">
              <button
                onClick={() => setMarketSubTab('products')}
                className={`px-4 py-2 text-sm font-semibold rounded-xl transition ${
                  marketSubTab === 'products'
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                쇼핑몰 상품 관리 ({shopProducts.length})
              </button>
              <button
                onClick={() => setMarketSubTab('requests')}
                className={`px-4 py-2 text-sm font-semibold rounded-xl transition ${
                  marketSubTab === 'requests'
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                원장님 수요 요청 관리 ({productRequests.length})
              </button>
            </div>

            {marketLoading && (
              <div className="py-12 text-center text-slate-500">
                <div className="w-6 h-6 border-2 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                불러오는 중...
              </div>
            )}

            {!marketLoading && marketSubTab === 'products' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* 상품 등록 폼 */}
                <div className="lg:col-span-1">
                  <div className="card p-6 bg-white border border-slate-100 rounded-2xl shadow-sm">
                    <h3 className="text-base font-bold text-slate-800 mb-4 pb-2 border-b">새 상품 등록</h3>
                    <form onSubmit={handleCreateProduct} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">상품명 *</label>
                        <input
                          type="text"
                          required
                          placeholder="예) 오스템 임플란트 TS III SA"
                          className="w-full px-3 py-2 border rounded-xl text-sm focus:ring-2 focus:ring-teal-500"
                          value={newProd.name}
                          onChange={e => setNewProd({ ...newProd, name: e.target.value })}
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">브랜드</label>
                          <input
                            type="text"
                            placeholder="예) 오스템"
                            className="w-full px-3 py-2 border rounded-xl text-sm"
                            value={newProd.brand}
                            onChange={e => setNewProd({ ...newProd, brand: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">모델명</label>
                          <input
                            type="text"
                            placeholder="예) TS III"
                            className="w-full px-3 py-2 border rounded-xl text-sm"
                            value={newProd.modelNumber}
                            onChange={e => setNewProd({ ...newProd, modelNumber: e.target.value })}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">카테고리 *</label>
                          <select
                            required
                            className="w-full px-2 py-2 border rounded-xl text-sm focus:ring-2 focus:ring-teal-500 text-slate-700"
                            value={newProd.category}
                            onChange={e => setNewProd({ ...newProd, category: e.target.value })}
                          >
                            <option value="">선택해주세요</option>
                            <option value="임플란트_부속">임플란트 부속</option>
                            <option value="레진_수복재료">레진 수복재료</option>
                            <option value="인상재_석고">인상재 석고</option>
                            <option value="근관치료재료">근관치료재료</option>
                            <option value="소독_위생용품">소독 위생용품</option>
                            <option value="기타">기타</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">규격 단위</label>
                          <input
                            type="text"
                            placeholder="예) 개, 박스, 세트"
                            className="w-full px-3 py-2 border rounded-xl text-sm"
                            value={newProd.unit}
                            onChange={e => setNewProd({ ...newProd, unit: e.target.value })}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">RAB 가격 *</label>
                          <input
                            type="number"
                            required
                            min="1"
                            className="w-full px-3 py-2 border rounded-xl text-sm"
                            value={newProd.priceRab}
                            onChange={e => setNewProd({ ...newProd, priceRab: Number(e.target.value) })}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">참고 현금가(₩)</label>
                          <input
                            type="number"
                            min="0"
                            className="w-full px-3 py-2 border rounded-xl text-sm"
                            value={newProd.priceCash}
                            onChange={e => setNewProd({ ...newProd, priceCash: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">초기 재고량</label>
                          <input
                            type="number"
                            min="0"
                            className="w-full px-3 py-2 border rounded-xl text-sm"
                            value={newProd.stock}
                            onChange={e => setNewProd({ ...newProd, stock: Number(e.target.value) })}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">이미지 (첨부 또는 URL)</label>
                          <div className="space-y-3">
                            <div className="flex items-center gap-4">
                              <label className="relative cursor-pointer bg-white border border-slate-300 rounded-md px-4 py-2 flex items-center gap-2 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-teal-500">
                                <ImagePlus size={18} className="text-slate-500" />
                                <span className="text-sm font-medium text-slate-700">이미지 첨부</span>
                                <input
                                  type="file"
                                  className="sr-only"
                                  accept="image/*"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                      setAdminImageFile(file);
                                      setAdminImagePreview(URL.createObjectURL(file));
                                      setNewProd({...newProd, imageUrl: ''});
                                    }
                                  }}
                                />
                              </label>
                              {adminImagePreview && (
                                <div className="relative inline-block">
                                  <img src={adminImagePreview} alt="Preview" className="h-16 w-16 object-cover rounded-md border border-slate-200" />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAdminImageFile(null);
                                      setAdminImagePreview('');
                                    }}
                                    className="absolute -top-2 -right-2 bg-white rounded-full p-0.5 shadow-md border border-slate-200 hover:bg-slate-100"
                                  >
                                    <X size={14} className="text-slate-600" />
                                  </button>
                                </div>
                              )}
                            </div>
                            
                            {!adminImagePreview && (
                              <input
                                type="text"
                                placeholder="또는 이미지 URL을 입력하세요"
                                className="w-full px-3 py-2 border rounded-xl text-sm"
                                value={newProd.imageUrl}
                                onChange={e => setNewProd({ ...newProd, imageUrl: e.target.value })}
                              />
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 연동할 수요 요청 글 선택 */}
                      <div className="pt-2">
                        <label className="block text-xs font-semibold text-teal-600 mb-1">
                          수요 요청 연동 및 상태 변경 (선택)
                        </label>
                        <select
                          className="w-full px-2 py-2 border border-teal-200 rounded-xl text-xs bg-teal-50/30 text-slate-700"
                          value={linkedReqId}
                          onChange={e => setLinkedReqId(e.target.value)}
                        >
                          <option value="">연동하지 않음 (일반 신규 상품)</option>
                          {productRequests
                            .filter(r => r.status !== 'LISTED')
                            .map(r => (
                              <option key={r.id} value={r.id}>
                                [{r.upvoteCount}공감] {r.title} ({r.category})
                              </option>
                            ))}
                        </select>
                        <p className="text-[10px] text-teal-600/80 mt-1">
                          * 상품 등록과 동시에 해당 요청 글이 &apos;입점 완료&apos; 상태로 전환됩니다.
                        </p>
                      </div>

                      <button
                        type="submit"
                        className="w-full py-2.5 bg-teal-600 text-white rounded-xl text-sm font-bold hover:bg-teal-700 mt-4 transition shadow-sm"
                      >
                        쇼핑몰 입점 등록하기
                      </button>
                    </form>
                  </div>
                </div>

                {/* 상품 목록 및 삭제 기능 */}
                <div className="lg:col-span-2">
                  <div className="card p-6 bg-white border border-slate-100 rounded-2xl shadow-sm">
                    <h3 className="text-base font-bold text-slate-800 mb-4 pb-2 border-b">입점 상품 목록 ({shopProducts.length})</h3>
                    {shopProducts.length === 0 ? (
                      <div className="text-center py-12 text-slate-400">등록된 쇼핑몰 상품이 없습니다.</div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left text-slate-500">
                          <thead className="text-xs text-slate-700 uppercase bg-slate-50 border-b">
                            <tr>
                              <th className="px-4 py-3">상품명 / 카테고리</th>
                              <th className="px-4 py-3">브랜드 / 모델</th>
                              <th className="px-4 py-3">RAB / KRW 가격</th>
                              <th className="px-4 py-3">재고</th>
                              <th className="px-4 py-3 text-center">관리</th>
                            </tr>
                          </thead>
                          <tbody>
                            {shopProducts.map(p => (
                              <tr key={p.id} className="bg-white border-b hover:bg-slate-50/50">
                                <td className="px-4 py-3 font-semibold text-slate-900">
                                  <div>{p.name}</div>
                                  <div className="text-xs font-normal text-slate-400">{p.category}</div>
                                </td>
                                <td className="px-4 py-3">
                                  <div>{p.brand || '-'}</div>
                                  <div className="text-xs text-slate-400">{p.modelNumber || '-'}</div>
                                </td>
                                <td className="px-4 py-3 font-semibold">
                                  <div className="text-teal-600">{p.priceRab?.toLocaleString()} RAB</div>
                                  <div className="text-xs text-slate-400">₩{p.priceCash?.toLocaleString()}</div>
                                </td>
                                <td className="px-4 py-3">
                                  {p.stock}{p.unit || '개'}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  <button
                                    onClick={() => handleDeleteProduct(p.id, p.name)}
                                    className="px-3 py-1.5 bg-rose-50 text-rose-600 rounded-lg text-xs font-semibold hover:bg-rose-100 transition"
                                  >
                                    삭제
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {!marketLoading && marketSubTab === 'requests' && (
              <div className="card p-6 bg-white border border-slate-100 rounded-2xl shadow-sm">
                <h3 className="text-base font-bold text-slate-800 mb-4 pb-2 border-b">
                  원장님 수요 조사 / 입점 요청 관리 ({productRequests.length})
                </h3>
                {productRequests.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">접수된 상품등록 요청글이 없습니다.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left text-slate-500">
                      <thead className="text-xs text-slate-700 uppercase bg-slate-50 border-b">
                        <tr>
                          <th className="px-4 py-3">공감</th>
                          <th className="px-4 py-3">요청 제품 / 설명</th>
                          <th className="px-4 py-3">소요량</th>
                          <th className="px-4 py-3">선호 모델</th>
                          <th className="px-4 py-3">신청일</th>
                          <th className="px-4 py-3">입점 상태 관리</th>
                        </tr>
                      </thead>
                      <tbody>
                        {productRequests.map(r => (
                          <tr key={r.id} className="bg-white border-b hover:bg-slate-50/50">
                            <td className="px-4 py-3">
                              <span className="inline-flex items-center justify-center px-2 py-1 text-xs font-bold leading-none text-teal-800 bg-teal-100 rounded-full">
                                {r.upvoteCount || 0} 공감
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-bold text-slate-800">{r.title}</div>
                              <div className="text-xs text-slate-400 max-w-md block break-words whitespace-normal">{r.description}</div>
                              <div className="text-[10px] text-slate-400 font-normal mt-0.5">카테고리: {r.category}</div>
                            </td>
                            <td className="px-4 py-3">
                              {r.quantity}{r.unit}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <div>브랜드: {r.preferredBrand || '-'}</div>
                              <div>모델: {r.preferredModel || '-'}</div>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-400 font-semibold">
                              {new Date(r.createdAt).toLocaleDateString('ko-KR')}
                            </td>
                            <td className="px-4 py-3">
                              <select
                                className={`text-xs font-semibold px-2 py-1.5 border rounded-lg focus:ring-1 focus:ring-teal-500 text-slate-700 ${
                                  r.status === 'LISTED'
                                    ? 'bg-teal-50 text-teal-700 border-teal-200'
                                    : r.status === 'REJECTED'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}
                                value={r.status || 'OPEN'}
                                onChange={e => handleRequestStatusChange(r.id, e.target.value)}
                              >
                                <option value="OPEN">수요 조사 중</option>
                                <option value="REVIEWING">입점 검토 중</option>
                                <option value="LISTED">입점 완료</option>
                                <option value="REJECTED">입점 보류</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── SETTINGS ── */}
        {/* ── SETTINGS ── */}
        {activeTab === 'settings' && (
          <div className="max-w-xl">
            <div className="card p-6">
              <h3 className="text-sm font-medium text-slate-800 mb-5">수수료 및 정산 설정</h3>
              <div className="mb-6">
                <label className="block text-xs font-medium text-slate-500 mb-2">
                  플랫폼 수수료율 (%)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    className="input-field w-32"
                    value={commissionRate}
                    onChange={e => setCommissionRate(Number(e.target.value))}
                  />
                  <span className="text-sm text-slate-600">%</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-2">
                  데이터 열람 시 업로더에게 지급되는 정산금에서 차감될 수수료 비율입니다.
                  예: 30% 설정 시 업로더가 70% 수익을 가져갑니다. 변경 시점 이후의 결제부터 적용됩니다.
                </p>
              </div>
              <div className="border-t border-slate-100 pt-5 text-right">
                <button
                  onClick={handleSaveSettings}
                  disabled={savingSettings}
                  className="px-4 py-2 bg-teal-600 text-white text-sm font-medium rounded-xl hover:bg-teal-700 disabled:opacity-50"
                >
                  {savingSettings ? '저장 중...' : '저장하기'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── SIMULATOR ── */}
        {activeTab === 'simulator' && (
          <div className="max-w-5xl">
            <div className="mb-6">
              <h2 className="text-lg font-bold text-slate-800">플랫폼 수수료 최적화 시뮬레이터</h2>
              <p className="text-sm text-slate-500 mt-1">업로드 보상, 과금, 시청 수수료율 등을 조정하여 플랫폼의 순수익과 크리에이터 수익을 시뮬레이션 해보세요.</p>
            </div>
            <FeeSimulator />
          </div>
        )}
      </main>

      {/* RAB 조정 모달 */}
      {adjustTarget && (
        <AdjustModal
          member={adjustTarget}
          onClose={() => setAdjustTarget(null)}
          onDone={refresh}
        />
      )}
    </div>
  );
}
