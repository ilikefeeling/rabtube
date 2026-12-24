'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, ShoppingBag, Upload, LayoutDashboard, Wallet, Info, CreditCard } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useLocale } from 'next-intl';

export default function MobileBottomNav() {
  const pathname = usePathname();
  const normalizedPath = pathname.replace(/^\/[a-zA-Z]{2}/, '') || '/';
  const { user, isStudent } = useAuth();
  const locale = useLocale();
  const isEn = locale === 'en';

  const items = isStudent
    ? [
        { href: '/', icon: Home, label: isEn ? 'Feed' : '교육 피드', isUpload: false },
        { href: '/about', icon: Info, label: isEn ? 'About' : '소개', isUpload: false },
        { href: '/billing', icon: CreditCard, label: isEn ? 'Payments' : '결제내역', isUpload: false },
      ]
    : [
        { href: '/', icon: Home, label: isEn ? 'Feed' : '피드', isUpload: false },
        { href: '/marketplace', icon: ShoppingBag, label: isEn ? 'Market' : '마켓', isUpload: false },
        {
          href: user ? '/upload' : '/auth/login',
          icon: Upload,
          label: isEn ? 'Upload' : '업로드',
          isUpload: true,
        },
        { href: '/my', icon: LayoutDashboard, label: isEn ? 'Studio' : '스튜디오', isUpload: false },
        { href: '/settlements', icon: Wallet, label: isEn ? 'Payout' : '정산', isUpload: false },
      ];

  return (
    <nav
      aria-label="모바일 하단 탐색"
      className="md:hidden shrink-0 z-30 bg-[#FCFAF6]/95 backdrop-blur-md border-t border-slate-900/10 pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className={`grid ${isStudent ? 'grid-cols-3' : 'grid-cols-5'} h-14 items-center px-1`}>
        {items.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === '/'
              ? normalizedPath === '/'
              : normalizedPath === item.href || normalizedPath.startsWith(`${item.href}/`);

          if (item.isUpload) {
            return (
              <Link
                key={item.label}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className="flex flex-col items-center justify-center gap-0.5 py-1"
              >
                <span className="w-9 h-7 rounded-full bg-gradient-to-br from-[#0F766E] to-[#0D9488] text-white inline-flex items-center justify-center shadow-sm">
                  <Icon size={16} strokeWidth={2.2} aria-hidden="true" />
                </span>
                <span className="text-[10px] font-bold text-[#0F766E] leading-none">
                  {item.label}
                </span>
              </Link>
            );
          }

          return (
            <Link
              key={item.label}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 py-1 rounded-xl transition-colors ${
                isActive ? 'text-[#0F766E]' : 'text-slate-500 active:text-[#0F172A]'
              }`}
            >
              <Icon
                size={19}
                strokeWidth={isActive ? 2.3 : 1.8}
                aria-hidden="true"
              />
              <span
                className={`text-[10px] leading-none ${
                  isActive ? 'font-extrabold text-[#0F766E]' : 'font-semibold'
                }`}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

