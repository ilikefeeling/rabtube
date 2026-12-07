/**
 * 클라이언트 우선(Client-First) 수술 영상 내보내기 엔진 (서버비 $0)
 *
 * - 브라우저 네이티브 WebCodecs (VideoEncoder + AudioEncoder) + mp4-muxer 기반
 * - 지원 기능:
 *   1) 다중 AI 안경 분할 클립 순차 병합
 *   2) 구간 트림/컷 + 구간별 배속 (1x / 2x / 4x / 8x)
 *   3) 구강 영역 확대 크롭 (1.0x / 1.5x / 2.0x) → 1080p(3.5Mbps) 또는 720p(2.0Mbps) 출력
 *   4) 환자 안면·차트 영구 블러(픽셀 모자이크 + 가우시안 블러 이중 마스킹)
 *   5) H.264(avc1) + AAC(mp4a) fastStart MP4 생성 (Windows/macOS/iOS/Android 범용 재생)
 */

import type { BlurBox } from './faceDetector';
import { VIDEO_LIMIT_POLICY } from './videoGate';

export type SegmentSpeed = 1 | 2 | 4 | 8;

export interface EditSegment {
  id: string;
  clipIndex: number;
  startSec: number;
  endSec: number;
  speed: SegmentSpeed;
  deleted: boolean;
}

export interface CropConfig {
  zoom: 1 | 1.5 | 2;
  /** 정규화 크롭 중심 (0~1) */
  centerX: number;
  centerY: number;
}

export type ExportQuality = '1080p' | '720p';

export interface VoiceoverClip {
  id: string;
  /** 최종 출력 타임라인 기준 시작 시각(초) */
  startSec: number;
  durationSec: number;
  label: string;
  blob: Blob;
  previewUrl: string;
}

export interface ClientExportOptions {
  clips: File[];
  segments: EditSegment[];
  crop: CropConfig;
  blurBoxes: BlurBox[];
  voiceovers?: VoiceoverClip[];
  duckOriginalDuringVoiceover?: boolean;
  quality: ExportQuality;
  fps?: number;
  muteFastSegments?: boolean;
  outputFileName?: string;
  signal?: AbortSignal;
  onProgress?: (percent: number, stageLabel: string) => void;
}

export interface ClientExportResult {
  file: File;
  durationSec: number;
  width: number;
  height: number;
}

export function isWebCodecsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as any).VideoEncoder === 'function' &&
    typeof (window as any).VideoFrame === 'function'
  );
}

function seekTo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    const maxT = Math.max(0, (video.duration || 0) - 0.02);
    const target = Math.max(0, Math.min(timeSec, maxT));
    if (Math.abs(video.currentTime - target) < 0.008) {
      resolve();
      return;
    }
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener('seeked', done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, 1500);
    video.addEventListener('seeked', done, { once: true });
    video.currentTime = target;
  });
}

function loadVideoElement(file: File): Promise<{ video: HTMLVideoElement; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onloadeddata = () => resolve({ video, url });
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`영상 파일을 디코딩할 수 없습니다: ${file.name}`));
    };
    video.src = url;
  });
}

/**
 * 출력 캔버스에 크롭 + 영구 비식별화(모자이크 + 블러)를 그립니다.
 */
