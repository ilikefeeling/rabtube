'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { ArrowLeft, ArrowRight, CheckCircle2, GraduationCap, ShieldCheck, Stethoscope } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { trackEvent } from '@/lib/analytics';

function LoginContent() {
  const searchParams = useSearchParams();
  const locale = useLocale();
  const isEn = locale === 'en';
  const error = searchParams.get('error');
  const { user, profile, isStudent } = useAuth();

  const getErrorMessage = (errorCode: string) => {
    if (isEn) {
      switch (errorCode) {
        case 'kakao_login_failed':
          return 'Kakao sign-in failed.';
        case 'kakao_token_error':
          return 'Could not obtain Kakao authentication token.';
        case 'kakao_profile_error':
          return 'Could not retrieve Kakao profile information.';
        case 'server_error':
          return 'A server error occurred while signing in.';
        default:
          return 'An error occurred during sign-in.';
      }
    }
    switch (errorCode) {
      case 'kakao_login_failed':
        return '카카오 로그인에 실패했습니다.';
      case 'kakao_token_error':
        return '카카오 인증 토큰을 받아오지 못했습니다.';
      case 'kakao_profile_error':
        return '카카오 프로필 정보를 가져오지 못했습니다.';
      case 'server_error':
        return '서버 처리 중 오류가 발생했습니다.';
      default:
        return '로그인 중 오류가 발생했습니다.';
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#EDF2F7] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between text-xs font-semibold text-[#516178]">
          <Link
            href={`/${locale}`}
            className="inline-flex items-center gap-1.5 hover:text-[#0B1F3A] transition-colors"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>{isEn ? 'Back to Feed' : '피드로 돌아가기'}</span>
          </Link>
          <Link
            href={`/${locale}/about`}
            className="hover:text-[#0B1F3A] transition-colors"
          >
            {isEn ? 'About RabTube' : '서비스 소개'}
          </Link>
        </div>

        <div className="bg-white rounded-2xl border-2 border-[#94A3B8] shadow-[0_2px_8px_rgba(11,31,58,0.06)] p-7 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <Link href={`/${locale}`} className="inline-flex items-center gap-2">
              <div className="w-8 h-8 bg-[#0B1F3A] rounded-lg flex items-center justify-center relative">
                <span className="text-white font-extrabold text-base leading-none">R</span>
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 absolute -top-0.5 -right-0.5 ring-2 ring-white" />
              </div>
              <span className="font-extrabold text-xl tracking-[-0.03em] text-[#0B1F3A]">
                RabTube
              </span>
            </Link>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A] pt-1">
              {user
                ? isEn
                  ? 'Already Signed In'
                  : '이미 로그인되어 있습니다'
                : isEn
                  ? 'Get Started'
                  : '시작하기'}
            </h1>
            <p className="text-xs sm:text-sm text-[#516178] leading-relaxed">
              {user
                ? isEn
                  ? `Signed in as ${profile?.name || 'Member'}.`
                  : `${profile?.name || '회원'}님으로 접속 중입니다.`
                : isEn
                  ? 'RabTube is a closed clinical dental platform for verified licensed dentists and dental school students.'
                  : 'RabTube는 치과의사 면허 인증 및 치대·치전원 학생 인증으로 이용하는 2단계 폐쇄형 임상 영상 플랫폼입니다.'}
            </p>
          </div>

          {user ? (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-teal-50 border border-teal-200 p-4 flex items-center gap-2.5 text-xs font-semibold text-teal-800">
                <CheckCircle2 size={17} className="text-teal-700 shrink-0" aria-hidden="true" />
                <span>
                  {isEn
                    ? 'You can continue directly to the clinical feed.'
                    : '바로 피드 또는 스튜디오로 이동하실 수 있습니다.'}
                </span>
              </div>
              <div className={`grid ${isStudent ? 'grid-cols-1' : 'grid-cols-2'} gap-2.5 pt-1`}>
                {!isStudent && (
                  <Link
                    href={`/${locale}/my`}
                    className="py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs sm:text-sm font-bold text-center transition-colors"
                  >
                    {isEn ? 'Creator Studio' : '크리에이터 스튜디오'}
                  </Link>
                )}
                <Link
                  href={`/${locale}`}
                  className="py-2.5 rounded-xl bg-white hover:bg-[#F7F9FB] border border-[#CBD5E1] text-[#0B1F3A] text-xs sm:text-sm font-bold text-center transition-colors"
                >
                  {isEn ? 'Browse Feed' : '피드 둘러보기'}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    trackEvent('login_start', { method: 'kakao', locale });
                    window.location.href = '/api/auth/kakao/login';
                  }}
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-3.5 rounded-xl font-bold text-sm sm:text-[15px] transition-opacity hover:opacity-95 active:scale-[0.99] cursor-pointer shadow-sm"
                  style={{ backgroundColor: '#FEE500', color: '#000000' }}
                >
                  <svg viewBox="0 0 32 32" className="w-5 h-5 shrink-0" aria-hidden="true">
                    <path
                      d="M16 4.64C9.23 4.64 3.75 9.1 3.75 14.6c0 3.52 2.29 6.62 5.76 8.36L8.43 27c-.06.2.02.42.2.53.18.1.4.08.56-.05l4.83-3.23c.64.09 1.3.14 1.98.14 6.77 0 12.25-4.46 12.25-9.96S22.77 4.64 16 4.64z"
                      fill="#000000"
                    />
                  </svg>
                  <span>
                    {isEn ? 'Continue with Kakao (3 sec)' : '카카오로 3초 만에 시작하기'}
                  </span>
                </button>

                {error && (
                  <div className="mt-3 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl text-center font-semibold">
                    {getErrorMessage(error)}
                  </div>
                )}
              </div>

              {/* 2-Track Verification Guide (Dentist vs Dental Student) */}
              <div className="rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] p-4 space-y-3">
                <p className="text-xs font-bold text-[#0B1F3A] inline-flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-teal-700" aria-hidden="true" />
                  <span>
                    {isEn
                      ? 'Two Verification Tracks Available After Sign-In'
                      : '로그인 후 2가지 인증 트랙 중 선택'}
                  </span>
                </p>

                <div className="grid grid-cols-1 gap-2 text-xs">
                  <div className="rounded-lg bg-white border border-slate-200 p-2.5 flex items-start gap-2.5">
                    <Stethoscope size={15} className="text-[#0B1F3A] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-bold text-[#0B1F3A]">
                        {isEn ? 'Licensed Dentist (dentist_verified)' : '치과의사 면허 인증 (정회원)'}
                      </p>
                      <p className="text-[11px] text-[#516178] mt-0.5">
                        {isEn
                          ? 'Full viewing, ₩0 upload, 70% KRW net-sales settlement & marketplace'
                          : '전체 열람 · ₩0 무료 업로드 · 순매출 70% 원화 정산 · 마켓플레이스'}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-lg bg-teal-50/60 border border-teal-200 p-2.5 flex items-start gap-2.5">
                    <GraduationCap size={15} className="text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-bold text-teal-900">
                        {isEn ? 'Dental School Student (student_verified)' : '치대·치전원 학생 인증 (.ac.kr 자동)'}
                      </p>
                      <p className="text-[11px] text-teal-800 mt-0.5">
                        {isEn
                          ? 'Instant .ac.kr verification · Pay-per-case KRW viewing (annual renewal; upload/settlement blocked)'
                          : '11개 치대 .ac.kr 자동 인증 · 유료 영상 시청 가능 (연 1회 재인증 · 업로드/정산 제한)'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E5EAF0] flex items-center justify-between text-xs">
                <Link
                  href={`/${locale}`}
                  className="text-[#516178] hover:text-[#0B1F3A] font-semibold inline-flex items-center gap-1 transition-colors"
                >
                  <span>{isEn ? 'Browse without sign-in' : '로그인 없이 피드 둘러보기'}</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
                <Link
                  href={`/${locale}/about`}
                  className="text-teal-700 hover:text-teal-800 font-semibold transition-colors"
                >
                  {isEn ? 'Learn More' : '자세히 보기'}
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[calc(100vh-56px)] bg-[#EDF2F7] flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
