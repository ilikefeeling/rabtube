/**
 * 브라우저 초경량 오디오 추출기 (전송량 99% 절감)
 *
 * - 대용량 MP4(최대 450~900MB)를 서버로 전송하지 않고,
 *   브라우저 로컬에서 8kHz 모노 16-bit WAV(분당 약 0.96MB)만 추출합니다.
 * - Vercel Serverless 요청 제한(4.5MB)을 안전하게 준수하도록 2분(120초 ≈ 1.92MB WAV) 단위로
 *   청크 분할해 base64로 반환합니다.
 */

export interface AudioChunkPayload {
  offsetSec: number;
  durationSec: number;
  mimeType: 'audio/wav';
  base64: string;
}

const TARGET_SAMPLE_RATE = 8000; // 음성 STT 최적화 (분당 960KB)
const CHUNK_DURATION_SEC = 120;  // 청크당 2분 ≈ 1.92MB WAV (base64 약 2.56MB)

function encodeMonoWav16(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true);  // Linear PCM
  view.setUint16(22, 1, true);  // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...Array.from(bytes.subarray(i, i + chunkSize))));
  }
  return btoa(parts.join(''));
}

/**
 * 영상 파일에서 음성 STT용 초경량 8kHz 모노 WAV 청크 배열을 추출합니다.
 */
export async function extractLightweightAudioChunks(
  file: File,
  onProgress?: (pct: number) => void
): Promise<AudioChunkPayload[]> {
  onProgress?.(5);
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('현재 브라우저가 오디오 추출(AudioContext)을 지원하지 않습니다.');
  }

  const MAX_BROWSER_AUDIO_EXTRACT_BYTES = 350 * 1024 * 1024; // 350MB (브라우저 OOM 방지)
  if (file.size > MAX_BROWSER_AUDIO_EXTRACT_BYTES) {
    throw new Error(
      '브라우저 메모리 보호를 위해 350MB 초과 영상은 자동 음성 추출을 지원하지 않습니다. 편집기에서 용량을 줄이거나 .vtt/.srt 자막을 직접 업로드해 주세요.'
    );
  }

  const audioCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    const rawBuf = await file.arrayBuffer();
    onProgress?.(25);
    decoded = await audioCtx.decodeAudioData(rawBuf);
  } catch {
    await audioCtx.close().catch(() => {});
    throw new Error('영상에서 음성 트랙을 찾을 수 없습니다. 음성 해설이 포함된 영상인지 확인해 주세요.');
  } finally {
    await audioCtx.close().catch(() => {});
  }

  onProgress?.(50);

  // 모노 다운믹스 + 8kHz 선형 리샘플링
  const srcRate = decoded.sampleRate;
  const srcLen = decoded.length;
  const ch0 = decoded.getChannelData(0);
  const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : null;

  const targetLen = Math.max(1, Math.floor((srcLen * TARGET_SAMPLE_RATE) / srcRate));
  const mono = new Float32Array(targetLen);
  const ratio = srcRate / TARGET_SAMPLE_RATE;

  let peak = 0;
  for (let i = 0; i < targetLen; i++) {
    const srcIdx = Math.min(srcLen - 1, Math.floor(i * ratio));
    const sample = ch1 ? (ch0[srcIdx] + ch1[srcIdx]) * 0.5 : ch0[srcIdx];
    mono[i] = sample;
    const abs = Math.abs(sample);
    if (abs > peak) peak = abs;
  }

  if (peak < 0.002) {
    throw new Error('영상의 오디오가 무음 상태입니다. 편집기에서 음성 해설을 녹음한 뒤 자막을 생성해 주세요.');
  }

  // 2분 단위 청크 분할
  const samplesPerChunk = TARGET_SAMPLE_RATE * CHUNK_DURATION_SEC;
  const chunks: AudioChunkPayload[] = [];

  for (let start = 0; start < mono.length; start += samplesPerChunk) {
    const end = Math.min(mono.length, start + samplesPerChunk);
    const slice = mono.subarray(start, end);
    const wavBuf = encodeMonoWav16(slice, TARGET_SAMPLE_RATE);
    chunks.push({
      offsetSec: Number((start / TARGET_SAMPLE_RATE).toFixed(2)),
      durationSec: Number(((end - start) / TARGET_SAMPLE_RATE).toFixed(2)),
      mimeType: 'audio/wav',
      base64: arrayBufferToBase64(wavBuf),
    });
    onProgress?.(50 + Math.round((end / mono.length) * 50));
  }

  return chunks;
}

