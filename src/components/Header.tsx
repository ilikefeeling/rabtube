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
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import MobileDrawer from '@/components/MobileDrawer';
import { useUIStore } from '@/store/uiStore';
import { useTranslations, useLocale } from 'next-intl';

export default function Header() {
  const t = useTranslations('Header');
  const locale = useLocale();
  const { user, profile, isStudent, signOut } = useAuth();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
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
      setMobileSearchOpen(false);
      router.push(`/search?q=${encodeURIComponent(q)}`);
    }
  };

  useEffect(() => {
    if (mobileSearchOpen) {
      mobileSearchInputRef.current?.focus();
    }
  }, [mobileSearchOpen]);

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
    <>
      <header className="bg-[#FCFAF6]/90 backdrop-blur-md sticky top-0 z-40 border-b border-slate-900/10 h-14 shrink-0 flex items-center justify-between px-3 sm:px-5 gap-3">
      {/* Left: Sidebar Toggle & Brand */}
      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={handleHamburgerClick}
          aria-label="메뉴 열기 또는 사이드바 전환"
          className="w-9 h-9 inline-flex items-center justify-center hover:bg-slate-900/5 rounded-xl transition-colors text-[#0F172A] cursor-pointer"
        >
          <Menu size={19} strokeWidth={2} aria-hidden="true" />
        </button>
        <Link href="/" className="flex items-center gap-2 group">
          <div className="w-7 h-7 bg-gradient-to-br from-[#0F766E] to-[#0D9488] rounded-lg flex items-center justify-center transition-all group-hover:brightness-105 relative shadow-sm">
            <span className="text-white font-extrabold text-[15px] leading-none">R</span>
            <span className="w-1.5 h-1.5 rounded-full bg-amber-300 absolute -top-0.5 -right-0.5 ring-2 ring-[#FCFAF6]" />
          </div>
          <span className="font-extrabold text-[18px] tracking-[-0.03em] text-[#0F172A] hidden sm:block">
            RabTube
          </span>
        </Link>
      </div>

      {/* Center: Clinical Search Bar */}
      <div className="hidden md:flex flex-1 max-w-[540px] mx-2 items-center">
        <div className="flex w-full items-center border border-slate-900/15 rounded-full overflow-hidden bg-white/80 focus-within:bg-white focus-within:border-teal-700 focus-within:ring-2 focus-within:ring-teal-700/15 transition-colors">
          <div className="pl-3.5 pr-2 text-slate-400" aria-hidden="true">
            <Search size={16} />
          </div>
          <input
            type="search"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            placeholder={t('search_ph')}
            aria-label={t('search_ph')}
            className="w-full bg-transparent border-none focus:outline-none py-2 text-[13.5px] text-[#0F172A] placeholder:text-slate-400"
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitSearch();
            }}
          />
          <button
            type="button"
            onClick={submitSearch}
            aria-label="검색"
            className="px-4 py-2 bg-[#F4F0E8]/80 border-l border-slate-900/10 hover:bg-[#EAE3D7] transition-colors cursor-pointer text-slate-600"
          >
            <Search size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 justify-end">
        <button
          type="button"
          onClick={() => setMobileSearchOpen((prev) => !prev)}
          aria-label="검색"
          aria-expanded={mobileSearchOpen}
          className="md:hidden w-9 h-9 inline-flex items-center justify-center hover:bg-slate-900/5 rounded-xl transition-colors text-[#0F172A] cursor-pointer"
        >
          <Search size={18} strokeWidth={2} aria-hidden="true" />
        </button>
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
            {!isStudent ? (
              <Link
                href="/upload"
                className="btn-primary inline-flex items-center gap-1.5 !rounded-full text-xs sm:text-[13px] !px-3.5 !py-2"
              >
                <Upload size={14} aria-hidden="true" />
                <span className="hidden sm:inline">{t('upload')}</span>
              </Link>
            ) : (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-bold">
                {locale === 'en' ? 'STUDENT' : '치대·치전원 학생'}
              </span>
            )}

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
                <div className="absolute right-0 top-11 bg-white border border-[#E5EAF0] rounded-2xl shadow-xl shadow-slate-900/10 p-1.5 min-w-[190px] z-50">
                  <div className="px-3 py-2.5 border-b border-[#F1F5F9] mb-1">
                    <p className="text-xs font-bold text-[#0B1F3A] truncate">
                      {isStudent
                        ? `${profile?.name ?? ''} (${locale === 'en' ? 'Student' : '학생'})`
                        : t('doctor', { name: profile?.name ?? '' })}
                    </p>
                    {(profile?.studentSchoolName || profile?.hospital) && (
                      <p className="text-[11px] text-[#516178] truncate mt-0.5">
                        {isStudent ? profile?.studentSchoolName : profile?.hospital}
                      </p>
                    )}
                  </div>
                  {!isStudent && (
                    <>
                      <Link
                        href="/my"
                        onClick={() => setIsOpen(false)}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F7F9FB] hover:text-[#0B1F3A] rounded-xl transition-colors"
                      >
                        <Bookmark size={14} className="text-slate-400" aria-hidden="true" />
                        <span>{t('my_cases')}</span>
                      </Link>
                      <Link
                        href="/settlements"
                        onClick={() => setIsOpen(false)}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F7F9FB] hover:text-[#0B1F3A] rounded-xl transition-colors"
                      >
                        <Wallet size={14} className="text-teal-700" aria-hidden="true" />
                        <span>{locale === 'en' ? 'Settlements (70%)' : '정산 관리 (70%)'}</span>
                      </Link>
                    </>
                  )}
                  <Link
                    href="/billing"
                    onClick={() => setIsOpen(false)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F7F9FB] hover:text-[#0B1F3A] rounded-xl transition-colors"
                  >
                    <CreditCard size={14} className="text-slate-400" aria-hidden="true" />
                    <span>{locale === 'en' ? 'Payments' : '결제 내역'}</span>
                  </Link>
                  {!isStudent && (
                    <Link
                      href="/marketplace"
                      onClick={() => setIsOpen(false)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F7F9FB] hover:text-[#0B1F3A] rounded-xl transition-colors"
                    >
                      <ShoppingBag size={14} className="text-slate-400" aria-hidden="true" />
                      <span>{locale === 'en' ? 'Marketplace' : '마켓플레이스'}</span>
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
              className="inline-flex items-center gap-1.5 bg-white/80 hover:bg-white border border-slate-900/15 text-[#0F172A] text-xs sm:text-[13px] font-semibold px-3 sm:px-3.5 py-1.5 rounded-full transition-colors"
            >
              <Upload size={14} aria-hidden="true" />
              <span className="hidden sm:inline">{t('upload')}</span>
            </Link>
            <Link
              href="/auth/login"
              className="btn-primary inline-flex items-center !rounded-full text-xs sm:text-[13px] !px-4 !py-2"
            >
              {t('login')}
            </Link>
          </>
        )}
      </div>
      </header>
      {/* Mobile Expandable Search Bar (outside backdrop-blur header so fixed positioning works cleanly) */}
      {mobileSearchOpen && (
        <div className="md:hidden fixed inset-x-0 top-14 z-50 bg-[#FCFAF6]/95 backdrop-blur-md border-b border-slate-900/10 px-3 py-2.5 shadow-sm">
          <div className="flex items-center gap-2">
            <div className="flex flex-1 items-center border border-slate-900/15 rounded-full overflow-hidden bg-white focus-within:border-teal-700 focus-within:ring-2 focus-within:ring-teal-700/15 transition-colors">
              <div className="pl-3 pr-1.5 text-slate-400" aria-hidden="true">
                <Search size={15} />
              </div>
              <input
                ref={mobileSearchInputRef}
                type="search"
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                placeholder={t('search_ph')}
                aria-label={t('search_ph')}
                className="w-full bg-transparent border-none focus:outline-none py-2 text-[13.5px] text-[#0F172A] placeholder:text-slate-400"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitSearch();
                  if (e.key === 'Escape') setMobileSearchOpen(false);
                }}
              />
              <button
                type="button"
                onClick={submitSearch}
                aria-label="검색 실행"
                className="px-3.5 py-2 bg-[#F4F0E8]/80 border-l border-slate-900/10 text-slate-600 cursor-pointer"
              >
                <Search size={15} aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setMobileSearchOpen(false)}
              aria-label="검색 닫기"
              className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-slate-900/5 text-slate-500 shrink-0 cursor-pointer"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      <MobileDrawer />
    </>
  );
}
