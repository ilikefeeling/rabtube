'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  LayoutDashboard,
  CreditCard,
  Settings,
  Info,
  ShoppingBag,
  Users,
  BookOpen,
  ArrowDownToLine,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useUIStore } from '@/store/uiStore';
import { useLocale, useTranslations } from 'next-intl';

export default function Sidebar() {
  const pathname = usePathname();
  const normalizedPath = pathname.replace(/^\/[a-zA-Z]{2}/, '') || '/';
  const { profile, isStudent } = useAuth();
  const { setIsUploaderGuideOpen } = useUIStore();
  const locale = useLocale();
  const t = useTranslations('Sidebar');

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
        { href: '/settlements', icon: Wallet, label: locale === 'en' ? 'Settlements (70%)' : '정산 관리' },
        { href: '/billing', icon: CreditCard, label: t('billing') },
      ];

  const isAdminRoute = normalizedPath === '/admin' || normalizedPath.startsWith('/admin/');
  const adminItems =
    profile?.role === 'admin' && isAdminRoute
      ? [
          { href: '/admin/users', icon: Users, label: '회원 승인' },
          { href: '/admin/cashout', icon: ArrowDownToLine, label: '원화 정산 관리' },
          { href: '/admin', icon: Settings, label: t('admin_home') },
        ]
      : [];

  return (
    <aside
      aria-label="주요 메뉴"
      className="hidden md:flex flex-col w-56 h-[calc(100vh-56px)] sticky top-14 bg-white border-r-2 border-[#CBD5E1] overflow-y-auto shrink-0 z-20 scrollbar-hide py-4"
    >
      <nav className="flex-1 px-2.5 space-y-0.5">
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
              <span className="text-[14px] tracking-[-0.01em] truncate">{item.label}</span>
              {isActive && (
                <span className="w-1.5 h-1.5 rounded-full bg-teal-600 ml-auto shrink-0" />
              )}
            </Link>
          );
        })}

        {!isStudent && (
          <div className="pt-3 mt-3 border-t border-[#CBD5E1]">
            <button
              type="button"
              onClick={() => setIsUploaderGuideOpen(true)}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl border-2 border-[#94A3B8] bg-[#F8FAFC] hover:border-[#0B1F3A] hover:bg-white text-[#0B1F3A] font-bold transition-colors cursor-pointer"
            >
              <BookOpen size={18} className="text-teal-700 shrink-0" aria-hidden="true" />
              <span className="text-[13.5px] tracking-[-0.01em] truncate">
                {locale === 'en' ? 'Uploader Guide' : '업로더 가이드'}
              </span>
            </button>
          </div>
        )}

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
                  <span className="text-[14px] tracking-[-0.01em] truncate">{item.label}</span>
                  {isActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-600 ml-auto shrink-0" />
                  )}
                </Link>
              );
            })}
          </>
        )}
      </nav>

      <div className="px-5 py-3 mt-auto border-t border-[#F1F5F9]">
        <p className="text-[11px] text-slate-400 leading-relaxed">
          © 2026 RabTube
          <br />
          Clinical Dental Archive
        </p>
      </div>
    </aside>
  );
}
