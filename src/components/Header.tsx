'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import {
  Upload,
  Bookmark,
  LogOut,
  CreditCard,
  ShoppingBag,
  Search,
  Menu,
  Coins,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import RabBadge from '@/components/RabBadge';
import MobileDrawer from '@/components/MobileDrawer';
import { useUIStore } from '@/store/uiStore';
import { useTranslations, useLocale } from 'next-intl';

export default function Header() {
  const t = useTranslations('Header');
  const locale = useLocale();
  const { user, profile, signOut } = useAuth();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { setIsDrawerOpen, toggleDesktopSidebar } = useUIStore();
  const pathname = usePathname();

  const handleHamburgerClick = () => {
    if (window.innerWidth >= 768) {
      toggleDesktopSidebar();
    } else {
      setIsDrawerOpen(true);
    }
  };

  const submitSearch = () => {
    const q = searchValue.trim();
    if (q) {
      router.push(`/search?q=${encodeURIComponent(q)}`);
    }
  };

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('click', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('click', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleSignOut = async () => {
    await signOut();
    router.push('/auth/login');
  };

  const initials = profile?.name?.slice(0, 1) ?? '?';

  return (
    <header className="bg-white/95 backdrop-blur-md sticky top-0 z-40 border-b-2 border-[#CBD5E1] h-14 flex items-center justify-between px-3 sm:px-5 gap-3">
      {/* Left: Sidebar Toggle & Brand */}
      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={handleHamburgerClick}
          aria-label="메뉴 열기 또는 사이드바 전환"
          className="w-9 h-9 inline-flex items-center justify-center hover:bg-slate-100 rounded-xl transition-colors text-[#0B1F3A] cursor-pointer"
        >
          <Menu size={19} strokeWidth={2} aria-hidden="true" />
        </button>
        <Link href="/" className="flex items-center gap-2 group">
          <div className="w-7 h-7 bg-[#0B1F3A] group-hover:bg-teal-700 rounded-lg flex items-center justify-center transition-colors relative">
            <span className="text-white font-extrabold text-[15px] leading-none">R</span>
            <span className="w-1.5 h-1.5 rounded-full bg-teal-400 absolute -top-0.5 -right-0.5 ring-2 ring-white" />
          </div>
          <span className="font-extrabold text-[18px] tracking-[-0.03em] text-[#0B1F3A] hidden sm:block">
            RabTube
          </span>
        </Link>
      </div>

      {/* Center: Clinical Search Bar */}
      <div className="hidden md:flex flex-1 max-w-[540px] mx-2 items-center">
        <div className="flex w-full items-center border border-[#DCE3EC] rounded-full overflow-hidden bg-[#F7F9FB] focus-within:bg-white focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-600/15 transition-colors">
          <div className="pl-3.5 pr-2 text-slate-400" aria-hidden="true">
            <Search size={16} />
          </div>
          <input
            type="search"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            placeholder={t('search_ph')}
            aria-label={t('search_ph')}
            className="w-full bg-transparent border-none focus:outline-none py-2 text-[13.5px] text-[#0B1F3A] placeholder:text-slate-400"
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitSearch();
            }}
          />
          <button
            type="button"
            onClick={submitSearch}
            aria-label="검색"
            className="px-4 py-2 bg-slate-100/80 border-l border-[#DCE3EC] hover:bg-slate-200/70 transition-colors cursor-pointer text-slate-600"
          >
            <Search size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 justify-end">
        <select
          value={locale}
          aria-label="언어 선택"
          onChange={(e) => {
            const newLocale = e.target.value;
            const currentPath = pathname.replace(/^\/(ko|en)/, '') || '/';
            window.location.href = `/${newLocale}${currentPath === '/' ? '' : currentPath}`;
          }}
          className="text-xs font-semibold bg-[#F7F9FB] text-[#516178] border border-[#DCE3EC] rounded-lg px-2 py-1.5 hover:bg-slate-100 transition-colors cursor-pointer hidden sm:block"
        >
          <option value="ko">KR</option>
          <option value="en">EN</option>
        </select>

        {user ? (
          <>
            <div className="hidden sm:block">
              <RabBadge />
            </div>
            <Link
              href="/upload"
              className="inline-flex items-center gap-1.5 bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs sm:text-[13px] font-semibold px-3.5 py-2 rounded-full transition-colors"
            >
              <Upload size={14} aria-hidden="true" />
              <span className="hidden sm:inline">{t('upload')}</span>
            </Link>

            <div ref={dropdownRef} className="relative ml-0.5">
              <button
                type="button"
                aria-label="내 계정 메뉴"
                aria-expanded={isOpen}
                onClick={(e) => {
                  e.preventDefault();
                  setIsOpen((prev) => !prev);
                }}
                className="w-8 h-8 rounded-full bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center justify-center transition-colors cursor-pointer ring-2 ring-transparent focus-visible:ring-teal-500/40"
              >
                {initials}
              </button>

              {isOpen && (
                <div className="absolute right-0 top-11 bg-white border border-[#E5EAF0] rounded-2xl shadow-xl shadow-slate-900/10 p-1.5 min-w-[180px] z-50">
                  <div className="px-3 py-2.5 border-b border-[#F1F5F9] mb-1">
                    <p className="text-xs font-bold text-[#0B1F3A] truncate">
                      {t('doctor', { name: profile?.name ?? '' })}
                    </p>
                    {profile?.hospital && (
                      <p className="text-[11px] text-[#516178] truncate mt-0.5">
                        {profile.hospital}
                      </p>
                    )}
                  </div>
                  <Link
                    href="/my"
                    onClick={() => setIsOpen(false)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F7F9FB] hover:text-[#0B1F3A] rounded-xl transition-colors"
                  >
                    <Bookmark size={14} className="text-slate-400" aria-hidden="true" />
                    <span>{t('my_cases')}</span>
                  </Link>
                  <Link
                    href="/points"
                    onClick={() => setIsOpen(false)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F7F9FB] hover:text-[#0B1F3A] rounded-xl transition-colors"
                  >
                    <Coins size={14} className="text-amber-600" aria-hidden="true" />
                    <span>{t('points')}</span>
                  </Link>
                  <Link
                    href="/marketplace"
                    onClick={() => setIsOpen(false)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F7F9FB] hover:text-[#0B1F3A] rounded-xl transition-colors"
                  >
                    <ShoppingBag size={14} className="text-slate-400" aria-hidden="true" />
                    <span>마켓플레이스</span>
                  </Link>
                  {profile?.role === 'admin' && (
                    <Link
                      href="/billing"
                      onClick={() => setIsOpen(false)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F7F9FB] hover:text-[#0B1F3A] rounded-xl transition-colors"
                    >
                      <CreditCard size={14} className="text-slate-400" aria-hidden="true" />
                      <span>RAB 충전</span>
                    </Link>
                  )}
                  <div className="my-1 border-t border-[#F1F5F9]" />
                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      handleSignOut();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                  >
                    <LogOut size={14} aria-hidden="true" />
                    <span>{t('logout')}</span>
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <Link
              href="/auth/login"
              className="inline-flex items-center gap-1.5 bg-[#F7F9FB] hover:bg-slate-200/70 border border-[#DCE3EC] text-[#0B1F3A] text-xs sm:text-[13px] font-semibold px-3 sm:px-3.5 py-1.5 rounded-full transition-colors"
            >
              <Upload size={14} aria-hidden="true" />
              <span className="hidden sm:inline">{t('upload')}</span>
            </Link>
            <Link
              href="/auth/login"
              className="inline-flex items-center bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs sm:text-[13px] font-semibold px-4 py-2 rounded-full transition-colors"
            >
              {t('login')}
            </Link>
          </>
        )}
      </div>
      <MobileDrawer />
    </header>
  );
}
