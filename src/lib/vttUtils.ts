/**
 * WebVTT (.vtt) 자막 파싱 · 직렬화 · 실시간 큐 조회 유틸리티
 */

export interface VttCue {
  startSec: number;
  endSec: number;
  text: string;
}

export function formatVttTimestamp(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const totalMs = Math.round(safe * 1000);
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor((totalMs % 3_600_000) / 60_000);
  const s = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(
    2,
    '0'
  )}.${String(ms).padStart(3, '0')}`;
}

export function parseVttTimestamp(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    const h = Number(parts[0]) || 0;
    const m = Number(parts[1]) || 0;
    const s = Number(parts[2]) || 0;
    return h * 3600 + m * 60 + s;
  }
  if (parts.length === 2) {
    const m = Number(parts[0]) || 0;
    const s = Number(parts[1]) || 0;
    return m * 60 + s;
  }
  return Number(cleaned) || 0;
}

/**
 * WebVTT(또는 SRT 호환) 문자열을 VttCue 배열로 파싱합니다.
 */
export function parseVtt(vttText?: string | null): VttCue[] {
  if (!vttText || !vttText.trim()) return [];

  const normalized = vttText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: VttCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0].toUpperCase().startsWith('WEBVTT') || lines[0].startsWith('NOTE')) {
      continue;
    }

    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;

    const [startRaw, endRawWithSettings] = lines[timeLineIdx].split('-->');
    if (!startRaw || !endRawWithSettings) continue;

    const endRaw = endRawWithSettings.trim().split(/\s+/)[0];
    const startSec = parseVttTimestamp(startRaw);
    const endSec = parseVttTimestamp(endRaw);
    const text = lines.slice(timeLineIdx + 1).join('\n').trim();

    if (text && endSec > startSec) {
      cues.push({ startSec, endSec, text });
    }
  }

  return cues.sort((a, b) => a.startSec - b.startSec);
}

/**
 * VttCue 배열을 표준 WebVTT 문자열로 직렬화합니다.
 */
export function serializeVtt(cues: VttCue[]): string {
  const valid = cues
    .filter((c) => c.text.trim() && c.endSec > c.startSec)
    .sort((a, b) => a.startSec - b.startSec);

  if (valid.length === 0) return '';

  const body = valid
    .map(
      (c) =>
        `${formatVttTimestamp(c.startSec)} --> ${formatVttTimestamp(c.endSec)}\n${c.text.trim()}`
    )
    .join('\n\n');

  return `WEBVTT\n\n${body}\n`;
}

/**
 * 현재 재생 시각에 해당하는 자막 텍스트를 반환합니다.
 */
export function getActiveCueText(cues: VttCue[], currentTimeSec: number): string {
  if (!cues.length) return '';
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (currentTimeSec >= c.startSec && currentTimeSec <= c.endSec) {
      return c.text;
    }
    if (c.startSec > currentTimeSec) break;
  }
  return '';
}

/**
 * SRT 문자열이 들어온 경우 표준 WEBVTT 헤더/타임스탬프 형식으로 정규화합니다.
 */
export function normalizeSubtitleText(raw: string): string {
  const cues = parseVtt(raw);
  if (cues.length > 0) return serializeVtt(cues);
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed.toUpperCase().startsWith('WEBVTT') ? trimmed : `WEBVTT\n\n${trimmed}`;
}

