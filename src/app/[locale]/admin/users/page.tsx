'use client';

import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useRouter } from 'next/navigation';
import { getAllUsers, updateUserStatus } from '@/lib/firebaseService';
import type { UserProfile, UserStatus } from '@/types';
import {
  Loader2,
  CheckCircle,
  XCircle,
  Search,
  ExternalLink,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';

const STATUS_META: Record<
  UserStatus,
  { label: string; cls: string }
> = {
  pending: {
    label: '면허 검토 대기',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  associate: {
    label: '가입완료 (면허 미제출)',
    cls: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  approved: {
    label: '정회원 승인됨',
    cls: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  rejected: {
    label: '반려됨',
    cls: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  deleted: {
    label: '비활성화',
    cls: 'bg-slate-100 text-slate-500 border-slate-200',
  },
};

export default function AdminUsersPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const router = useRouter();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    if (!authLoading) {
      if (!user || profile?.role !== 'admin') {
        router.push('/');
      } else {
        fetchUsers();
      }
    }
  }, [user, profile, authLoading, router]);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const allUsers = await getAllUsers();
      setUsers(allUsers);
    } catch (error) {
      console.error('Error fetching users:', error);
    } finally {
      setLoading(false);
    }
  };

  const counts = useMemo(() => {
    const c = { all: users.length, pending: 0, associate: 0, approved: 0, rejected: 0 };
    users.forEach((u) => {
      if (u.status === 'pending') c.pending += 1;
      else if (u.status === 'associate') c.associate += 1;
      else if (u.status === 'approved') c.approved += 1;
      else if (u.status === 'rejected') c.rejected += 1;
    });
    return c;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      const matchFilter = filter === 'all' || u.status === filter;
      const matchSearch =
        !q ||
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.hospital || '').toLowerCase().includes(q) ||
        (u.licenseNumber || '').toLowerCase().includes(q) ||
        (u.phoneNumber || '').toLowerCase().includes(q);
      return matchFilter && matchSearch;
    });
  }, [users, filter, searchQuery]);

  const isStudentManualRequest = (u: UserProfile) =>
    Boolean(u.studentDocUrl || (u.studentSchoolName && !u.licenseUrl && !u.licenseNumber));

  const handleApprove = async (target: UserProfile) => {
    const studentReq = isStudentManualRequest(target);
    if (
      !confirm(
        studentReq
          ? '해당 학생 회원을 치대·치전원 학생(1년 유효)으로 승인하고 재학증명서 원본을 즉시 파기하시겠습니까?'
          : '해당 유저를 정회원 치과의사로 승인하고 면허증 사본을 즉시 파기하시겠습니까?'
      )
    )
      return;
    setIsUpdating(true);
    try {
      if (studentReq && user) {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/admin/purge-student-doc', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ userId: target.uid, decision: 'approve' }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '학생 승인 처리 실패');
      } else {
        await updateUserStatus(target.uid, 'approved');
      }
      setSelectedUser(null);
      setRejectionReason('');
      await fetchUsers();
    } catch (e: any) {
      console.error(e);
      alert(e?.message || '승인 처리 중 오류가 발생했습니다.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleReject = async (target: UserProfile) => {
    if (!rejectionReason.trim()) {
      alert('반려 사유를 입력해주세요.');
      return;
    }
    const studentReq = isStudentManualRequest(target);
    if (
      !confirm(
        studentReq
          ? '해당 학생 인증을 반려하고 재학증명서 원본을 즉시 파기하시겠습니까?'
          : '해당 유저의 가입을 반려하시겠습니까?'
      )
    )
      return;
    setIsUpdating(true);
    try {
      if (studentReq && user) {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/admin/purge-student-doc', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            userId: target.uid,
            decision: 'reject',
            rejectionReason: rejectionReason.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '학생 반려 처리 실패');
      } else {
        await updateUserStatus(target.uid, 'rejected', rejectionReason.trim());
      }
      setSelectedUser(null);
      setRejectionReason('');
      await fetchUsers();
    } catch (e: any) {
      console.error(e);
      alert(e?.message || '반려 처리 중 오류가 발생했습니다.');
    } finally {
      setIsUpdating(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#EDF2F7]">
        <Loader2 className="animate-spin text-teal-600" size={32} />
      </div>
    );
  }

  const TABS = [
    { id: 'pending', label: '대기 중 (면허 검토)', count: counts.pending },
    { id: 'associate', label: '가입완료 (면허 미제출)', count: counts.associate },
    { id: 'approved', label: '승인됨 (정회원)', count: counts.approved },
    { id: 'rejected', label: '반려됨', count: counts.rejected },
    { id: 'all', label: '전체', count: counts.all },
  ];

  return (
    <div className="min-h-screen bg-[#EDF2F7]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[#0B1F3A] tracking-tight">
              회원 면허 승인 관리
            </h1>
            <p className="text-xs text-[#516178] mt-1">
              치과의사 면허증 사본을 검토해 정회원으로 승인하거나 반려 사유를 안내합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={fetchUsers}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border-2 border-[#94A3B8] hover:border-[#0B1F3A] text-xs font-bold text-[#0B1F3A] transition-colors cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw size={13} />
            <span>새로고침</span>
          </button>
        </div>

        {/* 필터 탭 + 검색창 */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border-2 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-[#516178] border-[#94A3B8] hover:border-[#0B1F3A] hover:text-[#0B1F3A]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                    filter === tab.id
                      ? 'bg-white/20 text-white'
                      : tab.id === 'pending' && tab.count > 0
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72 shrink-0">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="이름 · 병원명 · 면허번호 · 이메일 검색"
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border-2 border-[#94A3B8] rounded-xl focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>
        </div>

        {/* 리스트 테이블 */}
        <div className="bg-white rounded-2xl border-2 border-[#94A3B8] shadow-[0_2px_8px_rgba(11,31,58,0.06)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b-2 border-[#CBD5E1] text-[#516178] text-xs font-bold">
                  <th className="px-4 py-3 whitespace-nowrap">가입일</th>
                  <th className="px-4 py-3 whitespace-nowrap">이름(실명)</th>
                  <th className="px-4 py-3 whitespace-nowrap">이메일</th>
                  <th className="px-4 py-3 whitespace-nowrap">병원명</th>
                  <th className="px-4 py-3 whitespace-nowrap">면허번호</th>
                  <th className="px-4 py-3 whitespace-nowrap">상태</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">액션</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#CBD5E1]">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-sm text-[#516178]">
                      해당 조건에 맞는 회원이 없습니다.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const meta = STATUS_META[u.status] ?? STATUS_META.associate;
                    return (
                      <tr key={u.uid} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="px-4 py-3.5 text-xs text-[#516178] tabular-nums whitespace-nowrap">
                          {new Date(u.createdAt).toLocaleDateString('ko-KR')}
                        </td>
                        <td className="px-4 py-3.5 text-sm font-bold text-[#0B1F3A] whitespace-nowrap">
                          {u.name || '-'}
                          {u.ciName && u.name !== u.ciName && (
                            <span className="ml-2 text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded">
                              실명 불일치
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#516178]">{u.email || '-'}</td>
                        <td className="px-4 py-3.5 text-xs font-medium text-[#0B1F3A]">
                          {u.memberTier === 'student_verified' || isStudentManualRequest(u) ? (
                            <span className="inline-flex items-center gap-1">
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                학생
                              </span>
                              <span>{u.studentSchoolName || u.verifiedEmailDomain || '-'}</span>
                            </span>
                          ) : (
                            u.hospital || '-'
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-mono font-semibold text-[#0B1F3A] tabular-nums">
                          {u.memberTier === 'student_verified' || isStudentManualRequest(u)
                            ? u.studentGrade || '재학생'
                            : u.licenseNumber || '-'}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${meta.cls}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedUser(u);
                              setRejectionReason(u.rejectionReason || '');
                            }}
                            className="bg-teal-50 text-teal-800 hover:bg-teal-100 border border-teal-200 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                          >
                            상세 · 검토
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 모달 */}
      {selectedUser && (
        <div
          className="fixed inset-0 bg-[#0B1F3A]/50 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={() => {
            setSelectedUser(null);
            setRejectionReason('');
          }}
        >
          <div
            className="bg-white rounded-2xl border-2 border-[#94A3B8] shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b-2 border-[#CBD5E1] flex justify-between items-center sticky top-0 bg-white z-10">
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-extrabold text-[#0B1F3A]">회원 상세 검토</h2>
                <span
                  className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${
                    (STATUS_META[selectedUser.status] ?? STATUS_META.associate).cls
                  }`}
                >
                  {(STATUS_META[selectedUser.status] ?? STATUS_META.associate).label}
                </span>
              </div>
              <button
                type="button"
                aria-label="닫기"
                onClick={() => {
                  setSelectedUser(null);
                  setRejectionReason('');
                }}
                className="text-slate-400 hover:text-[#0B1F3A] transition-colors cursor-pointer"
              >
                <XCircle size={22} />
              </button>
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* 유저 정보 */}
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-bold text-[#516178] mb-2">가입 정보</h3>
                  <div className="bg-[#F8FAFC] border-2 border-[#CBD5E1] p-4 rounded-xl space-y-2 text-xs">
                    <p className="flex justify-between gap-2">
                      <span className="text-[#516178]">이름</span>
                      <strong className="text-[#0B1F3A]">{selectedUser.name || '-'}</strong>
                    </p>
                    <p className="flex justify-between gap-2">
                      <span className="text-[#516178]">본인인증 실명</span>
                      <strong className="text-[#0B1F3A]">{selectedUser.ciName || '-'}</strong>
                    </p>
                    <p className="flex justify-between gap-2">
                      <span className="text-[#516178]">이메일</span>
                      <span className="text-[#0B1F3A] break-all">{selectedUser.email || '-'}</span>
                    </p>
                    <p className="flex justify-between gap-2">
                      <span className="text-[#516178]">휴대폰</span>
                      <span className="text-[#0B1F3A] tabular-nums">
                        {selectedUser.phoneNumber || '-'}
                      </span>
                    </p>
                    <p className="flex justify-between gap-2">
                      <span className="text-[#516178]">생년월일</span>
                      <span className="text-[#0B1F3A] tabular-nums">
                        {selectedUser.birthdate || '-'}
                      </span>
                    </p>
                    <p className="flex justify-between gap-2">
                      <span className="text-[#516178]">병원명</span>
                      <span className="text-[#0B1F3A] font-medium">
                        {selectedUser.hospital || '-'}
                      </span>
                    </p>
                    <p className="flex justify-between gap-2">
                      <span className="text-[#516178]">지역</span>
                      <span className="text-[#0B1F3A]">{selectedUser.region || '-'}</span>
                    </p>
                    <p className="flex justify-between gap-2 pt-1.5 border-t border-slate-200">
                      <span className="text-[#516178]">면허번호</span>
                      <strong className="text-teal-700 font-mono tabular-nums">
                        {selectedUser.licenseNumber || '-'}
                      </strong>
                    </p>
                    {(selectedUser.memberTier === 'student_verified' || isStudentManualRequest(selectedUser)) && (
                      <>
                        <p className="flex justify-between gap-2 pt-1.5 border-t border-amber-200">
                          <span className="text-[#516178]">학생 소속 / 학년</span>
                          <strong className="text-amber-800">
                            {selectedUser.studentSchoolName || selectedUser.verifiedEmailDomain || '-'}{' '}
                            {selectedUser.studentGrade ? `(${selectedUser.studentGrade})` : ''}
                          </strong>
                        </p>
                        {selectedUser.studentExpiresAt && (
                          <p className="flex justify-between gap-2">
                            <span className="text-[#516178]">학생 인증 만료일</span>
                            <span className="text-[#0B1F3A] tabular-nums">
                              {new Date(selectedUser.studentExpiresAt).toLocaleDateString('ko-KR')}
                            </span>
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {selectedUser.status === 'rejected' && selectedUser.rejectionReason && (
                  <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-700">
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">기존 반려 사유</p>
                      <p className="mt-0.5">{selectedUser.rejectionReason}</p>
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t-2 border-[#CBD5E1] space-y-3">
                  <h3 className="text-xs font-bold text-[#0B1F3A]">승인 · 반려 처리</h3>
                  <input
                    type="text"
                    placeholder="반려 사유 입력 (예: 면허증 사진 흐림, 면허번호 불일치)"
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    className="w-full px-3.5 py-2 border-2 border-[#94A3B8] rounded-xl text-xs focus:outline-none focus:border-[#0B1F3A]"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleReject(selectedUser)}
                      disabled={isUpdating}
                      className="flex-1 bg-rose-50 text-rose-700 hover:bg-rose-100 border-2 border-rose-200 py-2.5 rounded-xl font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {selectedUser.status === 'approved' ? '승인 취소 · 반려' : '반려하기'}
                    </button>
                    {selectedUser.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => handleApprove(selectedUser)}
                        disabled={isUpdating}
                        className="flex-1 bg-teal-600 text-white hover:bg-teal-700 py-2.5 rounded-xl font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle size={14} />
                        <span>
                          {isStudentManualRequest(selectedUser)
                            ? '학생 승인 (+원본 파기)'
                            : selectedUser.status === 'rejected'
                              ? '재승인하기'
                              : '정회원 승인'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 면허증 또는 학생 재학증명서 이미지 */}
              <div>
                <h3 className="text-xs font-bold text-[#516178] mb-2 flex items-center justify-between">
                  <span>{isStudentManualRequest(selectedUser) ? '재학증명서 사본 (검토 즉시 파기)' : '면허증 사본'}</span>
                  {(selectedUser.studentDocUrl || selectedUser.licenseUrl) && (
                    <a
                      href={selectedUser.studentDocUrl || selectedUser.licenseUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-teal-700 flex items-center gap-1 text-xs font-bold hover:underline"
                    >
                      원본 새 창 열기 <ExternalLink size={12} />
                    </a>
                  )}
                </h3>
                <div className="bg-[#F8FAFC] rounded-xl overflow-hidden aspect-[3/4] flex items-center justify-center border-2 border-[#CBD5E1] relative">
                  {selectedUser.studentDocUrl || selectedUser.licenseUrl ? (
                    <img
                      src={selectedUser.studentDocUrl || selectedUser.licenseUrl}
                      alt={isStudentManualRequest(selectedUser) ? '재학증명서 사본' : '면허증 사본'}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <p className="text-[#516178] text-xs font-medium">제출된 인증 서류가 없습니다.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
