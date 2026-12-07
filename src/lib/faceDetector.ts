/**
 * 온디바이스 MediaPipe 얼굴 감지 모듈 (서버 비용 $0)
 *
 * - 편집기에서 "AI 얼굴 자동 감지" 클릭 시에만 @mediapipe/tasks-vision을 동적 로드합니다.
 * - 영상의 대표 프레임 여러 장을 로컬 캔버스에서 샘플링해 환자/스태프 안면 위치를
 *   정규화 좌표(0~1) 블러 박스로 반환합니다.
 */

export interface BlurBox {
  id: string;
  /** 정규화 좌표 (0~1, 원본 영상 프레임 기준) */
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  source: 'ai' | 'manual';
}

let cachedDetector: any = null;

async function getFaceDetector() {
  if (cachedDetector) return cachedDetector;
  const vision = await import('@mediapipe/tasks-vision');
  const { FaceDetector, FilesetResolver } = vision;
  const fileset = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm'
  );
  cachedDetector = await FaceDetector.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath:
        'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
      delegate: 'GPU',
    },
    runningMode: 'IMAGE',
    minDetectionConfidence: 0.45,
  }).catch(async () => {
    // WebGL/GPU 미지원 환경에서는 CPU로 안전 폴백
    return FaceDetector.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
        delegate: 'CPU',
      },
      runningMode: 'IMAGE',
      minDetectionConfidence: 0.45,
    });
  });
  return cachedDetector;
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    const clamped = Math.max(0, Math.min(timeSec, Math.max(0, (video.duration || 0) - 0.05)));
    if (Math.abs(video.currentTime - clamped) < 0.03) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeEventListener('seeked', finish);
      resolve();
    };
    const timer = setTimeout(finish, 5000);
    video.addEventListener('seeked', finish, { once: true });
    video.currentTime = clamped;
  });
}

function boxesOverlap(a: BlurBox, b: BlurBox): boolean {
  const xOverlap = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const yOverlap = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = xOverlap * yOverlap;
  const minArea = Math.min(a.w * a.h, b.w * b.h);
  return minArea > 0 && inter / minArea > 0.35;
}

/**
 * 로컬 영상 파일에서 지정 구간(startSec~endSec)의 프레임을 샘플링해
 * 환자 안면 영역을 온디바이스 MediaPipe로 감지합니다.
 */
export async function detectFacesInVideo(
  file: File,
  startSec: number,
  endSec: number,
  sampleCount = 6,
  onProgress?: (pct: number) => void
): Promise<BlurBox[]> {
  onProgress?.(10);
  const detector = await getFaceDetector();
  onProgress?.(25);

  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('영상을 불러올 수 없습니다.'));
      video.src = url;
    });

    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    const scale = Math.min(1, 640 / Math.max(vw, vh));
    const cw = Math.max(64, Math.round(vw * scale));
    const ch = Math.max(64, Math.round(vh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];

    const dur = Math.max(0.5, endSec - startSec);
    const detected: BlurBox[] = [];

    for (let i = 0; i < sampleCount; i++) {
      const t = startSec + (dur * (i + 0.5)) / sampleCount;
      await seekVideo(video, t);
      ctx.drawImage(video, 0, 0, cw, ch);

      const res = detector.detect(canvas);
      const detections = res?.detections ?? [];
      for (const det of detections) {
        const bb = det.boundingBox;
        if (!bb || bb.width <= 0 || bb.height <= 0) continue;

        // 환자 눈·안면이 충분히 가려지도록 18% 패딩 적용
        const padX = bb.width * 0.18;
        const padY = bb.height * 0.22;
        const nx = Math.max(0, (bb.originX - padX) / cw);
        const ny = Math.max(0, (bb.originY - padY) / ch);
        const nw = Math.min(1 - nx, (bb.width + padX * 2) / cw);
        const nh = Math.min(1 - ny, (bb.height + padY * 2) / ch);

        const candidate: BlurBox = {
          id: `ai_face_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          x: Number(nx.toFixed(4)),
          y: Number(ny.toFixed(4)),
          w: Number(nw.toFixed(4)),
          h: Number(nh.toFixed(4)),
          label: `AI 감지 얼굴`,
          source: 'ai',
        };

        // 유사 영역 중복 병합 (합집합 박스로 확장해 움직임 커버)
        const existingIdx = detected.findIndex((b) => boxesOverlap(b, candidate));
        if (existingIdx >= 0) {
          const ex = detected[existingIdx];
          const minX = Math.min(ex.x, candidate.x);
          const minY = Math.min(ex.y, candidate.y);
          const maxX = Math.max(ex.x + ex.w, candidate.x + candidate.w);
          const maxY = Math.max(ex.y + ex.h, candidate.y + candidate.h);
          detected[existingIdx] = {
            ...ex,
            x: Number(minX.toFixed(4)),
            y: Number(minY.toFixed(4)),
            w: Number((maxX - minX).toFixed(4)),
            h: Number((maxY - minY).toFixed(4)),
          };
        } else {
          detected.push(candidate);
        }
      }

      onProgress?.(25 + Math.round(((i + 1) / sampleCount) * 75));
    }

    return detected.map((b, idx) => ({
      ...b,
      label: `AI 감지 얼굴 #${idx + 1}`,
    }));
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
