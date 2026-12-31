/**
 * GA4 커스텀 전환 이벤트 헬퍼
 * - NEXT_PUBLIC_GA_MEASUREMENT_ID 미설정 시 window.gtag가 없으므로 안전하게 no-op 처리됩니다.
 */

declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
  }
}

export function trackEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): void {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  try {
    window.gtag('event', eventName, params ?? {});
  } catch {
    // 분석 스크립트 오류는 서비스 동작에 영향 주지 않음
  }
}

