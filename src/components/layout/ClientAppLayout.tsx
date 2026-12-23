'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import Header from '@/components/Header';
import Sidebar from '@/components/Sidebar';
import MobileBottomNav from '@/components/MobileBottomNav';
import Footer from '@/components/Footer';
import UploaderGuideModal from '@/components/UploaderGuideModal';
import { useUIStore } from '@/store/uiStore';

export default function ClientAppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, profile, loading: authLoading } = useAuth();
  const { isDesktopSidebarOpen } = useUIStore();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const normalizedPath = pathname?.replace(/^\/(ko|en)(?=\/|$)/, '') || '/';
  const locale = pathname?.startsWith('/en') ? 'en' : 'ko';
  const isAuthPage = pathname?.includes('/auth/');
  const isStandaloneAuthPage =
    pathname?.includes('/auth/admin-login') || pathname?.includes('/auth/kakao/success');
  const isVerifyPage = pathname?.includes('/dashboard/verify');
  const isAboutPage = pathname?.includes('/about');
  const PROTECTED_PREFIXES = ['/my', '/settlements', '/points', '/billing', '/upload', '/edit'];
  const isProtectedRoute = PROTECTED_PREFIXES.some(
    (p) => normalizedPath === p || normalizedPath.startsWith(`${p}/`)
  );
  const needsVerification = user && profile && ['associate', 'pending', 'rejected'].includes(profile.status);

  // 비로그인 사용자가 인증 필요 페이지(/my, /settlements, /upload 등) 접근 시 UI 셸 노출 없이 즉시 로그인으로 리다이렉트
  useEffect(() => {
    if (!authLoading && !user && isProtectedRoute) {
      router.replace(`/${locale}/auth/login`);
    }
  }, [authLoading, user, isProtectedRoute, router, locale]);

  // 로그인한 미승인 유저만 면허 인증 페이지로 안내 (비로그인 유저 및 /about 안내는 자유 탐색 허용)
  useEffect(() => {
    if (!authLoading && user && needsVerification && !isVerifyPage && !isAuthPage && !isAboutPage) {
      router.push('/dashboard/verify');
    }
  }, [authLoading, user, needsVerification, isVerifyPage, isAuthPage, isAboutPage, router]);

  if (isStandaloneAuthPage) {
    return <>{children}</>;
  }

  // 비로그인 보호 라우트 접근 시 UI 셸 완전 차단
  if (isProtectedRoute && (authLoading || !user)) {
    return (
      <div className="h-[100dvh] bg-[#F4F0E8] flex items-center justify-center text-sm font-semibold text-[#516178]">
        로그인 상태를 확인 중입니다…
      </div>
    );
  }

  // 리다이렉션 도중 화면 깜빡임 방지
  if (needsVerification && !isVerifyPage && !isAboutPage && !isAuthPage) {
    return <div className="h-screen bg-[#EDF2F7] flex items-center justify-center text-sm font-semibold text-[#516178]">인증 상태를 확인 중입니다…</div>;
  }

  return (
    <div className="h-screen h-[100dvh] bg-[#EDF2F7] flex flex-col">
      <Header />
      <div className="flex flex-1 overflow-hidden min-h-0">
        {mounted && isDesktopSidebarOpen && <Sidebar />}
        <main className="flex-1 w-full relative min-w-0 overflow-y-auto flex flex-col">
          <div className="flex-1 flex flex-col">
            {children}
          </div>
          <Footer />
        </main>
      </div>
      {!isAuthPage && <MobileBottomNav />}
      <UploaderGuideModal />
    </div>
  );
}