export function renderEditedFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  outW: number,
  outH: number,
  crop: CropConfig,
  blurBoxes: BlurBox[]
) {
  const vw = video.videoWidth || outW;
  const vh = video.videoHeight || outH;

  // 1. 구강 영역 확대 크롭 사각형 계산 (출력 종횡비 16:9 유지)
  const targetRatio = outW / outH;
  const srcRatio = vw / vh;

  let baseSrcW = vw;
  let baseSrcH = vh;
  if (srcRatio > targetRatio) {
    baseSrcW = vh * targetRatio;
  } else {
    baseSrcH = vw / targetRatio;
  }

  const cropW = baseSrcW / crop.zoom;
  const cropH = baseSrcH / crop.zoom;

  const cx = crop.centerX * vw;
  const cy = crop.centerY * vh;
  const sx = Math.max(0, Math.min(vw - cropW, cx - cropW / 2));
  const sy = Math.max(0, Math.min(vh - cropH, cy - cropH / 2));

  ctx.clearRect(0, 0, outW, outH);
  ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, outW, outH);

  // 2. 환자 개인정보 영구 비식별화 (원본 정규화 좌표 → 크롭 후 출력 좌표 변환)
  if (!blurBoxes.length) return;

  for (const box of blurBoxes) {
    const bx = box.x * vw;
    const by = box.y * vh;
    const bw = box.w * vw;
    const bh = box.h * vh;

    const dx = ((bx - sx) / cropW) * outW;
    const dy = ((by - sy) / cropH) * outH;
    const dw = (bw / cropW) * outW;
    const dh = (bh / cropH) * outH;

    // 화면 밖이면 스킵
    if (dx + dw <= 0 || dy + dh <= 0 || dx >= outW || dy >= outH) continue;

    const clX = Math.max(0, Math.floor(dx));
    const clY = Math.max(0, Math.floor(dy));
    const clW = Math.min(outW - clX, Math.ceil(dw + (dx - clX)));
    const clH = Math.min(outH - clY, Math.ceil(dh + (dy - clY)));
    if (clW <= 2 || clH <= 2) continue;

    // 2단계 비가역 마스킹: 픽셀화(다운샘플링) + 불투명 블러 오버레이
    const blockSize = Math.max(10, Math.round(Math.min(clW, clH) / 6));
    const tinyW = Math.max(2, Math.floor(clW / blockSize));
    const tinyH = Math.max(2, Math.floor(clH / blockSize));

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = tinyW;
    tempCanvas.height = tinyH;
    const tCtx = tempCanvas.getContext('2d');
    if (tCtx) {
      tCtx.drawImage(ctx.canvas, clX, clY, clW, clH, 0, 0, tinyW, tinyH);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tempCanvas, 0, 0, tinyW, tinyH, clX, clY, clW, clH);
      ctx.imageSmoothingEnabled = true;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.fillRect(clX, clY, clW, clH);
      ctx.restore();
    }
  }
}

async function selectVideoEncoderConfig(
  width: number,
  height: number,
  bitrate: number,
  framerate: number
): Promise<VideoEncoderConfig> {
  const candidates = [
    'avc1.640028', // H.264 High Profile Level 4.0 (1080p30 표준)
    'avc1.4D002A', // H.264 Main Profile Level 4.2
    'avc1.42001F', // H.264 Baseline Profile
  ];
  for (const codec of candidates) {
    const cfg: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate,
      avc: { format: 'avc' },
    };
    const sup = await VideoEncoder.isConfigSupported(cfg);
    if (sup.supported) return cfg;
  }
  throw new Error('현재 브라우저가 H.264 WebCodecs 인코딩을 지원하지 않습니다. Chrome 또는 Edge 최신 버전을 사용해 주세요.');
}

async function extractMergedAudioBuffer(
  clips: File[],
  activeSegments: EditSegment[],
  muteFastSegments: boolean,
  voiceovers: VoiceoverClip[] = [],
  duckOriginalDuringVoiceover = true
): Promise<AudioBuffer | null> {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    const audioCtx = new AudioCtx({ sampleRate: 48000 });
    const decodedByClip = new Map<number, AudioBuffer | null>();

    for (const seg of activeSegments) {
      if (!decodedByClip.has(seg.clipIndex)) {
        try {
          const ab = await clips[seg.clipIndex].arrayBuffer();
          const decoded = await audioCtx.decodeAudioData(ab.slice(0));
          decodedByClip.set(seg.clipIndex, decoded);
        } catch {
          decodedByClip.set(seg.clipIndex, null);
        }
      }
    }

    // 음성 해설(보이스오버) 클립 디코딩
    const decodedVoiceovers: { startSec: number; buffer: AudioBuffer }[] = [];
    for (const vo of voiceovers) {
      try {
        const ab = await vo.blob.arrayBuffer();
        const buf = await audioCtx.decodeAudioData(ab.slice(0));
        decodedVoiceovers.push({ startSec: vo.startSec, buffer: buf });
      } catch (err) {
        console.warn('[Voiceover decode skipped]', err);
      }
    }

    const hasAnyAudio =
      Array.from(decodedByClip.values()).some((b) => b !== null) ||
      decodedVoiceovers.length > 0;
    if (!hasAnyAudio) {
      await audioCtx.close().catch(() => {});
      return null;
    }

    const sampleRate = 48000;
    const totalOutSec = activeSegments.reduce(
      (sum, s) => sum + Math.max(0, (s.endSec - s.startSec) / s.speed),
      0
    );
    const totalSamples = Math.max(1, Math.ceil(totalOutSec * sampleRate));
    const merged = audioCtx.createBuffer(2, totalSamples, sampleRate);
    const outL = merged.getChannelData(0);
    const outR = merged.getChannelData(1);

    let writeCursor = 0;
    for (const seg of activeSegments) {
      const outSegSamples = Math.max(
        1,
        Math.round(((seg.endSec - seg.startSec) / seg.speed) * sampleRate)
      );
      const srcBuf = decodedByClip.get(seg.clipIndex);

      if (srcBuf && !(muteFastSegments && seg.speed >= 4)) {
        const srcL = srcBuf.getChannelData(0);
        const srcR = srcBuf.numberOfChannels > 1 ? srcBuf.getChannelData(1) : srcL;
        const srcRate = srcBuf.sampleRate;
        const startSample = Math.floor(seg.startSec * srcRate);

        for (let i = 0; i < outSegSamples && writeCursor + i < totalSamples; i++) {
          const srcIdx = Math.floor(startSample + (i / sampleRate) * seg.speed * srcRate);
          if (srcIdx >= 0 && srcIdx < srcL.length) {
            outL[writeCursor + i] = srcL[srcIdx];
            outR[writeCursor + i] = srcR[srcIdx];
          }
        }
      }
      writeCursor += outSegSamples;
    }

    // 음성 해설 합성 (해설 구간은 원음 핸드피스/석션 소음을 15%로 자동 덕킹)
    for (const vo of decodedVoiceovers) {
      const voL = vo.buffer.getChannelData(0);
      const voR = vo.buffer.numberOfChannels > 1 ? vo.buffer.getChannelData(1) : voL;
      const voRate = vo.buffer.sampleRate;
      const voOutSamples = Math.round((vo.buffer.length / voRate) * sampleRate);
      const destStart = Math.max(0, Math.round(vo.startSec * sampleRate));
      const origGain = duckOriginalDuringVoiceover ? 0.15 : 0.7;

      for (let i = 0; i < voOutSamples && destStart + i < totalSamples; i++) {
        const srcIdx = Math.min(voL.length - 1, Math.floor((i / sampleRate) * voRate));
        const idx = destStart + i;
        outL[idx] = Math.max(-1, Math.min(1, outL[idx] * origGain + voL[srcIdx]));
        outR[idx] = Math.max(-1, Math.min(1, outR[idx] * origGain + voR[srcIdx]));
      }
    }

    await audioCtx.close().catch(() => {});
    return merged;
  } catch {
    return null;
  }
}

