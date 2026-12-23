'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle,
  XCircle,
  Clock,
  RefreshCw,
  ArrowDownToLine,
  ChevronRight,
  AlertCircle,
  Search,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import {
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { formatKrw } from '@/lib/settlementService';
import type { KrwSettlementRecord, SettlementStatus } from '@/types';

const STATUS_STYLE: Record<
  SettlementStatus,
  { bg: string; text: string; border: string; label: string }
> = {
  pending: {
    bg: 'bg-amber-50',
    text: 'text-amber-800',
    border: 'border-amber-200',
    label: '정산 대기',
  },
  approved: {
    bg: 'bg-blue-50',
    text: 'text-blue-700',
    border: 'border-blue-200',
    label: '승인 완료',
  },
  paid: {
    bg: 'bg-teal-50',
    text: 'text-teal-700',
    border: 'border-teal-200',
    label: '지급 완료',
  },
  rejected: {
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    border: 'border-rose-200',
    label: '반려',
  },
};

export default function AdminSettlementsPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const router = useRouter();

  const [allRequests, setAllRequests] = useState<KrwSettlementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<KrwSettlementRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [processing, setProcessing] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!authLoading && (!user || profile?.role !== 'admin')) router.push('/');
  }, [user, authLoading, profile, router]);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    try {
      const q = query(
        collection(db, 'settlements'),
        orderBy('createdAt', 'desc'),
        limit(200)
      );
      const snap = await getDocs(q);
      const all: KrwSettlementRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          creatorId: String(data.creatorId || ''),
          creatorName: data.creatorName,
          creatorEmail: data.creatorEmail,
          period: String(data.period || ''),
          paymentIds: Array.isArray(data.paymentIds) ? data.paymentIds : [],
          paymentCount: Number(data.paymentCount ?? 0),
          grossTotalKrw: Number(data.grossTotalKrw ?? 0),
          vatTotalKrw: Number(data.vatTotalKrw ?? 0),
          pgFeeTotalKrw: Number(data.pgFeeTotalKrw ?? 0),
          netSalesTotalKrw: Number(data.netSalesTotalKrw ?? 0),
          platformFeeKrw: Number(data.platformFeeKrw ?? 0),
          creatorGrossKrw: Number(data.creatorGrossKrw ?? 0),
          taxType: data.taxType === 'personal_3_3' ? 'personal_3_3' : 'business_invoice',
          withholdingTaxKrw: Number(data.withholdingTaxKrw ?? 0),
          creatorPayoutKrw: Number(data.creatorPayoutKrw ?? 0),
          bankName: String(data.bankName || ''),
          accountNumber: String(data.accountNumber || ''),
          accountHolder: String(data.accountHolder || ''),
          businessNumber: data.businessNumber,
          status: (data.status || 'pending') as SettlementStatus,
          adminNote: data.adminNote,
          createdAt: (data.createdAt as Timestamp)?.toDate?.() ?? new Date(),
          paidAt: data.paidAt ? (data.paidAt as Timestamp)?.toDate?.() ?? null : null,
        };
      });
      setAllRequests(all);
    } catch (err) {
      console.error('Failed to fetch settlements:', err);
      setToast({ type: 'error', message: '원화 정산 신청 목록을 불러오지 못했습니다.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (profile?.role === 'admin') fetchRequests();
  }, [profile, fetchRequests]);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const handleMarkPaid = async (req: KrwSettlementRecord) => {
    if (!user) return;
    if (
      !confirm(
        `${req.accountHolder}님께 실지급액 ${formatKrw(req.creatorPayoutKrw)} 원화 계좌 입금 완료 처리하시겠습니까?`
      )
    ) {
      return;
    }
    setProcessing(req.id);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/admin/settlements/${encodeURIComponent(req.id)}/decision`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ action: 'paid' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || '지급 완료 처리 실패');
      showToast('success', `${req.accountHolder}님 원화 정산 지급 완료 처리되었습니다.`);
      await fetchRequests();
      setSelected(null);
    } catch (e: any) {
      showToast('error', e?.message || '지급 완료 처리 중 오류가 발생했습니다.');
    } finally {
      setProcessing('');
    }
  };

  const handleReject = async (req: KrwSettlementRecord) => {
    if (!user) return;
    if (!rejectReason.trim()) {
      showToast('error', '반려 사유를 입력해 주세요.');
      return;
    }
    setProcessing(req.id);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/admin/settlements/${encodeURIComponent(req.id)}/decision`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ action: 'rejected', adminNote: rejectReason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || '반려 처리 실패');
      showToast(
        'success',
        `${req.accountHolder}님 정산 신청이 반려되었으며 연결된 결제 ${data.releasedPayments ?? 0}건이 재신청 가능 상태로 복원되었습니다.`
      );
      await fetchRequests();
      setSelected(null);
      setRejectReason('');
    } catch (e: any) {
      showToast('error', e?.message || '반려 처리 중 오류가 발생했습니다.');
    } finally {
      setProcessing('');
    }
  };

  const counts = useMemo(() => {
    const map = { all: allRequests.length, pending: 0, approved: 0, paid: 0, rejected: 0 };
    allRequests.forEach((r) => {
      if (r.status in map) map[r.status as keyof typeof map] += 1;
    });
    return map;
  }, [allRequests]);

  const pendingTotalKrw = useMemo(
    () =>
      allRequests
        .filter((r) => r.status === 'pending' || r.status === 'approved')
        .reduce((s, r) => s + r.creatorPayoutKrw, 0),
    [allRequests]
  );

  const paidTotalKrw = useMemo(
    () =>
      allRequests
        .filter((r) => r.status === 'paid')
        .reduce((s, r) => s + r.creatorPayoutKrw, 0),
    [allRequests]
  );

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRequests.filter((r) => {
      const statusOk = filterStatus === 'all' || r.status === filterStatus;
      const searchOk =
        !q ||
        r.accountHolder.toLowerCase().includes(q) ||
        r.bankName.toLowerCase().includes(q) ||
        r.accountNumber.toLowerCase().includes(q) ||
        (r.creatorName || '').toLowerCase().includes(q);
      return statusOk && searchOk;
    });
  }, [allRequests, filterStatus, searchQuery]);

  if (authLoading || profile?.role !== 'admin') return null;

  const FILTER_TABS = [
    { id: 'pending', label: '정산 대기', count: counts.pending },
    { id: 'approved', label: '승인 완료', count: counts.approved },
    { id: 'paid', label: '지급 완료', count: counts.paid },
    { id: 'rejected', label: '반려', count: counts.rejected },
    { id: 'all', label: '전체', count: counts.all },
  ];

  return (
    <div className="min-h-screen bg-[#EDF2F7]">
      {toast && (
        <div
          className={`fixed top-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 text-sm font-semibold px-5 py-3 rounded-xl border-2 shadow-xl ${
            toast.type === 'success'
              ? 'bg-white text-teal-800 border-teal-600'
              : 'bg-white text-rose-700 border-rose-500'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle size={16} className="text-teal-600 shrink-0" />
          ) : (
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[#0B1F3A] tracking-tight">
              원화(KRW) 크리에이터 정산 관리
            </h1>
            <p className="text-xs text-[#516178] mt-1">
              순매출(VAT·PG수수료 제외)의 70% 정산 신청을 검토하고 세무 구분(세금계산서 / 3.3% 원천징수)에 따라 지급 처리합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={fetchRequests}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border-2 border-[#94A3B8] hover:border-[#0B1F3A] text-xs font-bold text-[#0B1F3A] transition-colors cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw size={13} />
            <span>새로고침</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border-2 border-[#94A3B8] p-5">
            <p className="text-[11px] font-bold text-[#516178] tracking-wide mb-1.5">대기 중 정산</p>
            <p className="text-2xl font-extrabold text-amber-700 tabular-nums">
              {counts.pending + counts.approved}건
            </p>
            <p className="text-[11px] text-slate-400 mt-1">계좌 이체 확인이 필요한 건</p>
          </div>

          <div className="bg-white rounded-2xl border-2 border-[#94A3B8] p-5">
            <p className="text-[11px] font-bold text-[#516178] tracking-wide mb-1.5">대기 중 실지급 총액</p>
            <p className="text-2xl font-extrabold text-rose-600 tabular-nums">
              {formatKrw(pendingTotalKrw)}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">원천징수 반영 실입금액 기준</p>
          </div>

          <div className="bg-white rounded-2xl border-2 border-[#94A3B8] p-5">
            <p className="text-[11px] font-bold text-[#516178] tracking-wide mb-1.5">누적 지급 완료</p>
            <p className="text-2xl font-extrabold text-teal-700 tabular-nums">
              {counts.paid}건 · {formatKrw(paidTotalKrw)}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">전체 신청 {counts.all}건 중</p>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterStatus(tab.id)}
                className={`text-xs font-bold px-3.5 py-2 rounded-xl border-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  filterStatus === tab.id
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-[#516178] border-[#94A3B8] hover:border-[#0B1F3A] hover:text-[#0B1F3A]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                    filterStatus === tab.id
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="예금주 · 은행 · 계좌번호 검색"
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border-2 border-[#94A3B8] rounded-xl focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className="lg:col-span-3 bg-white rounded-2xl border-2 border-[#94A3B8] overflow-hidden">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <div className="w-5 h-5 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : filteredRequests.length === 0 ? (
              <div className="flex flex-col items-center py-16 text-slate-400">
                <ArrowDownToLine size={28} className="mb-2 opacity-40" />
                <p className="text-sm font-medium">해당 조건의 원화 정산 신청이 없습니다.</p>
              </div>
            ) : (
              <div className="divide-y divide-[#CBD5E1]">
                {filteredRequests.map((req) => {
                  const st = STATUS_STYLE[req.status];
                  return (
                    <button
                      type="button"
                      key={req.id}
                      onClick={() => {
                        setSelected(req);
                        setRejectReason('');
                      }}
                      className={`w-full text-left flex items-center gap-3 px-4 py-3.5 cursor-pointer transition-colors ${
                        selected?.id === req.id ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${st.bg} ${st.text} ${st.border}`}
                      >
                        {req.status === 'pending' ? (
                          <Clock size={15} />
                        ) : req.status === 'paid' ? (
                          <CheckCircle size={15} />
                        ) : req.status === 'rejected' ? (
                          <XCircle size={15} />
                        ) : (
                          <RefreshCw size={15} />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-[#0B1F3A] truncate">
                            {req.accountHolder}
                          </p>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${st.bg} ${st.text} ${st.border}`}
                          >
                            {st.label}
                          </span>
                        </div>
                        <p className="text-xs text-[#516178] truncate mt-0.5 tabular-nums">
                          {req.bankName} {req.accountNumber} · {req.period} ({req.paymentCount}건)
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-extrabold text-[#0B1F3A] tabular-nums">
                          {formatKrw(req.creatorPayoutKrw)}
                        </p>
                        <p className="text-[11px] text-[#516178]">
                          {req.taxType === 'personal_3_3' ? '개인 3.3%' : '세금계산서'}
                        </p>
                      </div>
                      <ChevronRight size={15} className="text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-2">
            {selected ? (
              <div className="bg-white rounded-2xl border-2 border-[#94A3B8] p-5 lg:sticky lg:top-20 space-y-5">
                <div className="flex items-center justify-between pb-3 border-b-2 border-[#CBD5E1]">
                  <h2 className="text-sm font-extrabold text-[#0B1F3A]">원화 정산 상세</h2>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${STATUS_STYLE[selected.status].bg} ${STATUS_STYLE[selected.status].text} ${STATUS_STYLE[selected.status].border}`}
                  >
                    {STATUS_STYLE[selected.status].label}
                  </span>
                </div>

                <div className="space-y-2.5 text-xs">
                  {[
                    { label: '예금주', val: selected.accountHolder },
                    { label: '입금 은행', val: selected.bankName },
                    { label: '계좌번호', val: selected.accountNumber },
                    {
                      label: '세무 구분',
                      val:
                        selected.taxType === 'personal_3_3'
                          ? '개인 (3.3% 원천징수)'
                          : `사업자 세금계산서${selected.businessNumber ? ` (${selected.businessNumber})` : ''}`,
                    },
                    { label: '총 결제 매출 (VAT 포함)', val: formatKrw(selected.grossTotalKrw) },
                    { label: 'VAT · PG 수수료 제외 순매출', val: formatKrw(selected.netSalesTotalKrw) },
                    { label: '크리에이터 70% 정산액 (세전)', val: formatKrw(selected.creatorGrossKrw) },
                    { label: '원천징수 세액', val: `-${formatKrw(selected.withholdingTaxKrw)}` },
                    { label: '최종 실입금액', val: formatKrw(selected.creatorPayoutKrw), highlight: true },
                    { label: '신청 일시', val: selected.createdAt.toLocaleString('ko-KR') },
                  ].map((r) => (
                    <div
                      key={r.label}
                      className="flex justify-between items-center py-1 border-b border-slate-100 last:border-b-0"
                    >
                      <span className="text-[#516178] font-medium">{r.label}</span>
                      <span
                        className={`tabular-nums ${
                          r.highlight
                            ? 'text-base font-extrabold text-teal-700'
                            : 'font-bold text-[#0B1F3A]'
                        }`}
                      >
                        {r.val}
                      </span>
                    </div>
                  ))}
                </div>

                {(selected.status === 'pending' || selected.status === 'approved') && (
                  <div className="space-y-3 pt-2 border-t-2 border-[#CBD5E1]">
                    <button
                      type="button"
                      onClick={() => handleMarkPaid(selected)}
                      disabled={!!processing}
                      className="w-full py-2.5 bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CheckCircle size={15} />
                      <span>
                        {processing === selected.id
                          ? '처리 중…'
                          : `${formatKrw(selected.creatorPayoutKrw)} 입금 완료 처리`}
                      </span>
                    </button>

                    <div className="pt-2 space-y-2">
                      <input
                        className="w-full px-3 py-2 text-xs bg-white border-2 border-[#94A3B8] rounded-xl focus:outline-none focus:border-[#0B1F3A]"
                        placeholder="반려 사유 입력 (예: 예금주 불일치, 사업자번호 미확인)"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => handleReject(selected)}
                        disabled={!!processing || !rejectReason.trim()}
                        className="w-full py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-xl border-2 border-rose-200 transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <XCircle size={14} />
                        <span>정산 신청 반려</span>
                      </button>
                    </div>
                  </div>
                )}

                {selected.status === 'paid' && (
                  <div className="flex items-center gap-2 bg-teal-50 border border-teal-200 rounded-xl p-3 text-xs font-semibold text-teal-800">
                    <CheckCircle size={15} className="shrink-0 text-teal-600" />
                    <span>
                      {selected.paidAt
                        ? `${selected.paidAt.toLocaleString('ko-KR')} 지급 완료`
                        : '지급 완료 처리됨'}
                    </span>
                  </div>
                )}

                {selected.status === 'rejected' && (
                  <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs font-semibold text-rose-700">
                    <XCircle size={15} className="shrink-0 mt-0.5 text-rose-600" />
                    <span>반려 사유: {selected.adminNote || '사유 미기재'}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white rounded-2xl border-2 border-[#94A3B8] p-10 text-center text-slate-400">
                <ArrowDownToLine size={26} className="mx-auto mb-2.5 opacity-40" />
                <p className="text-sm font-semibold text-[#516178]">
                  왼쪽 목록에서 정산 신청 건을 선택하세요
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  계좌·세무 구분 확인 후 입금 완료 또는 반려 처리를 진행할 수 있습니다.
                </p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
