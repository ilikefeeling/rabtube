/**
 * RabTube 영상 시간·용량 사전 게이트 및 AI 안경 클립 정렬 유틸리티
 *
 * 확정 정책 (보고서 A·B 기준):
 * - 기본 상한: 최대 15분 / 최종 출력 450MB 이하 (1080p 30fps, 3.5 Mbps 표준)
 * - 고난도 복합 케이스 예외 상한: 최대 30분 / 최종 출력 900MB 이하
 * - 편집 전 로컬 원본 입력: 최대 2GB (초과·비표준 파일은 브라우저 초간단 편집기로 컷·압축 후 업로드)
 */

export const VIDEO_LIMIT_POLICY = {
  STANDARD_MAX_DURATION_SEC: 15 * 60,        // 15분
  STANDARD_MAX_SIZE_BYTES: 450 * 1024 * 1024, // 450MB
  EXTENDED_MAX_DURATION_SEC: 30 * 60,        // 30분 (고난도 예외)
  EXTENDED_MAX_SIZE_BYTES: 900 * 1024 * 1024, // 900MB (고난도 예외)
  RAW_INPUT_MAX_SIZE_BYTES: 2 * 1024 * 1024 * 1024, // 2GB (편집기 원본 입력 상한)
  TARGET_WIDTH: 1920,
  TARGET_HEIGHT: 1080,
  TARGET_FPS: 30,
  TARGET_VIDEO_BITRATE_BPS: 3_500_000,       // 3.5 Mbps
  TARGET_AUDIO_BITRATE_BPS: 128_000,         // 128 kbps
} as const;

export const DENTAL_CHAPTER_PRESETS = [
  '마취',
  '절개',
  '박리',
  '발치',
  '골이식',
  '임플란트 식립',
  '상악동 거상',
  '봉합',
  '보철·교합 확인',
] as const;

export interface VideoGateResult {
  pass: boolean;
  requiresEditor: boolean;
  maxDurationSec: number;
  maxSizeBytes: number;
  durationExceeded: boolean;
  sizeExceeded: boolean;
  estimatedBitrateMbps: number | null;
  reasons: string[];
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export function formatTimeSec(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * 업로드 직전 파일의 길이·용량 정책 충족 여부를 판정합니다.
 */
export function evaluateVideoGate(
  file: File,
  durationSec: number | null,
  allowExtended30m: boolean
): VideoGateResult {
  const maxDurationSec = allowExtended30m
    ? VIDEO_LIMIT_POLICY.EXTENDED_MAX_DURATION_SEC
    : VIDEO_LIMIT_POLICY.STANDARD_MAX_DURATION_SEC;
  const maxSizeBytes = allowExtended30m
    ? VIDEO_LIMIT_POLICY.EXTENDED_MAX_SIZE_BYTES
    : VIDEO_LIMIT_POLICY.STANDARD_MAX_SIZE_BYTES;

  const sizeExceeded = file.size > maxSizeBytes;
  const durationExceeded =
    durationSec !== null &&
    Number.isFinite(durationSec) &&
    durationSec > maxDurationSec;

  const estimatedBitrateMbps =
    durationSec && durationSec > 0
      ? Number((((file.size * 8) / durationSec) / 1_000_000).toFixed(2))
      : null;

  const reasons: string[] = [];
  if (durationExceeded && durationSec !== null) {
    reasons.push(
      `영상 길이(${formatTimeSec(durationSec)})가 ${
        allowExtended30m ? '예외 상한(30분)' : '기본 상한(15분)'
      }을 초과했습니다.`
    );
  }
  if (sizeExceeded) {
    reasons.push(
      `파일 용량(${formatBytes(file.size)})이 ${
        allowExtended30m ? '예외 상한(900MB)' : '기본 상한(450MB)'
      }을 초과했습니다.`
    );
  }

  const pass = !sizeExceeded && !durationExceeded;

  return {
    pass,
    requiresEditor: !pass,
    maxDurationSec,
    maxSizeBytes,
    durationExceeded,
    sizeExceeded,
    estimatedBitrateMbps,
    reasons,
  };
}

/**
 * AI 안경에서 분할 녹화된 다중 클립을 촬영 시각(lastModified) → 파일명 순으로 정렬합니다.
 */
export function sortVideoClipsByTime(files: File[]): File[] {
  return [...files].sort((a, b) => {
    const diff = (a.lastModified || 0) - (b.lastModified || 0);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
}

/**
 * 브라우저에서 단일 영상 파일의 메타데이터(길이·해상도)를 빠르게 읽습니다.
 */
export function probeVideoFile(
  file: File
): Promise<{ durationSec: number; width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    };

    video.onloadedmetadata = () => {
      const durationSec = Number.isFinite(video.duration) ? video.duration : 0;
      const width = video.videoWidth || 0;
      const height = video.videoHeight || 0;
      cleanup();
      resolve({ durationSec, width, height });
    };

    video.onerror = () => {
      cleanup();
      resolve({ durationSec: 0, width: 0, height: 0 });
    };

    video.src = url;
  });
}

