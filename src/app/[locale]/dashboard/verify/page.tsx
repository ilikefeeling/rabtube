'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useRouter } from 'next/navigation';
import { uploadLicenseFile, submitLicenseForReview } from '@/lib/firebaseService';
import { UploadCloud, CheckCircle, AlertCircle, FileText, Loader2, RefreshCw, LogOut, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { UploadProgress } from '@/types';

const REGIONS = ['서울','경기','인천','부산','대구','광주','대전','울산','세종','강원','충북','충남','전북','전남','경북','경남','제주'];

export default function VerifyPage() {
  const { user, profile, loading: authLoading, signOut } = useAuth();
  const router = useRouter();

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

  useEffect(() => {
    if (profile) {
      setForm({
        name: profile.name === '카카오 유저' ? '' : profile.name || '',
        phoneNumber: profile.phoneNumber || '',
        hospital: profile.hospital || '',
        licenseNumber: profile.licenseNumber || '',
        region: profile.region || '',
      });
    }
  }, [profile]);

  if (authLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-slate-50"><Loader2 className="animate-spin text-teal-600" size={32} /></div>;
  }

  if (!user || !profile) {
    router.push('/auth/login');
    return null;
  }

  // 승인된 유저는 메인으로
  if (profile.status === 'approved') {
    router.push('/');
    return null;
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
    if (k === 'phoneNumber') {
      val = formatPhoneNumber(val);
    }
    setForm(f => ({ ...f, [k]: val }));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      // 파일 크기 10MB 제한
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
        region
      });
      
      alert('추가 정보 입력 및 면허증 제출이 완료되었습니다.\n관리자 검토 후 정회원으로 승인됩니다.');
      window.location.reload(); // 프로필 상태 갱신을 위해 리로드
    } catch (err: any) {
      setError(err.message || '업로드 중 오류가 발생했습니다.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#EDF2F7] flex items-center justify-center p-4 py-12">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-sm border-2 border-[#94A3B8] p-7 sm:p-8">
        <div className="text-center mb-7">
          <div className="w-14 h-14 bg-teal-50 border border-teal-200 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <FileText className="text-teal-700" size={28} aria-hidden="true" />
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A] mb-1.5">치과의사 면허 인증</h1>
          <p className="text-[#516178] text-xs sm:text-sm leading-relaxed">
            면허 인증이 완료되면 임상 영상 업로드와<br />건별 시청 수익 정산을 바로 시작할 수 있습니다.
          </p>
        </div>

        {profile.status === 'pending' ? (
          <div className="space-y-5">
            <div className="bg-[#F8FAFC] border-2 border-[#94A3B8] rounded-xl p-5 text-center space-y-2">
              <CheckCircle className="text-teal-700 mx-auto" size={30} aria-hidden="true" />
              <h2 className="font-bold text-[#0B1F3A] text-base">관리자 검토가 진행 중입니다</h2>
              <p className="text-[#516178] text-xs leading-relaxed">
                제출해 주신 면허 정보를 확인하고 있습니다. 승인 완료 시 즉시 업로드와 피드 열람이 열립니다(최대 24시간 소요).
              </p>
            </div>

            <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 space-y-2.5 text-xs text-[#334155]">
              <p className="font-bold text-[#0B1F3A]">승인 대기 동안 첫 업로드 미리 준비하기</p>
              <ul className="space-y-1.5 text-[#516178] leading-relaxed">
                <li>• 환자 얼굴·성명 등 개인정보가 노출되지 않은 임상 영상 1편 준비</li>
                <li>• 아이폰 촬영 시 [설정 → 카메라 → 포맷 → 높은 호환성] 권장</li>
                <li>• 업로드 수수료 0 RAB 무료 · 10건(유료 5건 이상) / 30분 달성 시 AI 안경 무료 임대 대상</li>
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
                  href="/about"
                  className="py-2.5 rounded-xl bg-white hover:bg-[#F7F9FB] border border-[#CBD5E1] text-[#0B1F3A] text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <span>서비스 소개</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    router.push('/auth/login');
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
          <div className="bg-red-50 border border-red-100 rounded-xl p-6 text-center mb-6">
            <AlertCircle className="text-red-500 mx-auto mb-3" size={32} />
            <h3 className="font-semibold text-red-800 mb-1">인증이 반려되었습니다</h3>
            <p className="text-red-600 text-sm mb-3">{profile.rejectionReason || '면허증 정보가 일치하지 않거나 식별이 어렵습니다.'}</p>
            <p className="text-red-700 font-medium text-sm">아래에서 다시 업로드해 주세요.</p>
          </div>
        ) : null}

        {(profile.status === 'associate' || profile.status === 'rejected') && (
          <div className="space-y-5">
            {/* 추가 정보 입력 폼 */}
            <div className="space-y-4">
              <div>
                <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">이름 (실명)</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="예) 홍길동"
                  value={form.name}
                  onChange={handleUpdate('name')}
                />
              </div>
              
              <div>
                <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">휴대폰 번호</label>
                <input
                  type="tel"
                  className="input-field"
                  placeholder="예) 010-1234-5678"
                  value={form.phoneNumber}
                  onChange={handleUpdate('phoneNumber')}
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">치과의사 면허번호</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="예) 12345 (숫자만)"
                  value={form.licenseNumber}
                  onChange={handleUpdate('licenseNumber')}
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">병원명</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="예) 연세스마일치과"
                  value={form.hospital}
                  onChange={handleUpdate('hospital')}
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">지역</label>
                <select 
                  className="select-field" 
                  value={form.region} 
                  onChange={handleUpdate('region')}
                >
                  <option value="">지역을 선택하세요</option>
                  {REGIONS.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            </div>

            <hr className="my-6 border-slate-200" />

            <div className="rounded-xl bg-teal-50/80 border border-teal-700/20 p-4 text-xs text-slate-700 space-y-1.5 leading-relaxed">
              <p className="font-extrabold text-teal-900">
                치과의사 면허증 업로드 개인정보 보호 안내
              </p>
              <p>
                • 업로드 전 <strong>주민등록번호 뒷자리 7자리는 반드시 가려서(마스킹)</strong> 제출해 주세요.
              </p>
              <p>
                • 제출하신 면허증 사본 원본은 <strong>치과의사 면허 승인 완료 즉시 서버에서 자동 파기</strong>되며 보관하지 않습니다.
              </p>
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">면허증 사본 첨부</label>
              <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center hover:bg-slate-50 transition-colors relative">
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  disabled={isUploading}
                />
                <UploadCloud className="text-slate-400 mx-auto mb-2" size={28} />
                <p className="text-sm font-medium text-slate-700">
                  {file ? file.name : '면허증 파일 선택 (PDF, JPG, PNG)'}
                </p>
                <p className="text-xs text-slate-400 mt-1">최대 10MB</p>
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 bg-red-50 text-red-600 text-xs p-3 rounded-lg">
                <AlertCircle size={14} />{error}
              </div>
            )}

            <button
              onClick={handleUpload}
              disabled={isUploading}
              className="w-full bg-teal-600 text-white font-medium py-3.5 rounded-xl hover:bg-teal-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-4"
            >
              {isUploading ? (
                <>
                  <Loader2 className="animate-spin" size={18} />
                  제출 중... {progress}%
                </>
              ) : (
                '작성 완료 및 제출하기'
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
