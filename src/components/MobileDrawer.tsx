'use client';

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
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useEffect } from 'react';
import { useTranslations } from 'next-intl';

export default function MobileDrawer() {
  const { isDrawerOpen, setIsDrawerOpen, setIsUploaderGuideOpen } = useUIStore();
  const pathname = usePathname();
  const normalizedPath = pathname.replace(/^\/[a-zA-Z]{2}/, '') || '/';
  const { profile } = useAuth();
  const t = useTranslations('Sidebar');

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

  const navItems = [
    { href: '/', icon: Home, label: t('feed') },
    { href: '/about', icon: Info, label: t('about') },
    { href: '/marketplace', icon: ShoppingBag, label: t('marketplace') },
    { href: '/my', icon: LayoutDashboard, label: t('my_cases') },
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

  if (!isDrawerOpen) return null;

  return (
    <>
      <div
        className="fixed inset-0 bg-[#0B1F3A]/45 backdrop-blur-[2px] z-50"
        onClick={() => setIsDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="모바일 탐색 메뉴"
        className="fixed top-0 left-0 bottom-0 w-64 bg-white z-50 shadow-2xl flex flex-col overscroll-contain"
      >
        <div className="h-14 flex items-center px-4 border-b border-[#E5EAF0] justify-between shrink-0">
          <Link
            href="/"
            onClick={() => setIsDrawerOpen(false)}
            className="flex items-center gap-2"
          >
            <div className="w-7 h-7 bg-[#0B1F3A] rounded-lg flex items-center justify-center relative">
              <span className="text-white font-extrabold text-[15px] leading-none">R</span>
              <span className="w-1.5 h-1.5 rounded-full bg-teal-400 absolute -top-0.5 -right-0.5 ring-2 ring-white" />
            </div>
            <span className="font-extrabold text-[18px] tracking-[-0.03em] text-[#0B1F3A]">
              RabTube
            </span>
          </Link>
          <button
            type="button"
            aria-label="메뉴 닫기"
            onClick={() => setIsDrawerOpen(false)}
            className="w-9 h-9 inline-flex items-center justify-center hover:bg-slate-100 rounded-xl transition-colors text-slate-500 cursor-pointer"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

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
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-colors relative ${
                  isActive
                    ? 'bg-[#EEF3F8] font-bold text-[#0B1F3A]'
                    : 'hover:bg-[#F7F9FB] text-[#516178] hover:text-[#0B1F3A] font-medium'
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

          <div className="pt-3 mt-3 border-t border-[#CBD5E1]">
            <button
              type="button"
              onClick={() => {
                setIsDrawerOpen(false);
                setIsUploaderGuideOpen(true);
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl border-2 border-[#94A3B8] bg-[#F8FAFC] hover:border-[#0B1F3A] hover:bg-white text-[#0B1F3A] font-bold transition-colors cursor-pointer"
            >
              <BookOpen size={18} className="text-teal-700 shrink-0" aria-hidden="true" />
              <span className="text-[13.5px] tracking-[-0.01em]">업로더 가이드</span>
            </button>
          </div>

          {adminItems.length > 0 && (
            <>
              <div className="my-4 border-t border-[#E5EAF0]" />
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
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-colors relative ${
                      isActive
                        ? 'bg-rose-50 font-bold text-rose-700'
                        : 'hover:bg-[#F7F9FB] text-[#516178] hover:text-[#0B1F3A] font-medium'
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
      </aside>
    </>
  );
}