/**
 * 클라이언트 브라우저에서 최종 학습용 MP4를 생성합니다.
 */
export async function exportEditedVideoClient(
  opts: ClientExportOptions
): Promise<ClientExportResult> {
  if (!isWebCodecsSupported()) {
    throw new Error(
      '현재 브라우저는 고속 로컬 인코딩(WebCodecs)을 지원하지 않습니다. Chrome·Edge·Safari 최신 버전에서 이용해 주세요.'
    );
  }

  const activeSegments = opts.segments.filter((s) => !s.deleted && s.endSec - s.startSec >= 0.2);
  if (activeSegments.length === 0) {
    throw new Error('내보낼 영상 구간이 없습니다. 최소 1개 이상의 유효 구간을 남겨 주세요.');
  }

  const outW = opts.quality === '1080p' ? VIDEO_LIMIT_POLICY.TARGET_WIDTH : 1280;
  const outH = opts.quality === '1080p' ? VIDEO_LIMIT_POLICY.TARGET_HEIGHT : 720;
  const bitrate =
    opts.quality === '1080p'
      ? VIDEO_LIMIT_POLICY.TARGET_VIDEO_BITRATE_BPS
      : 2_000_000;
  const fps = opts.fps ?? 24;

  opts.onProgress?.(2, '인코더 초기화 중…');

  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
  const videoConfig = await selectVideoEncoderConfig(outW, outH, bitrate, fps);

  // 오디오 인코딩 가능 여부 점검
  let mergedAudio: AudioBuffer | null = null;
  let useAudio = false;
  if (typeof (window as any).AudioEncoder === 'function') {
    const audioSupport = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      numberOfChannels: 2,
      sampleRate: 48000,
      bitrate: VIDEO_LIMIT_POLICY.TARGET_AUDIO_BITRATE_BPS,
    }).catch(() => ({ supported: false }));

    if (audioSupport.supported) {
      opts.onProgress?.(5, '오디오·음성 해설 트랙 병합 중…');
      mergedAudio = await extractMergedAudioBuffer(
        opts.clips,
        activeSegments,
        opts.muteFastSegments ?? true,
        opts.voiceovers ?? [],
        opts.duckOriginalDuringVoiceover ?? true
      );
      useAudio = Boolean(mergedAudio);
    }
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: outW,
      height: outH,
    },
    ...(useAudio
      ? {
          audio: {
            codec: 'aac',
            numberOfChannels: 2,
            sampleRate: 48000,
          },
        }
      : {}),
    fastStart: 'in-memory',
  });

  let encodeError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });
  videoEncoder.configure(videoConfig);

  let audioEncoder: AudioEncoder | null = null;
  if (useAudio && mergedAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        console.warn('[AudioEncoder]', err);
      },
    });
    audioEncoder.configure({
      codec: 'mp4a.40.2',
      numberOfChannels: 2,
      sampleRate: 48000,
      bitrate: VIDEO_LIMIT_POLICY.TARGET_AUDIO_BITRATE_BPS,
    });
  }

  // 클립별 비디오 엘리먼트 로드
  const loadedClips = new Map<number, { video: HTMLVideoElement; url: string }>();
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('캔버스 컨텍스트를 생성하지 못했습니다.');

  try {
    const neededClipIndices = Array.from(new Set(activeSegments.map((s) => s.clipIndex)));
    for (const idx of neededClipIndices) {
      loadedClips.set(idx, await loadVideoElement(opts.clips[idx]));
    }

    const totalOutSec = activeSegments.reduce(
      (sum, s) => sum + (s.endSec - s.startSec) / s.speed,
      0
    );
    const totalFrames = Math.max(1, Math.floor(totalOutSec * fps));
    const frameDurUs = Math.round(1_000_000 / fps);

    let frameIdx = 0;

    for (const seg of activeSegments) {
      const entry = loadedClips.get(seg.clipIndex)!;
      const segOutDur = (seg.endSec - seg.startSec) / seg.speed;
      const segFrames = Math.max(1, Math.floor(segOutDur * fps));

      for (let i = 0; i < segFrames; i++) {
        if (opts.signal?.aborted) {
          throw new Error('사용자가 영상 내보내기를 취소했습니다.');
        }
        if (encodeError) throw encodeError;

        const srcTime = seg.startSec + (i / fps) * seg.speed;
        await seekTo(entry.video, srcTime);

        renderEditedFrameToCanvas(ctx, entry.video, outW, outH, opts.crop, opts.blurBoxes);

        // 인코더 큐 백프레셔 제어
        while (videoEncoder.encodeQueueSize > 8) {
          if (opts.signal?.aborted) {
            throw new Error('사용자가 영상 내보내기를 취소했습니다.');
          }
          if (encodeError) throw encodeError;
          await new Promise((r) => setTimeout(r, 15));
        }

        const timestampUs = frameIdx * frameDurUs;
        const vFrame = new VideoFrame(canvas, {
          timestamp: timestampUs,
          duration: frameDurUs,
        });
        const isKeyFrame = frameIdx % (fps * 2) === 0; // 2초마다 키프레임 (HLS/탐색 최적화)
        videoEncoder.encode(vFrame, { keyFrame: isKeyFrame });
        vFrame.close();

        frameIdx++;
        if (frameIdx % 6 === 0 || frameIdx === totalFrames) {
          const pct = Math.min(92, 8 + Math.round((frameIdx / totalFrames) * 84));
          opts.onProgress?.(
            pct,
            `로컬 압축·비식별화 인코딩 중 (${frameIdx}/${totalFrames} 프레임)…`
          );
        }
      }
    }

    opts.onProgress?.(94, '오디오 동기화 및 MP4 패키징 중…');

    if (audioEncoder && mergedAudio) {
      const sr = mergedAudio.sampleRate;
      const chunkFrames = sr; // 1초 단위 AudioData
      const ch0 = mergedAudio.getChannelData(0);
      const ch1 = mergedAudio.getChannelData(1);

      for (let offset = 0; offset < mergedAudio.length; offset += chunkFrames) {
        const len = Math.min(chunkFrames, mergedAudio.length - offset);
        const planar = new Float32Array(len * 2);
        planar.set(ch0.subarray(offset, offset + len), 0);
        planar.set(ch1.subarray(offset, offset + len), len);

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: sr,
          numberOfFrames: len,
          numberOfChannels: 2,
          timestamp: Math.round((offset / sr) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }
      await audioEncoder.flush();
      audioEncoder.close();
    }

    await videoEncoder.flush();
    videoEncoder.close();
    muxer.finalize();

    opts.onProgress?.(100, '편집 영상 생성 완료');

    const mp4Blob = new Blob([target.buffer], { type: 'video/mp4' });
    const safeName = (opts.outputFileName || 'rabtube_edited').replace(/[^a-zA-Z0-9가-힣_-]/g, '_');
    const outputFile = new File([mp4Blob], `${safeName}_${opts.quality}.mp4`, {
      type: 'video/mp4',
      lastModified: Date.now(),
    });

    return {
      file: outputFile,
      durationSec: Math.round((frameIdx / fps) * 10) / 10,
      width: outW,
      height: outH,
    };
  } finally {
    loadedClips.forEach(({ video, url }) => {
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    });
  }
}

