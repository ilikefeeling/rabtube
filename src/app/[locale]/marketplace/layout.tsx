'use client';

import { useUIStore } from '@/store/uiStore';

export default function MarketplaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isDesktopSidebarOpen } = useUIStore();

  return (
    <div className="bg-[#EDF2F7] h-full">
      {children}
    </div>
  );
}
