'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';

/**
 * @deprecated 구 포인트(/points) 페이지는 원화 정산 관리(/settlements)로 통합되었습니다.
 */
export default function LegacyPointsRedirectPage() {
  const router = useRouter();
  const locale = useLocale();

  useEffect(() => {
    router.replace(`/${locale}/settlements`);
  }, [router, locale]);

  return (
    <div className="min-h-screen bg-[#F4F0E8] flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-teal-700 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}
