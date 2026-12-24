'use client';

import { useState, useEffect, Suspense } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import {
  uploadLicenseFile,
  submitLicenseForReview,
  uploadStudentDocFile,
} from '@/lib/firebaseService';
import { DENTAL_SCHOOL_DOMAINS } from '@/lib/dentalSchoolDomains';
import {
  UploadCloud,
  CheckCircle,
  AlertCircle,
  FileText,
  Loader2,
  RefreshCw,
  LogOut,
  ArrowRight,
  GraduationCap,
  Stethoscope,
  Mail,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import Link from 'next/link';
import { UploadProgress } from '@/types';

const REGIONS = [
  '서울', '경기', '인천', '부산', '대구', '광주', '대전', '울산',
  '세종', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주',
];

const STUDENT_GRADES = [
  '예과 1학년', '예과 2학년',
  '본과 1학년', '본과 2학년', '본과 3학년', '본과 4학년',
  '치전원 1학년', '치전원 2학년', '치전원 3학년', '치전원 4학년',
];

function VerifyContent() {
  const { user, profile, loading: authLoading, isDentist, isStudent, isStudentAuthExpired, signOut, refreshProfile } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const locale = useLocale();

  const studentVerifiedParam = searchParams.get('student_verified') === '1';
  const studentErrorParam = searchParams.get('student_error');
  const expiredParam = searchParams.get('expired') === '1' || isStudentAuthExpired;

  const [track, setTrack] = useState<'dentist' | 'student'>(
    expiredParam || studentVerifiedParam || studentErrorParam ? 'student' : 'dentist'
  );
  const [studentSubTrack, setStudentSubTrack] = useState<'email' | 'manual'>('email');

  // ── Dentist Form State ──
  const [form, setForm] = useState({
    name: '',
    phoneNumber: '',
    hospital: '',
    licenseNumber: '',
    region: '',
  });
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  // ── Student Email Auto-Verify State ──
  const [studentEmail, setStudentEmail] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentGrade, setStudentGrade] = useState('본과 3학년');
  const [studentPledge, setStudentPledge] = useState(false);
  const [emailSending, setEmailSending] = useState(false);
  const [emailSentMsg, setEmailSentMsg] = useState('');
  const [studentError, setStudentError] = useState('');

  // ── Student Manual Exception State ──
  const [manualSchool, setManualSchool] = useState('');
  const [manualFile, setManualFile] = useState<File | null>(null);
  const [manualUploading, setManualUploading] = useState(false);
  const [manualProgress, setManualProgress] = useState(0);

  useEffect(() => {
    if (profile) {
      const cleanName = profile.name === '카카오 유저' ? '' : profile.name || '';
      setForm({
        name: cleanName,
        phoneNumber: profile.phoneNumber || '',
        hospital: profile.hospital || '',
        licenseNumber: profile.licenseNumber || '',
        region: profile.region || '',
      });
      setStudentName(cleanName);
      if (profile.studentEmail) setStudentEmail(profile.studentEmail);
      if (profile.studentGrade) setStudentGrade(profile.studentGrade);
      if (profile.studentSchoolName) setManualSchool(profile.studentSchoolName);
    }
  }, [profile]);

  useEffect(() => {
    if (studentVerifiedParam) {
      refreshProfile().catch(() => {});
    }
  }, [studentVerifiedParam, refreshProfile]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="animate-spin text-teal-600" size={32} />
      </div>
    );
  }

  if (!user || !profile) {
    router.push(`/${locale}/auth/login`);
    return null;
  }

  // 이미 승인된 정회원 치과의사는 메인으로
  if (isDentist) {
    router.push(`/${locale}`);
    return null;
  }

  // 학생 인증 방금 완료된 경우 성공 화면 표시
  if (isStudent && !isStudentAuthExpired) {
    return (
      <div className="min-h-screen bg-[#EDF2F7] flex items-center justify-center p-4 py-12">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-sm border-2 border-[#94A3B8] p-7 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 bg-teal-50 border border-teal-200 rounded-2xl flex items-center justify-center mx-auto">
            <CheckCircle className="text-teal-700" size={30} aria-hidden="true" />
          </div>
          <h1 className="text-xl font-extrabold text-[#0B1F3A]">치대·치전원 학생 인증 완료</h1>
          <p className="text-sm text-[#516178] leading-relaxed">
            <strong>{profile.studentSchoolName || profile.verifiedEmailDomain}</strong> 학생 회원으로 승인되었습니다.
            RabTube의 모든 공개 임상 영상을 원화(KRW) 건당 결제로 시청할 수 있습니다.
          </p>
          <div className="rounded-xl bg-amber-50/80 border border-amber-300/60 p-3.5 text-left text-xs text-amber-900 space-y-1">
            <p className="font-bold">학생 회원 이용 범위 안내</p>
            <p>• 열람: 전체 임상 영상 원화(KRW) 건당 결제 후 시청 (동적 STUDENT 워터마크 적용)</p>
            <p>• 제한: 영상 업로드, 판매·원화 정산, 치과 기자재 마켓플레이스 불가</p>
            <p>• 유효기간: 인증일로부터 1년 (만료 시 연 1회 재인증 필요)</p>
          </div>
          <Link
            href={`/${locale}`}
            className="w-full py-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <span>교육용 피드 바로가기</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  const formatPhoneNumber = (value: string) => {
    const clean = value.replace(/[^0-9]/g, '');
    if (clean.length < 4) return clean;
    if (clean.length < 7) return `${clean.slice(0, 3)}-${clean.slice(3)}`;
    if (clean.length < 11) return `${clean.slice(0, 3)}-${clean.slice(3, 6)}-${clean.slice(6)}`;
    return `${clean.slice(0, 3)}-${clean.slice(3, 7)}-${clean.slice(7, 11)}`;
  };

  const handleUpdate = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    let val = e.target.value;
    if (k === 'phoneNumber') val = formatPhoneNumber(val);
    setForm((f) => ({ ...f, [k]: val }));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      if (selected.size > 10 * 1024 * 1024) {
        setError('10MB 이하의 파일만 업로드 가능합니다.');
        setFile(null);
        return;
      }
      setFile(selected);
      setError('');
    }
  };

  const handleUpload = async () => {
    const { name, phoneNumber, hospital, licenseNumber, region } = form;
    if (!name.trim() || !phoneNumber.trim() || !hospital.trim() || !licenseNumber.trim() || !region) {
      setError('모든 추가 정보를 입력해 주세요.');
      return;
    }
    if (!file) {
      setError('면허증 파일을 첨부해 주세요.');
      return;
    }

    setIsUploading(true);
    setError('');
    try {
      const url = await uploadLicenseFile(file, user.uid, (p: UploadProgress) => {
        setProgress(p.percent);
      });
      await submitLicenseForReview(user.uid, url, {
        name: name.trim(),
        phoneNumber: phoneNumber.trim(),
        hospital: hospital.trim(),
        licenseNumber: licenseNumber.trim(),
        region,
      });
      alert('추가 정보 입력 및 면허증 제출이 완료되었습니다.\n관리자 검토 후 정회원으로 승인됩니다.');
      window.location.reload();
    } catch (err: any) {
      setError(err.message || '업로드 중 오류가 발생했습니다.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleRequestStudentEmail = async () => {
    setStudentError('');
    setEmailSentMsg('');
    if (!studentName.trim()) {
      setStudentError('실명을 입력해 주세요.');
      return;
    }
    if (!studentEmail.trim() || !studentEmail.includes('@')) {
      setStudentError('치과대학·치의학전문대학원 공식 이메일(.ac.kr)을 입력해 주세요.');
      return;
    }
    if (!studentPledge) {
      setStudentError('교육용 열람 전용 및 무단 복제·유출 금지 서약에 동의해 주세요.');
      return;
    }

    setEmailSending(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/auth/student/request-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          email: studentEmail.trim(),
          name: studentName.trim(),
          grade: studentGrade,
          pledgeAgreed: studentPledge,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStudentError(data.error || '인증 이메일 발송에 실패했습니다.');
        return;
      }
      setEmailSentMsg(data.message || '인증 메일이 발송되었습니다. 15분 이내에 메일함의 링크를 클릭해 주세요.');
    } catch (err: any) {
      setStudentError(err?.message || '인증 요청 중 오류가 발생했습니다.');
    } finally {
      setEmailSending(false);
    }
  };

  const handleSubmitStudentManual = async () => {
    setStudentError('');
    if (!studentName.trim() || !manualSchool.trim()) {
      setStudentError('실명과 소속 대학(치과대학/치전원)명을 입력해 주세요.');
      return;
    }
    if (!studentPledge) {
      setStudentError('교육용 열람 전용 및 무단 복제·유출 금지 서약에 동의해 주세요.');
      return;
    }
    if (!manualFile) {
      setStudentError('재학증명서(또는 학생증) 파일을 첨부해 주세요.');
      return;
    }

    setManualUploading(true);
    try {
      const docUrl = await uploadStudentDocFile(manualFile, user.uid, (p) => {
        setManualProgress(p.percent);
      });
      const idToken = await user.getIdToken();
      const res = await fetch('/api/auth/student/submit-manual', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          name: studentName.trim(),
          schoolName: manualSchool.trim(),
          grade: studentGrade,
          studentDocUrl: docUrl,
          pledgeAgreed: studentPledge,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStudentError(data.error || '재학증명서 제출에 실패했습니다.');
        return;
      }
      alert('재학증명서 제출이 완료되었습니다.\n관리자 검토 완료 즉시 원본 파일은 서버에서 자동 파기됩니다.');
      window.location.reload();
    } catch (err: any) {
      setStudentError(err?.message || '제출 중 오류가 발생했습니다.');
    } finally {
      setManualUploading(false);
    }
  };

  const canSubmitForm =
    profile.status === 'associate' || profile.status === 'rejected' || isStudentAuthExpired;

  return (
    <div className="min-h-screen bg-[#EDF2F7] flex items-center justify-center p-4 py-12">
      <div className="max-w-lg w-full bg-white rounded-2xl shadow-sm border-2 border-[#94A3B8] p-6 sm:p-8">
        <div className="text-center mb-6">
          <div className="w-14 h-14 bg-teal-50 border border-teal-200 rounded-2xl flex items-center justify-center mx-auto mb-3.5">
            {track === 'dentist' ? (
              <Stethoscope className="text-teal-700" size={28} aria-hidden="true" />
            ) : (
              <GraduationCap className="text-teal-700" size={28} aria-hidden="true" />
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A] mb-1.5">
            {track === 'dentist' ? '치과의사 면허 인증' : '치대·치전원 학생 인증'}
          </h1>
          <p className="text-[#516178] text-xs sm:text-sm leading-relaxed">
            {track === 'dentist'
              ? '면허 인증이 완료되면 전체 임상 영상 열람·업로드 및 순매출 70% 원화 정산을 이용할 수 있습니다.'
              : '학교 이메일(.ac.kr) 자동 인증으로 교육용 허용 임상 영상을 유료 열람할 수 있습니다.'}
          </p>
        </div>

        {/* 트랙 선택 탭 (치과의사 vs 치대·치전원 학생) */}
        {canSubmitForm && (
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#F1F5F9] rounded-xl mb-6 border border-[#CBD5E1]">
            <button
              type="button"
              onClick={() => setTrack('dentist')}
              className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                track === 'dentist'
                  ? 'bg-white text-[#0B1F3A] shadow-sm border border-[#CBD5E1]'
                  : 'text-[#516178] hover:text-[#0B1F3A]'
              }`}
            >
              <Stethoscope size={15} aria-hidden="true" />
              <span>치과의사 면허 인증</span>
            </button>
            <button
              type="button"
              onClick={() => setTrack('student')}
              className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                track === 'student'
                  ? 'bg-white text-teal-800 shadow-sm border border-teal-300'
                  : 'text-[#516178] hover:text-[#0B1F3A]'
              }`}
            >
              <GraduationCap size={15} aria-hidden="true" />
              <span>치대·치전원 학생 인증</span>
            </button>
          </div>
        )}

        {/* 만료 알림 배너 */}
        {expiredParam && (
          <div className="mb-5 rounded-xl bg-amber-50 border border-amber-300 p-4 text-xs text-amber-900 flex items-start gap-2.5">
            <Clock size={16} className="text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-bold">학생 인증 유효기간(1년)이 만료되었습니다</p>
              <p className="mt-0.5 leading-relaxed">
                재학 중이시면 아래에서 학교 이메일(.ac.kr)로 1년 재인증을 진행해 주세요.
                이미 치과의사 면허를 취득하셨다면 [치과의사 면허 인증] 탭으로 전환해 정회원으로 승격할 수 있습니다.
              </p>
            </div>
          </div>
        )}

        {/* 이메일 인증 링크 오류 배너 */}
        {studentErrorParam && (
          <div className="mb-5 rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-700 flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
            <span>
              {studentErrorParam === 'token_expired' || studentErrorParam === 'expired'
                ? '인증 링크 유효시간(15분)이 만료되었습니다. 아래에서 인증 메일을 다시 요청해 주세요.'
                : studentErrorParam === 'token_already_used' || studentErrorParam === 'used'
                  ? '이미 사용된 인증 링크입니다. 로그인 상태를 새로고침하거나 다시 요청해 주세요.'
                  : studentErrorParam === 'already_dentist'
                    ? '이미 치과의사 면허 정회원으로 승인된 계정입니다.'
                    : '유효하지 않은 학생 인증 링크입니다. 아래에서 다시 요청해 주세요.'}
            </span>
          </div>
        )}

        {/* 검토 중 상태 */}
        {profile.status === 'pending' ? (
          <div className="space-y-5">
            <div className="bg-[#F8FAFC] border-2 border-[#94A3B8] rounded-xl p-5 text-center space-y-2">
              <CheckCircle className="text-teal-700 mx-auto" size={30} aria-hidden="true" />
              <h2 className="font-bold text-[#0B1F3A] text-base">관리자 검토가 진행 중입니다</h2>
              <p className="text-[#516178] text-xs leading-relaxed">
                제출해 주신 인증 서류를 확인하고 있습니다. 승인 완료 즉시 원본 파일은 서버에서 자동 파기되며 서비스 이용이 열립니다(최대 24시간 소요).
              </p>
            </div>

            <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 space-y-2 text-xs text-[#334155]">
              <p className="font-bold text-[#0B1F3A]">승인 대기 동안 안내사항</p>
              <ul className="space-y-1.5 text-[#516178] leading-relaxed">
                <li>• 치과의사 정회원: 업로드 수수료 ₩0 무료 · 순매출(VAT·PG 제외) 70% 원화 정산</li>
                <li>• 치대·치전원 학생 회원: 전체 임상 영상 원화(KRW) 건당 결제 시청 (업로드·정산 불가)</li>
                <li>• 제출한 면허증·재학증명서 원본은 검토 완료 즉시 자동 삭제됩니다.</li>
              </ul>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw size={15} aria-hidden="true" />
                <span>승인 상태 새로고침</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href={`/${locale}/about`}
                  className="py-2.5 rounded-xl bg-white hover:bg-[#F7F9FB] border border-[#CBD5E1] text-[#0B1F3A] text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <span>서비스 소개</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    router.push(`/${locale}/auth/login`);
                  }}
                  className="py-2.5 rounded-xl bg-white hover:bg-rose-50 border border-[#CBD5E1] text-rose-600 text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  <LogOut size={13} aria-hidden="true" />
                  <span>로그아웃</span>
                </button>
              </div>
            </div>
          </div>
        ) : profile.status === 'rejected' ? (
          <div className="bg-red-50 border border-red-100 rounded-xl p-5 text-center mb-6">
            <AlertCircle className="text-red-500 mx-auto mb-2" size={28} />
            <h3 className="font-semibold text-red-800 mb-1 text-sm">인증이 반려되었습니다</h3>
            <p className="text-red-600 text-xs mb-2">
              {profile.rejectionReason || '인증 정보가 일치하지 않거나 식별이 어렵습니다.'}
            </p>
            <p className="text-red-700 font-medium text-xs">아래에서 다시 인증을 진행해 주세요.</p>
          </div>
        ) : null}

        {/* ── TRACK 1: 치과의사 면허 인증 폼 ── */}
        {canSubmitForm && track === 'dentist' && (
          <div className="space-y-4">
            <div>
              <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                이름 (실명)
              </label>
              <input
                type="text"
                className="input-field"
                placeholder="예) 홍길동"
                value={form.name}
                onChange={handleUpdate('name')}
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                휴대폰 번호
              </label>
              <input
                type="tel"
                className="input-field"
                placeholder="예) 010-1234-5678"
                value={form.phoneNumber}
                onChange={handleUpdate('phoneNumber')}
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                치과의사 면허번호
              </label>
              <input
                type="text"
                className="input-field"
                placeholder="예) 12345 (숫자만)"
                value={form.licenseNumber}
                onChange={handleUpdate('licenseNumber')}
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                병원명
              </label>
              <input
                type="text"
                className="input-field"
                placeholder="예) 연세스마일치과"
                value={form.hospital}
                onChange={handleUpdate('hospital')}
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                지역
              </label>
              <select className="select-field" value={form.region} onChange={handleUpdate('region')}>
                <option value="">지역을 선택하세요</option>
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <hr className="my-5 border-slate-200" />

            <div className="rounded-xl bg-teal-50/80 border border-teal-700/20 p-4 text-xs text-slate-700 space-y-1.5 leading-relaxed">
              <p className="font-extrabold text-teal-900">치과의사 면허증 업로드 개인정보 보호 안내</p>
              <p>
                • 업로드 전 <strong>주민등록번호 뒷자리 7자리는 반드시 가려서(마스킹)</strong> 제출해 주세요.
              </p>
              <p>
                • 제출하신 면허증 사본 원본은 <strong>치과의사 면허 승인 완료 즉시 서버에서 자동 파기</strong>되며 보관하지 않습니다. (정식 서비스 전환 시 공공 API 기반 실시간 무보관 검증으로 고도화 예정)
              </p>
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                면허증 사본 첨부
              </label>
              <div className="border-2 border-dashed border-slate-300 rounded-xl p-5 text-center hover:bg-slate-50 transition-colors relative">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,.pdf"
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  disabled={isUploading}
                />
                <UploadCloud className="text-slate-400 mx-auto mb-2" size={26} />
                <p className="text-sm font-medium text-slate-700">
                  {file ? file.name : '면허증 파일 선택 (PDF, JPG, PNG)'}
                </p>
                <p className="text-xs text-slate-400 mt-1">최대 10MB</p>
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 bg-red-50 text-red-600 text-xs p-3 rounded-lg">
                <AlertCircle size={14} />
                {error}
              </div>
            )}

            <button
              onClick={handleUpload}
              disabled={isUploading}
              className="w-full bg-teal-600 text-white font-bold py-3.5 rounded-xl hover:bg-teal-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
            >
              {isUploading ? (
                <>
                  <Loader2 className="animate-spin" size={18} />
                  제출 중... {progress}%
                </>
              ) : (
                '면허 인증 제출하기'
              )}
            </button>
          </div>
        )}

        {/* ── TRACK 2: 치대·치전원 학생 인증 폼 ── */}
        {canSubmitForm && track === 'student' && (
          <div className="space-y-4">
            {/* 권한 분리 요약 배너 */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700 space-y-1 leading-relaxed">
              <p className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-teal-700" aria-hidden="true" />
                <span>학생 회원(student_verified) 이용 범위</span>
              </p>
              <p>• <strong>열람</strong>: 전체 임상 영상을 원화(KRW) 건당 결제로 시청 (동적 STUDENT 워터마크 적용)</p>
              <p>• <strong>제한</strong>: 임상 영상 업로드, 판매·원화 정산, 치과 기자재 마켓플레이스 이용 불가</p>
              <p>• <strong>유효기간</strong>: 인증일로부터 1년 (만료 시 연 1회 재인증 필요)</p>
            </div>

            {/* 하위 방식 전환: .ac.kr 자동 인증 vs 해외 치대 예외 수동 검토 */}
            <div className="flex gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setStudentSubTrack('email');
                  setStudentError('');
                }}
                className={`flex-1 py-2 px-3 rounded-lg font-bold border transition-colors cursor-pointer ${
                  studentSubTrack === 'email'
                    ? 'bg-teal-50 border-teal-500 text-teal-900'
                    : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                }`}
              >
                국내 11개 치대 이메일 자동 인증
              </button>
              <button
                type="button"
                onClick={() => {
                  setStudentSubTrack('manual');
                  setStudentError('');
                }}
                className={`flex-1 py-2 px-3 rounded-lg font-bold border transition-colors cursor-pointer ${
                  studentSubTrack === 'manual'
                    ? 'bg-teal-50 border-teal-500 text-teal-900'
                    : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                }`}
              >
                해외 치대·예외 수동 검토
              </button>
            </div>

            {/* 공통 입력: 실명 + 학년 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                  이름 (실명)
                </label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="예) 김치대"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                  과정 · 학년
                </label>
                <select
                  className="select-field"
                  value={studentGrade}
                  onChange={(e) => setStudentGrade(e.target.value)}
                >
                  {STUDENT_GRADES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {studentSubTrack === 'email' ? (
              <div className="space-y-3.5">
                <div>
                  <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                    치과대학·치전원 공식 이메일 (.ac.kr)
                  </label>
                  <input
                    type="email"
                    className="input-field"
                    placeholder="예) hong@snu.ac.kr"
                    value={studentEmail}
                    onChange={(e) => setStudentEmail(e.target.value)}
                  />
                  <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                    지원 도메인(전국 11개 치대·치전원):{' '}
                    {DENTAL_SCHOOL_DOMAINS.map((s) => s.domain).join(', ')}
                  </p>
                </div>

                <div className="rounded-xl bg-teal-50/70 border border-teal-700/20 p-3 text-xs text-teal-900">
                  <strong>무보관 자동 인증:</strong> 별도 서류 업로드 없이 학교 공식 이메일로 발송되는 1회용 링크(15분 만료)를 클릭하면 즉시 승인됩니다.
                </div>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div>
                  <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                    소속 대학명 (해외 치대 등)
                  </label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="예) Harvard School of Dental Medicine"
                    value={manualSchool}
                    onChange={(e) => setManualSchool(e.target.value)}
                  />
                </div>

                <div className="rounded-xl bg-amber-50/90 border border-amber-300 p-3.5 text-xs text-amber-950 space-y-1 leading-relaxed">
                  <p className="font-extrabold">재학증명서 개인정보 마스킹 및 즉시 파기 안내</p>
                  <p>
                    • <strong>학번·성명·재학 상태 외 민감정보(주민등록번호·생년월일·주소 등)는 반드시 마스킹(가림 처리)</strong> 후 업로드해 주세요.
                  </p>
                  <p>
                    • 제출하신 증명서 원본 파일은 <strong>관리자 검토 완료 즉시 서버에서 자동 파기</strong>되며 보관하지 않습니다.
                  </p>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                    재학증명서 / 학생증 첨부
                  </label>
                  <div className="border-2 border-dashed border-slate-300 rounded-xl p-5 text-center hover:bg-slate-50 transition-colors relative">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,.pdf"
                      onChange={(e) => {
                        const sel = e.target.files?.[0];
                        if (!sel) return;
                        if (sel.size > 10 * 1024 * 1024) {
                          setStudentError('10MB 이하의 파일만 업로드 가능합니다.');
                          setManualFile(null);
                          return;
                        }
                        setManualFile(sel);
                        setStudentError('');
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      disabled={manualUploading}
                    />
                    <UploadCloud className="text-slate-400 mx-auto mb-2" size={26} />
                    <p className="text-sm font-medium text-slate-700">
                      {manualFile ? manualFile.name : '재학증명서 선택 (PDF, JPG, PNG)'}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">최대 10MB</p>
                  </div>
                </div>
              </div>
            )}

            {/* 교육 목적 열람 서약 */}
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer text-xs text-slate-700">
              <input
                type="checkbox"
                checked={studentPledge}
                onChange={(e) => setStudentPledge(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span className="leading-relaxed">
                본인은 치과대학·치의학전문대학원 재학생이며, 교육 목적 외 화면 녹화·캡처·외부 유출을 금지하고 영상 시청 시 동적 학생 워터마크(이메일·접속 시각)가 표시됨에 동의합니다.
              </span>
            </label>

            {studentError && (
              <div className="flex items-center gap-2 bg-red-50 text-red-600 text-xs p-3 rounded-lg">
                <AlertCircle size={14} className="shrink-0" />
                <span>{studentError}</span>
              </div>
            )}

            {emailSentMsg && (
              <div className="flex items-start gap-2 bg-teal-50 border border-teal-200 text-teal-900 text-xs p-3.5 rounded-lg">
                <Mail size={15} className="shrink-0 mt-0.5 text-teal-700" />
                <span>{emailSentMsg}</span>
              </div>
            )}

            {studentSubTrack === 'email' ? (
              <button
                type="button"
                onClick={handleRequestStudentEmail}
                disabled={emailSending}
                className="w-full bg-teal-700 text-white font-bold py-3.5 rounded-xl hover:bg-teal-800 transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                {emailSending ? (
                  <>
                    <Loader2 className="animate-spin" size={18} />
                    인증 메일 발송 중...
                  </>
                ) : (
                  <>
                    <Mail size={17} aria-hidden="true" />
                    학교 이메일(.ac.kr)로 인증 링크 받기
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmitStudentManual}
                disabled={manualUploading}
                className="w-full bg-teal-700 text-white font-bold py-3.5 rounded-xl hover:bg-teal-800 transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                {manualUploading ? (
                  <>
                    <Loader2 className="animate-spin" size={18} />
                    제출 중... {manualProgress}%
                  </>
                ) : (
                  '재학증명서 수동 검토 요청하기'
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50">
          <Loader2 className="animate-spin text-teal-600" size={32} />
        </div>
      }
    >
      <VerifyContent />
    </Suspense>
  );
}
