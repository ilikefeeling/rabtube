'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useUIStore } from '@/store/uiStore';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  LayoutDashboard,
  CreditCard,
  Settings,
  ShoppingBag,
  X,
  Info,
  Users,
  BookOpen,
  ArrowDownToLine,
  Wallet,
  Globe,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useTranslations, useLocale } from 'next-intl';

export default function MobileDrawer() {
  const { isDrawerOpen, setIsDrawerOpen, setIsUploaderGuideOpen } = useUIStore();
  const pathname = usePathname();
  const normalizedPath = pathname.replace(/^\/[a-zA-Z]{2}/, '') || '/';
  const { user, profile, isStudent } = useAuth();
  const t = useTranslations('Sidebar');
  const locale = useLocale();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setIsDrawerOpen(false);
  }, [pathname, setIsDrawerOpen]);

  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isDrawerOpen, setIsDrawerOpen]);

  const navItems = isStudent
    ? [
        { href: '/', icon: Home, label: locale === 'en' ? 'Student Feed' : '교육용 피드' },
        { href: '/about', icon: Info, label: t('about') },
        { href: '/billing', icon: CreditCard, label: t('billing') },
      ]
    : [
        { href: '/', icon: Home, label: t('feed') },
        { href: '/about', icon: Info, label: t('about') },
        { href: '/marketplace', icon: ShoppingBag, label: t('marketplace') },
        { href: '/my', icon: LayoutDashboard, label: t('my_cases') },
        { href: '/settlements', icon: Wallet, label: locale === 'en' ? 'Settlements (70%)' : '정산 관리 (70%)' },
        { href: '/billing', icon: CreditCard, label: t('billing') },
      ];

  const isAdminRoute = normalizedPath === '/admin' || normalizedPath.startsWith('/admin/');
  const adminItems =
    profile?.role === 'admin' && isAdminRoute
      ? [
          { href: '/admin/users', icon: Users, label: '회원 승인' },
          { href: '/admin/cashout', icon: ArrowDownToLine, label: '출금·환전 관리' },
          { href: '/admin', icon: Settings, label: t('admin_home') },
        ]
      : [];

  if (!mounted || !isDrawerOpen) return null;

  return createPortal(
    <>
      <div
        className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-[2px] z-[100]"
        onClick={() => setIsDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="모바일 탐색 메뉴"
        className="fixed top-0 left-0 bottom-0 h-[100dvh] w-72 max-w-[82vw] bg-[#FCFAF6] z-[101] shadow-2xl border-r border-slate-900/10 flex flex-col overscroll-contain"
      >
        <div className="h-14 flex items-center px-4 border-b border-slate-900/10 justify-between shrink-0">
          <Link
            href="/"
            onClick={() => setIsDrawerOpen(false)}
            className="flex items-center gap-2"
          >
            <div className="w-7 h-7 bg-gradient-to-br from-[#0F766E] to-[#0D9488] rounded-lg flex items-center justify-center relative shadow-sm">
              <span className="text-white font-extrabold text-[15px] leading-none">R</span>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 absolute -top-0.5 -right-0.5 ring-2 ring-[#FCFAF6]" />
            </div>
            <span className="font-extrabold text-[18px] tracking-[-0.03em] text-[#0F172A]">
              RabTube
            </span>
          </Link>
          <button
            type="button"
            aria-label="메뉴 닫기"
            onClick={() => setIsDrawerOpen(false)}
            className="w-9 h-9 inline-flex items-center justify-center hover:bg-slate-900/5 rounded-xl transition-colors text-slate-600 cursor-pointer"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {user && (
          <div className="px-4 py-3 border-b border-slate-900/10 bg-white/70 shrink-0">
            <p className="text-xs font-bold text-[#0F172A] truncate">
              {isStudent
                ? `${profile?.name || user.email} (학생)`
                : profile?.name
                  ? `${profile.name} 원장`
                  : user.email}
            </p>
            {(profile?.studentSchoolName || profile?.hospital) && (
              <p className="text-[11px] text-slate-500 truncate">
                {isStudent ? profile?.studentSchoolName : profile?.hospital}
              </p>
            )}
          </div>
        )}

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
          {navItems.map((item) => {
            const isActive =
              normalizedPath === item.href ||
              (item.href !== '/' && normalizedPath.startsWith(item.href));
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsDrawerOpen(false)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-colors relative ${
                  isActive
                    ? 'bg-teal-700/10 font-bold text-[#0F172A]'
                    : 'hover:bg-slate-900/5 text-[#334155] hover:text-[#0F172A] font-medium'
                }`}
              >
                <Icon
                  size={19}
                  strokeWidth={isActive ? 2.25 : 1.85}
                  className={isActive ? 'text-teal-700' : 'text-slate-400'}
                  aria-hidden="true"
                />
                <span className="text-[14px] tracking-[-0.01em]">{item.label}</span>
                {isActive && (
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-600 ml-auto shrink-0" />
                )}
              </Link>
            );
          })}

          {!isStudent && (
            <div className="pt-3 mt-3 border-t border-slate-900/10">
              <button
                type="button"
                onClick={() => {
                  setIsDrawerOpen(false);
                  setIsUploaderGuideOpen(true);
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-teal-700/30 bg-white hover:border-teal-700 text-[#0F172A] font-bold transition-colors cursor-pointer shadow-sm"
              >
                <BookOpen size={18} className="text-teal-700 shrink-0" aria-hidden="true" />
                <span className="text-[13.5px] tracking-[-0.01em]">
                  {locale === 'en' ? 'Uploader Guide' : '업로더 가이드'}
                </span>
              </button>
            </div>
          )}

          {adminItems.length > 0 && (
            <>
              <div className="my-4 border-t border-slate-900/10" />
              <div className="px-3.5 pb-1.5 pt-0.5">
                <span className="text-[11px] font-semibold text-slate-400 tracking-wide">
                  관리자 메뉴
                </span>
              </div>
              {adminItems.map((item) => {
                const isActive = normalizedPath === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setIsDrawerOpen(false)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-colors relative ${
                      isActive
                        ? 'bg-rose-50 font-bold text-rose-700'
                        : 'hover:bg-slate-900/5 text-[#334155] hover:text-[#0F172A] font-medium'
                    }`}
                  >
                    <Icon
                      size={19}
                      strokeWidth={isActive ? 2.25 : 1.85}
                      className={isActive ? 'text-rose-600' : 'text-slate-400'}
                      aria-hidden="true"
                    />
                    <span className="text-[14px] tracking-[-0.01em]">{item.label}</span>
                    {isActive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-600 ml-auto shrink-0" />
                    )}
                  </Link>
                );
              })}
            </>
          )}
        </nav>

        <div className="px-4 py-3 border-t border-slate-900/10 flex items-center justify-between gap-2 shrink-0 pb-[calc(12px+env(safe-area-inset-bottom,0px))]">
          <span className="text-[11px] text-slate-400 font-medium">© 2026 RabTube</span>
          <div className="inline-flex items-center gap-1.5">
            <Globe size={13} className="text-slate-400" aria-hidden="true" />
            <select
              value={locale}
              aria-label="언어 선택"
              onChange={(e) => {
                const newLocale = e.target.value;
                const currentPath = pathname.replace(/^\/(ko|en)/, '') || '/';
                window.location.href = `/${newLocale}${currentPath === '/' ? '' : currentPath}`;
              }}
              className="text-xs font-semibold bg-white text-[#334155] border border-slate-900/15 rounded-lg px-2 py-1 cursor-pointer"
            >
              <option value="ko">KR</option>
              <option value="en">EN</option>
            </select>
          </div>
        </div>
      </aside>
    </>,
    document.body
  );
}
