'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';

function LoginContent() {
  const searchParams = useSearchParams();
  const error = searchParams.get('error');
  const { user, profile } = useAuth();

  const getErrorMessage = (errorCode: string) => {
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
        {/* Top quick breadcrumb / back link */}
        <div className="flex items-center justify-between text-xs font-semibold text-[#516178]">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 hover:text-[#0B1F3A] transition-colors"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>피드로 돌아가기</span>
          </Link>
          <Link
            href="/about"
            className="hover:text-[#0B1F3A] transition-colors"
          >
            서비스 소개
          </Link>
        </div>

        {/* Main Login Card (Consistent 2px Bordered Clinical Surface) */}
        <div className="bg-white rounded-2xl border-2 border-[#94A3B8] shadow-[0_2px_8px_rgba(11,31,58,0.06)] p-7 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <Link href="/" className="inline-flex items-center gap-2">
              <div className="w-8 h-8 bg-[#0B1F3A] rounded-lg flex items-center justify-center relative">
                <span className="text-white font-extrabold text-base leading-none">R</span>
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 absolute -top-0.5 -right-0.5 ring-2 ring-white" />
              </div>
              <span className="font-extrabold text-xl tracking-[-0.03em] text-[#0B1F3A]">
                RabTube
              </span>
            </Link>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A] pt-1">
              {user ? '이미 로그인되어 있습니다' : '시작하기'}
            </h1>
            <p className="text-xs sm:text-sm text-[#516178] leading-relaxed">
              {user
                ? `${profile?.name || '회원'}님으로 접속 중입니다.`
                : 'RabTube는 치과의사 면허 인증 후 이용 가능한 폐쇄형 임상 영상 플랫폼입니다.'}
            </p>
          </div>

          {user ? (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-teal-50 border border-teal-200 p-4 flex items-center gap-2.5 text-xs font-semibold text-teal-800">
                <CheckCircle2 size={17} className="text-teal-700 shrink-0" aria-hidden="true" />
                <span>바로 크리에이터 스튜디오나 피드로 이동하실 수 있습니다.</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <Link
                  href="/my"
                  className="py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs sm:text-sm font-bold text-center transition-colors"
                >
                  크리에이터 스튜디오
                </Link>
                <Link
                  href="/"
                  className="py-2.5 rounded-xl bg-white hover:bg-[#F7F9FB] border border-[#CBD5E1] text-[#0B1F3A] text-xs sm:text-sm font-bold text-center transition-colors"
                >
                  피드 둘러보기
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div>
                <button
                  type="button"
                  onClick={() => {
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
                  <span>카카오로 3초 만에 시작하기</span>
                </button>

                {error && (
                  <div className="mt-3 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl text-center font-semibold">
                    {getErrorMessage(error)}
                  </div>
                )}
              </div>

              {/* 3-Step Next Journey Preview */}
              <div className="rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] p-4 space-y-2.5">
                <p className="text-xs font-bold text-[#0B1F3A] inline-flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-teal-700" aria-hidden="true" />
                  <span>가입 후 진행 순서</span>
                </p>
                <ol className="space-y-1.5 text-xs text-[#516178]">
                  <li className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-[#0B1F3A] text-white font-bold text-[11px] inline-flex items-center justify-center shrink-0">
                      1
                    </span>
                    <span className="font-semibold text-[#0B1F3A]">카카오 3초 간편가입</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-white border border-[#CBD5E1] text-[#516178] font-bold text-[11px] inline-flex items-center justify-center shrink-0">
                      2
                    </span>
                    <span>치과의사 면허 인증 (정회원 승인)</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-white border border-[#CBD5E1] text-[#516178] font-bold text-[11px] inline-flex items-center justify-center shrink-0">
                      3
                    </span>
                    <span>임상 영상 무료 업로드 (₩0) · 순매출 70% 원화 정산</span>
                  </li>
                </ol>
              </div>

              {/* Quiet escape links */}
              <div className="pt-2 border-t border-[#E5EAF0] flex items-center justify-between text-xs">
                <Link
                  href="/"
                  className="text-[#516178] hover:text-[#0B1F3A] font-semibold inline-flex items-center gap-1 transition-colors"
                >
                  <span>로그인 없이 피드 둘러보기</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
                <Link
                  href="/about"
                  className="text-teal-700 hover:text-teal-800 font-semibold transition-colors"
                >
                  자세히 보기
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
