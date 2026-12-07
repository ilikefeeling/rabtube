/**
 * AI 스마트 안경 기종별 촬영·편집 프리셋 및 USB/폴더 수술 세션 자동 그룹핑 엔진
 *
 * - 서버 비용 $0 (100% 브라우저 로컬 분석)
 * - Meta Ray-Ban / RayNeo·Rokid / 치과 루페 카메라 / 스마트폰 POV 범용 대응
 */

import { sortVideoClipsByTime } from './videoGate';
import type { CropConfig } from './clientVideoExporter';

export type AiGlassesPresetId =
  | 'meta_rayban'
  | 'android_glasses'
  | 'loupe_cam'
  | 'smartphone_pov';

export interface AiGlassesPreset {
  id: AiGlassesPresetId;
  name: string;
  shortName: string;
  description: string;
  recommendedCrop: CropConfig;
  typicalClipMinutes: string;
  badge: string;
}

export const AI_GLASSES_PRESETS: AiGlassesPreset[] = [
  {
    id: 'meta_rayban',
    name: 'Meta Ray-Ban 스마트 안경',
    shortName: 'Meta Ray-Ban',
    description: '1~3분 자동 분할·광각 촬영본을 구강 중심(1.5x 하향 시선 보정)으로 최적화',
    recommendedCrop: { zoom: 1.5, centerX: 0.5, centerY: 0.57 },
    typicalClipMinutes: '1~3분 분할',
    badge: '인기',
  },
  {
    id: 'android_glasses',
    name: '범용 AI 안경 (RayNeo · Rokid · XREAL)',
    shortName: '범용 AI 안경',
    description: '16:9 광각 1인칭 시야에서 구강 영역을 1.5x 확대해 1080p 학습본으로 표준화',
    recommendedCrop: { zoom: 1.5, centerX: 0.5, centerY: 0.54 },
    typicalClipMinutes: '3~5분 분할',
    badge: '16:9',
  },
  {
    id: 'loupe_cam',
    name: '치과 루페 장착 카메라',
    shortName: '루페 카메라',
    description: '이미 구강 근접 화각으로 촬영된 영상을 크롭 없이(1.0x) 원본 구도 그대로 표준화',
    recommendedCrop: { zoom: 1, centerX: 0.5, centerY: 0.5 },
    typicalClipMinutes: '연속 녹화',
    badge: '근접',
  },
  {
    id: 'smartphone_pov',
    name: '스마트폰 거치 · 어시스트 촬영',
    shortName: '스마트폰',
    description: '진료실 스마트폰·아이폰 HEVC 촬영본을 1.5x 구강 중심 H.264 1080p로 변환',
    recommendedCrop: { zoom: 1.5, centerX: 0.5, centerY: 0.5 },
    typicalClipMinutes: '단일·분할',
    badge: 'HEVC 호환',
  },
];

export function getAiGlassesPreset(id?: string | null): AiGlassesPreset {
  return (
    AI_GLASSES_PRESETS.find((p) => p.id === id) ?? AI_GLASSES_PRESETS[0]
  );
}

export interface SurgeryClipSession {
  id: string;
  label: string;
  dateLabel: string;
  timeRangeLabel: string;
  clips: File[];
  totalSizeBytes: number;
  startMs: number;
  endMs: number;
}

const SUPPORTED_VIDEO_EXTS = new Set(['mp4', 'mov', 'webm', 'avi', 'm4v']);

export function isSupportedVideoFile(file: File): boolean {
  if (file.type && file.type.startsWith('video/')) return true;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return SUPPORTED_VIDEO_EXTS.has(ext);
}

/**
 * USB 연결된 AI 안경 폴더(DCIM 등)에서 선택한 다수의 영상 파일을
 * 촬영 시각(lastModified) 간격 기준으로 수술 세션 단위(기본 20분 이내)로 자동 그룹핑합니다.
 */
export function groupClipsBySurgerySession(
  rawFiles: File[],
  maxGapMinutes = 20
): SurgeryClipSession[] {
  const videoFiles = sortVideoClipsByTime(rawFiles.filter(isSupportedVideoFile));
  if (videoFiles.length === 0) return [];

  const maxGapMs = maxGapMinutes * 60 * 1000;
  const groups: File[][] = [];

  for (const file of videoFiles) {
    const prevGroup = groups[groups.length - 1];
    if (!prevGroup) {
      groups.push([file]);
      continue;
    }
    const lastFile = prevGroup[prevGroup.length - 1];
    const gap = Math.abs((file.lastModified || 0) - (lastFile.lastModified || 0));
    if (gap <= maxGapMs) {
      prevGroup.push(file);
    } else {
      groups.push([file]);
    }
  }

  // 최신 촬영 세션이 위로 오도록 역순 정렬
  return groups
    .map((clips, idx) => {
      const startMs = clips[0].lastModified || Date.now();
      const endMs = clips[clips.length - 1].lastModified || startMs;
      const startDate = new Date(startMs);
      const endDate = new Date(endMs);

      const dateLabel = startDate.toLocaleDateString('ko-KR', {
        month: 'short',
        day: 'numeric',
        weekday: 'short',
      });
      const fmtHm = (d: Date) =>
        `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const timeRangeLabel =
        clips.length > 1 && fmtHm(startDate) !== fmtHm(endDate)
          ? `${fmtHm(startDate)} ~ ${fmtHm(endDate)}`
          : fmtHm(startDate);

      const totalSizeBytes = clips.reduce((sum, f) => sum + f.size, 0);

      return {
        id: `session_${startMs}_${idx}`,
        label: `수술 세션 #${idx + 1}`,
        dateLabel,
        timeRangeLabel,
        clips,
        totalSizeBytes,
        startMs,
        endMs,
      };
    })
    .sort((a, b) => b.startMs - a.startMs);
}

