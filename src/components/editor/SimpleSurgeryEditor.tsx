'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Scissors,
  EyeOff,
  ZoomIn,
  Bookmark,
  Play,
  Pause,
  Trash2,
  RotateCcw,
  Sparkles,
  CheckCircle,
  AlertTriangle,
  X,
  Plus,
  Film,
  Loader2,
  ShieldCheck,
  Mic,
  Square,
  Glasses,
} from 'lucide-react';
import {
  AI_GLASSES_PRESETS,
  getAiGlassesPreset,
  type AiGlassesPresetId,
} from '@/lib/aiGlassesPresets';
import {
  DENTAL_CHAPTER_PRESETS,
  VIDEO_LIMIT_POLICY,
  formatBytes,
  formatTimeSec,
  probeVideoFile,
} from '@/lib/videoGate';
import { detectFacesInVideo, type BlurBox } from '@/lib/faceDetector';
import {
  exportEditedVideoClient,
  isWebCodecsSupported,
  renderEditedFrameToCanvas,
  type CropConfig,
  type EditSegment,
  type ExportQuality,
  type SegmentSpeed,
  type VoiceoverClip,
} from '@/lib/clientVideoExporter';
import type { VideoChapter } from '@/types';

export interface SimpleEditorOutput {
  editedFile: File;
  durationSec: number;
  chapters: VideoChapter[];
}

interface Props {
  clips: File[];
  allowExtended30m: boolean;
  initialPreset?: AiGlassesPresetId;
  onCancel: () => void;
  onComplete: (result: SimpleEditorOutput) => void;
}

type EditorTab = 'trim' | 'privacy' | 'chapters' | 'voiceover';

interface ClipMeta {
  file: File;
  url: string;
  durationSec: number;
  width: number;
  height: number;
}

const SPEED_OPTIONS: SegmentSpeed[] = [1, 2, 4, 8];

export default function SimpleSurgeryEditor({
  clips,
  allowExtended30m,
  initialPreset = 'meta_rayban',
  onCancel,
  onComplete,
}: Props) {
  const [activeTab, setActiveTab] = useState<EditorTab>('trim');
  const [selectedPreset, setSelectedPreset] = useState<AiGlassesPresetId>(initialPreset);
  const [clipMetas, setClipMetas] = useState<ClipMeta[]>([]);
  const [loadingClips, setLoadingClips] = useState(true);
  const [activeClipIdx, setActiveClipIdx] = useState(0);

  const [segments, setSegments] = useState<EditSegment[]>([]);
  const [crop, setCrop] = useState<CropConfig>(() => getAiGlassesPreset(initialPreset).recommendedCrop);
  const [blurBoxes, setBlurBoxes] = useState<BlurBox[]>([]);
  const [chapters, setChapters] = useState<VideoChapter[]>([]);
  const [customChapterLabel, setCustomChapterLabel] = useState('');

  // 짧은 음성 해설 녹음 (MediaRecorder, 서버비 $0)
  const [voiceovers, setVoiceovers] = useState<VoiceoverClip[]>([]);
  const [duckOriginalDuringVoiceover, setDuckOriginalDuringVoiceover] = useState(true);
  const [isRecordingVo, setIsRecordingVo] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [voError, setVoError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voChunksRef = useRef<Blob[]>([]);
  const voStartTimeRef = useRef<number>(0);
  const voRecordStartedAtRef = useRef<number>(0);
  const voTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [quality, setQuality] = useState<ExportQuality>('1080p');
  const [muteFastSegments, setMuteFastSegments] = useState(true);

  // Preview video & canvas state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  // Drawing manual blur box on preview canvas
  const [drawBlurMode, setDrawBlurMode] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);

  // MediaPipe AI face detection state
  const [detectingFaces, setDetectingFaces] = useState(false);
  const [faceDetectPct, setFaceDetectPct] = useState(0);
  const [faceNotice, setFaceNotice] = useState<string | null>(null);

  // Export state
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [exportLabel, setExportLabel] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const webCodecsOk = useMemo(() => isWebCodecsSupported(), []);

  // Load clip metadata & create initial segments
  useEffect(() => {
    let cancelled = false;
    setLoadingClips(true);

    (async () => {
      const metas: ClipMeta[] = [];
      for (const f of clips) {
        const info = await probeVideoFile(f);
        metas.push({
          file: f,
          url: URL.createObjectURL(f),
          durationSec: Math.max(0.5, info.durationSec),
          width: info.width || 1920,
          height: info.height || 1080,
        });
      }
      if (cancelled) {
        metas.forEach((m) => URL.revokeObjectURL(m.url));
        return;
      }
      setClipMetas(metas);
      setSegments(
        metas.map((m, idx) => ({
          id: `seg_${idx}_0`,
          clipIndex: idx,
          startSec: 0,
          endSec: m.durationSec,
          speed: 1,
          deleted: false,
        }))
      );
      setActiveClipIdx(0);
      setCurrentTime(0);
      setLoadingClips(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [clips]);

  const clipMetasRef = useRef<ClipMeta[]>([]);
  const voiceoversRef = useRef<typeof voiceovers>([]);

  useEffect(() => {
    clipMetasRef.current = clipMetas;
  }, [clipMetas]);

  useEffect(() => {
    voiceoversRef.current = voiceovers;
  }, [voiceovers]);

  // Revoke URLs only on unmount (avoids revoking active clip URLs when voiceovers change)
  useEffect(() => {
    return () => {
      clipMetasRef.current.forEach((m) => URL.revokeObjectURL(m.url));
      voiceoversRef.current.forEach((v) => URL.revokeObjectURL(v.previewUrl));
      if (voTimerRef.current) clearInterval(voTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const activeClip = clipMetas[activeClipIdx] ?? null;

  // Draw preview frame onto canvas
  const drawPreview = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderEditedFrameToCanvas(ctx, video, canvas.width, canvas.height, crop, blurBoxes);

    // Draw interactive selection rectangle while dragging a new manual blur box
    if (drawBlurMode && dragStart && dragCurrent) {
      const x = Math.min(dragStart.x, dragCurrent.x) * canvas.width;
      const y = Math.min(dragStart.y, dragCurrent.y) * canvas.height;
      const w = Math.abs(dragCurrent.x - dragStart.x) * canvas.width;
      const h = Math.abs(dragCurrent.y - dragStart.y) * canvas.height;
      ctx.save();
      ctx.strokeStyle = '#14B8A6';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = 'rgba(20, 184, 166, 0.2)';
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    }
  }, [crop, blurBoxes, drawBlurMode, dragStart, dragCurrent]);

  // Animation loop while playing
  useEffect(() => {
    let rafId = 0;
    const loop = () => {
      drawPreview();
      if (videoRef.current) {
        setCurrentTime(videoRef.current.currentTime);
      }
      if (isPlaying) {
        rafId = requestAnimationFrame(loop);
      }
    };
    if (isPlaying) {
      rafId = requestAnimationFrame(loop);
    } else {
      drawPreview();
    }
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, drawPreview]);

  // Estimated output duration & size
  const outputSummary = useMemo(() => {
    const active = segments.filter((s) => !s.deleted && s.endSec - s.startSec >= 0.2);
    const totalOutSec = active.reduce((acc, s) => acc + (s.endSec - s.startSec) / s.speed, 0);
    const bitrateMbps = quality === '1080p' ? 3.63 : 2.13; // video + audio
    const estBytes = (bitrateMbps * 1_000_000 * totalOutSec) / 8;

    const maxDurationSec = allowExtended30m
      ? VIDEO_LIMIT_POLICY.EXTENDED_MAX_DURATION_SEC
      : VIDEO_LIMIT_POLICY.STANDARD_MAX_DURATION_SEC;
    const maxSizeBytes = allowExtended30m
      ? VIDEO_LIMIT_POLICY.EXTENDED_MAX_SIZE_BYTES
      : VIDEO_LIMIT_POLICY.STANDARD_MAX_SIZE_BYTES;

    const withinLimit = totalOutSec > 0 && totalOutSec <= maxDurationSec && estBytes <= maxSizeBytes;

    return {
      activeCount: active.length,
      totalOutSec,
      estBytes,
      maxDurationSec,
      maxSizeBytes,
      withinLimit,
    };
  }, [segments, quality, allowExtended30m]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const handleSeekSlider = (val: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = val;
    setCurrentTime(val);
    setTimeout(drawPreview, 40);
  };

  // Split segment at current playback time
  const handleSplitAtPlayhead = () => {
    const t = currentTime;
    setSegments((prev) => {
      const idx = prev.findIndex(
        (s) =>
          s.clipIndex === activeClipIdx &&
          !s.deleted &&
          t > s.startSec + 0.5 &&
          t < s.endSec - 0.5
      );
      if (idx === -1) return prev;
      const target = prev[idx];
      const left: EditSegment = {
        ...target,
        id: `${target.id}_a_${Date.now()}`,
        endSec: Number(t.toFixed(2)),
      };
      const right: EditSegment = {
        ...target,
        id: `${target.id}_b_${Date.now()}`,
        startSec: Number(t.toFixed(2)),
      };
      const next = [...prev];
      next.splice(idx, 1, left, right);
      return next;
    });
  };

  const updateSegment = (id: string, patch: Partial<EditSegment>) => {
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  // Map a point on the cropped preview canvas back to normalized source frame coords (0~1)
  const canvasPointToSourceNormalized = (nx: number, ny: number) => {
    const vw = activeClip?.width || 1920;
    const vh = activeClip?.height || 1080;
    const targetRatio = 16 / 9;
    const srcRatio = vw / vh;
    const baseSrcW = srcRatio > targetRatio ? vh * targetRatio : vw;
    const baseSrcH = srcRatio > targetRatio ? vh : vw / targetRatio;
    const cropW = baseSrcW / crop.zoom;
    const cropH = baseSrcH / crop.zoom;
    const sx = Math.max(0, Math.min(vw - cropW, crop.centerX * vw - cropW / 2));
    const sy = Math.max(0, Math.min(vh - cropH, crop.centerY * vh - cropH / 2));

    const srcX = (sx + nx * cropW) / vw;
    const srcY = (sy + ny * cropH) / vh;
    return {
      x: Math.max(0, Math.min(1, srcX)),
      y: Math.max(0, Math.min(1, srcY)),
    };
  };

  const getRelativeCanvasCoord = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawBlurMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRelativeCanvasCoord(e);
    setDragStart(pt);
    setDragCurrent(pt);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawBlurMode || !dragStart) return;
    setDragCurrent(getRelativeCanvasCoord(e));
  };

  const handleCanvasPointerUp = () => {
    if (!drawBlurMode || !dragStart || !dragCurrent) return;
    const minX = Math.min(dragStart.x, dragCurrent.x);
    const minY = Math.min(dragStart.y, dragCurrent.y);
    const maxX = Math.max(dragStart.x, dragCurrent.x);
    const maxY = Math.max(dragStart.y, dragCurrent.y);

    if (maxX - minX > 0.02 && maxY - minY > 0.02) {
      const topLeft = canvasPointToSourceNormalized(minX, minY);
      const bottomRight = canvasPointToSourceNormalized(maxX, maxY);
      const newBox: BlurBox = {
        id: `manual_${Date.now()}`,
        x: Number(topLeft.x.toFixed(4)),
        y: Number(topLeft.y.toFixed(4)),
        w: Number(Math.max(0.02, bottomRight.x - topLeft.x).toFixed(4)),
        h: Number(Math.max(0.02, bottomRight.y - topLeft.y).toFixed(4)),
        label: `수동 블러 #${blurBoxes.filter((b) => b.source === 'manual').length + 1}`,
        source: 'manual',
      };
      setBlurBoxes((prev) => [...prev, newBox]);
      setDrawBlurMode(false);
    }
    setDragStart(null);
    setDragCurrent(null);
  };

  // Run on-device MediaPipe face detection
  const handleAutoDetectFaces = async () => {
    if (!activeClip || detectingFaces) return;
    setDetectingFaces(true);
    setFaceDetectPct(5);
    setFaceNotice(null);

    try {
      const detected = await detectFacesInVideo(
        activeClip.file,
        0,
        activeClip.durationSec,
        6,
        (pct) => setFaceDetectPct(pct)
      );
      if (detected.length === 0) {
        setFaceNotice('샘플 프레임에서 정면 얼굴이 감지되지 않았습니다. 측면 안면이나 차트 정보는 수동 블러로 가려 주세요.');
      } else {
        setBlurBoxes((prev) => [
          ...prev.filter((b) => b.source === 'manual'),
          ...detected,
        ]);
        setFaceNotice(`온디바이스 AI가 얼굴 영역 ${detected.length}건을 자동 감지해 블러를 적용했습니다.`);
      }
    } catch (err: any) {
      console.error('[MediaPipe FaceDetect]', err);
      setFaceNotice(
        'AI 얼굴 감지 모델을 불러오지 못했습니다(네트워크/브라우저 제한). 아래 수동 블러 박스로 즉시 가릴 수 있습니다.'
      );
    } finally {
      setDetectingFaces(false);
      setFaceDetectPct(0);
    }
  };

  // Map current source time on active clip to final output timeline timestamp
  const computeOutputTimeForCurrentPlayhead = (): number => {
    let outCursor = 0;
    for (const seg of segments) {
      if (seg.deleted) continue;
      if (seg.clipIndex === activeClipIdx && currentTime >= seg.startSec && currentTime <= seg.endSec) {
        return Math.round(outCursor + (currentTime - seg.startSec) / seg.speed);
      }
      outCursor += (seg.endSec - seg.startSec) / seg.speed;
    }
    return Math.round(outCursor);
  };

  const addChapter = (label: string) => {
    const clean = label.trim();
    if (!clean) return;
    const timeSec = computeOutputTimeForCurrentPlayhead();
    setChapters((prev) =>
      [...prev, { timeSec, label: clean }].sort((a, b) => a.timeSec - b.timeSec)
    );
    setCustomChapterLabel('');
  };

  const handleStartVoiceover = async () => {
    setVoError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setVoError('현재 브라우저에서 마이크 녹음을 지원하지 않습니다.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      voChunksRef.current = [];
      voStartTimeRef.current = computeOutputTimeForCurrentPlayhead();
      voRecordStartedAtRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) voChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (voTimerRef.current) {
          clearInterval(voTimerRef.current);
          voTimerRef.current = null;
        }
        const blob = new Blob(voChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const elapsedSec = Math.max(
          0.5,
          Math.round(((Date.now() - voRecordStartedAtRef.current) / 1000) * 10) / 10
        );
        const previewUrl = URL.createObjectURL(blob);
        setVoiceovers((prev) => [
          ...prev,
          {
            id: `vo_${Date.now()}`,
            startSec: voStartTimeRef.current,
            durationSec: elapsedSec,
            label: `음성 해설 #${prev.length + 1}`,
            blob,
            previewUrl,
          },
        ]);
        setIsRecordingVo(false);
        setRecordingSec(0);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVo(true);
      setRecordingSec(0);
      voTimerRef.current = setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch {
      setVoError('마이크 권한을 허용해 주세요.');
    }
  };

  const handleStopVoiceover = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleDeleteVoiceover = (id: string) => {
    setVoiceovers((prev) => {
      const target = prev.find((v) => v.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((v) => v.id !== id);
    });
  };

  const handleExport = async () => {
    if (exporting) return;
    if (!outputSummary.withinLimit) {
      setExportError(
        `최종 예상 길이(${formatTimeSec(outputSummary.totalOutSec)}) 또는 용량(${formatBytes(
          outputSummary.estBytes
        )})이 제한 기준을 초과합니다. 대기 구간을 삭제하거나 4x·8x 배속을 적용해 주세요.`
      );
      return;
    }

    setExporting(true);
    setExportPct(1);
    setExportLabel('로컬 인코딩 준비 중…');
    setExportError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const baseName = clips[0]?.name.replace(/\.[^/.]+$/, '') || 'rabtube_surgery';
      const res = await exportEditedVideoClient({
        clips,
        segments,
        crop,
        blurBoxes,
        voiceovers,
        duckOriginalDuringVoiceover,
        quality,
        fps: outputSummary.totalOutSec > 300 ? 24 : 30,
        muteFastSegments,
        outputFileName: baseName,
        signal: controller.signal,
        onProgress: (pct, lbl) => {
          setExportPct(pct);
          setExportLabel(lbl);
        },
      });
      onComplete({
        editedFile: res.file,
        durationSec: res.durationSec,
        chapters,
      });
    } catch (err: any) {
      setExportError(err?.message || '영상 내보내기 중 오류가 발생했습니다.');
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  if (loadingClips) {
    return (
      <div className="p-10 text-center space-y-3">
        <Loader2 size={28} className="animate-spin text-teal-600 mx-auto" />
        <p className="text-sm font-bold text-[#0B1F3A]">AI 안경 촬영 영상 분석 중…</p>
        <p className="text-xs text-[#516178]">클립 길이와 해상도를 브라우저에서 확인하고 있습니다.</p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h2 className="text-base font-extrabold text-[#0B1F3A] flex items-center gap-2">
            <Sparkles size={17} className="text-teal-600" />
            초간단 AI 수술 영상 편집기
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
              온디바이스 처리 · 서버비 0원
            </span>
          </h2>
          <p className="text-xs text-[#516178] mt-0.5">
            구간 컷·배속, 환자 얼굴 블러, 구강 확대, 챕터 마킹을 적용해 1080p 학습본으로 변환합니다.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={exporting}
          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
        >
          <X size={14} /> 편집기 닫기
        </button>
      </div>

      {!webCodecsOk && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-600" />
          <span>
            현재 브라우저가 고속 WebCodecs 인코딩을 지원하지 않습니다. 최신 Chrome 또는 Edge를 이용하시면 로컬 편집·압축이 가능합니다.
          </span>
        </div>
      )}

      {/* AI 안경 기종별 원클릭 구강 크롭 프리셋 바 */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
        <span className="text-[11px] font-extrabold text-[#0B1F3A] inline-flex items-center gap-1 mr-1">
          <Glasses size={13} className="text-teal-700" />
          촬영 기기 프리셋:
        </span>
        {AI_GLASSES_PRESETS.map((p) => {
          const active = selectedPreset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSelectedPreset(p.id);
                setCrop(p.recommendedCrop);
              }}
              title={p.description}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                active
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-[#334155] border-slate-200 hover:border-teal-400'
              }`}
            >
              {p.shortName} ({p.recommendedCrop.zoom}x)
            </button>
          );
        })}
      </div>

      {/* Multi-clip switcher (AI glasses split recordings) */}
      {clipMetas.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-[11px] font-bold text-[#516178] shrink-0 flex items-center gap-1">
            <Film size={13} /> 분할 클립 자동 병합 ({clipMetas.length}개):
          </span>
          {clipMetas.map((m, idx) => (
            <button
              key={m.url}
              type="button"
              onClick={() => {
                setActiveClipIdx(idx);
                setIsPlaying(false);
                setCurrentTime(0);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border whitespace-nowrap cursor-pointer ${
                activeClipIdx === idx
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-[#334155] border-slate-200 hover:bg-slate-50'
              }`}
            >
              클립 #{idx + 1} ({formatTimeSec(m.durationSec)})
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Live Canvas Preview & Playback Controls */}
        <div className="lg:col-span-7 space-y-3">
          <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-300 aspect-video shadow-sm">
            {/* Hidden source video element */}
            {activeClip && (
              <video
                ref={videoRef}
                src={activeClip.url}
                playsInline
                muted
                onLoadedData={drawPreview}
                onSeeked={drawPreview}
                onEnded={() => setIsPlaying(false)}
                className="hidden"
              />
            )}

            <canvas
              ref={canvasRef}
              width={960}
              height={540}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              className={`w-full h-full object-contain ${
                drawBlurMode ? 'cursor-crosshair' : 'cursor-default'
              }`}
            />

            {drawBlurMode && (
              <div className="absolute top-3 left-3 px-3 py-1.5 rounded-lg bg-teal-600/95 text-white text-[11px] font-bold shadow">
                환자 얼굴·차트 영역 위를 드래그해 블러 박스를 그리세요
              </div>
            )}

            <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-md bg-black/65 text-white text-[11px] font-mono tabular-nums">
              {formatTimeSec(currentTime)} / {formatTimeSec(activeClip?.durationSec ?? 0)}
            </div>
          </div>

          {/* Scrubber & Play/Split Bar */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
            <input
              type="range"
              min={0}
              max={activeClip?.durationSec || 1}
              step={0.1}
              value={Math.min(currentTime, activeClip?.durationSec || 1)}
              onChange={(e) => handleSeekSlider(Number(e.target.value))}
              className="w-full accent-teal-600 cursor-pointer"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                  {isPlaying ? '일시정지' : '미리보기'}
                </button>
                <button
                  type="button"
                  onClick={handleSplitAtPlayhead}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[#0B1F3A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Scissors size={13} className="text-teal-700" />
                  현재 시점 분할
                </button>
              </div>

              {/* Output limit live indicator */}
              <div
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold tabular-nums border ${
                  outputSummary.withinLimit
                    ? 'bg-teal-50 text-teal-800 border-teal-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                출력 예상: {formatTimeSec(outputSummary.totalOutSec)} /{' '}
                {formatTimeSec(outputSummary.maxDurationSec)} · 약{' '}
                {formatBytes(outputSummary.estBytes)}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: 3 Clinical Editing Tool Tabs */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
          {/* Tabs */}
          <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50 text-[11px] font-bold">
            {[
              { id: 'trim' as EditorTab, label: '컷·배속', icon: Scissors },
              { id: 'privacy' as EditorTab, label: '블러·확대', icon: EyeOff },
              { id: 'chapters' as EditorTab, label: '챕터', icon: Bookmark },
              { id: 'voiceover' as EditorTab, label: '음성해설', icon: Mic },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-2.5 px-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-teal-600 text-[#0B1F3A] bg-white'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon size={13} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-4 space-y-4 max-h-[380px] overflow-y-auto">
            {/* TAB 1: TRIM & SPEED */}
            {activeTab === 'trim' && (
              <div className="space-y-3">
                <p className="text-[11px] text-[#516178] leading-relaxed">
                  왼쪽 슬라이더를 옮겨 <strong>현재 시점 분할</strong>을 누른 뒤, 대기·기구 교체 구간은 <strong>삭제</strong>하거나 <strong>4x·8x 배속</strong>으로 압축하세요.
                </p>

                <label className="flex items-center gap-2 text-xs font-semibold text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={muteFastSegments}
                    onChange={(e) => setMuteFastSegments(e.target.checked)}
                    className="rounded accent-teal-600"
                  />
                  4x 이상 고속 구간 음소거 (핸드피스·석션 소음 제거)
                </label>

                <div className="space-y-2">
                  {segments.map((seg, i) => {
                    const outLen = (seg.endSec - seg.startSec) / seg.speed;
                    return (
                      <div
                        key={seg.id}
                        className={`rounded-xl border p-3 space-y-2 ${
                          seg.deleted
                            ? 'bg-slate-50 border-slate-200 opacity-60'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-[#0B1F3A] tabular-nums">
                            구간 #{i + 1}
                            {clipMetas.length > 1 ? ` (클립${seg.clipIndex + 1})` : ''} ·{' '}
                            {formatTimeSec(seg.startSec)}~{formatTimeSec(seg.endSec)}
                          </span>
                          <span className="text-[11px] text-teal-700 font-semibold tabular-nums">
                            {seg.deleted ? '제외됨' : `출력 ${formatTimeSec(outLen)}`}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex gap-1">
                            {SPEED_OPTIONS.map((sp) => (
                              <button
                                key={sp}
                                type="button"
                                disabled={seg.deleted}
                                onClick={() => updateSegment(seg.id, { speed: sp })}
                                className={`px-2 py-1 rounded-md text-[11px] font-bold border cursor-pointer disabled:opacity-40 ${
                                  seg.speed === sp
                                    ? 'bg-teal-600 text-white border-teal-600'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                {sp}x
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => updateSegment(seg.id, { deleted: !seg.deleted })}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                              seg.deleted
                                ? 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                                : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                            }`}
                          >
                            {seg.deleted ? <RotateCcw size={11} /> : <Trash2 size={11} />}
                            {seg.deleted ? '복구' : '삭제'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 2: PRIVACY BLUR & ORAL CROP */}
            {activeTab === 'privacy' && (
              <div className="space-y-4">
                {/* MediaPipe AI Auto Face Blur */}
                <div className="rounded-xl bg-teal-50/70 border border-teal-200 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-teal-900 flex items-center gap-1.5">
                      <ShieldCheck size={14} className="text-teal-700" />
                      환자 얼굴 AI 자동 감지 (MediaPipe)
                    </span>
                  </div>
                  <p className="text-[11px] text-teal-800 leading-relaxed">
                    브라우저 내 온디바이스 AI가 영상 프레임을 검사해 환자 안면을 자동 블러 처리합니다.
                  </p>
                  <button
                    type="button"
                    onClick={handleAutoDetectFaces}
                    disabled={detectingFaces}
                    className="w-full py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {detectingFaces ? (
                      <>
                        <Loader2 size={13} className="animate-spin" />
                        얼굴 스캔 중… {faceDetectPct}%
                      </>
                    ) : (
                      <>
                        <Sparkles size={13} />
                        AI 얼굴 자동 감지 실행
                      </>
                    )}
                  </button>
                  {faceNotice && (
                    <p className="text-[11px] text-teal-900 bg-white/80 rounded-lg p-2 border border-teal-200">
                      {faceNotice}
                    </p>
                  )}
                </div>

                {/* Manual Blur Box */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0B1F3A]">
                      비식별화 블러 영역 ({blurBoxes.length}개)
                    </span>
                    <button
                      type="button"
                      onClick={() => setDrawBlurMode((v) => !v)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer ${
                        drawBlurMode
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-white text-[#0B1F3A] border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <Plus size={12} />
                      {drawBlurMode ? '드래그 대기 중…' : '수동 블러 추가'}
                    </button>
                  </div>

                  {blurBoxes.length > 0 && (
                    <div className="space-y-1.5">
                      {blurBoxes.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px]"
                        >
                          <span className="font-semibold text-[#334155]">
                            {b.label} ({Math.round(b.w * 100)}% × {Math.round(b.h * 100)}%)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setBlurBoxes((prev) => prev.filter((item) => item.id !== b.id))
                            }
                            className="text-rose-600 hover:text-rose-800 p-0.5 cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Oral Area Zoom Crop */}
                <div className="pt-3 border-t border-slate-200 space-y-2.5">
                  <span className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
                    <ZoomIn size={14} className="text-teal-700" />
                    구강 영역 확대 크롭 (광각 보정 → 1080p)
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([1, 1.5, 2] as const).map((z) => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => setCrop((prev) => ({ ...prev, zoom: z }))}
                        className={`py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                          crop.zoom === z
                            ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {z === 1 ? '원본 1.0x' : `${z}x 확대`}
                      </button>
                    ))}
                  </div>
                  {crop.zoom > 1 && (
                    <div className="grid grid-cols-2 gap-3 text-[11px] text-[#516178]">
                      <label className="space-y-1">
                        <span>좌우 초점 ({Math.round(crop.centerX * 100)}%)</span>
                        <input
                          type="range"
                          min={0.15}
                          max={0.85}
                          step={0.01}
                          value={crop.centerX}
                          onChange={(e) =>
                            setCrop((prev) => ({ ...prev, centerX: Number(e.target.value) }))
                          }
                          className="w-full accent-teal-600"
                        />
                      </label>
                      <label className="space-y-1">
                        <span>상하 초점 ({Math.round(crop.centerY * 100)}%)</span>
                        <input
                          type="range"
                          min={0.15}
                          max={0.85}
                          step={0.01}
                          value={crop.centerY}
                          onChange={(e) =>
                            setCrop((prev) => ({ ...prev, centerY: Number(e.target.value) }))
                          }
                          className="w-full accent-teal-600"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: SURGERY CHAPTER MARKING */}
            {activeTab === 'chapters' && (
              <div className="space-y-3">
                <p className="text-[11px] text-[#516178] leading-relaxed">
                  현재 재생 시점(<strong>{formatTimeSec(currentTime)}</strong>)에 치과 술식 챕터를 추가하면 학습 플레이어에서 클릭 한 번으로 해당 단계로 이동합니다.
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {DENTAL_CHAPTER_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => addChapter(preset)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 hover:text-teal-800 border border-slate-200 text-[11px] font-semibold text-[#334155] cursor-pointer transition-colors"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={customChapterLabel}
                    onChange={(e) => setCustomChapterLabel(e.target.value)}
                    placeholder="직접 입력 (예: 멤브레인 고정)"
                    className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                  />
                  <button
                    type="button"
                    onClick={() => addChapter(customChapterLabel)}
                    className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold cursor-pointer"
                  >
                    추가
                  </button>
                </div>

                {chapters.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200">
                    {chapters.map((ch, idx) => (
                      <div
                        key={`${ch.timeSec}_${idx}`}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                      >
                        <span className="font-semibold text-[#0B1F3A] tabular-nums">
                          <span className="text-teal-700 font-mono mr-2">
                            {formatTimeSec(ch.timeSec)}
                          </span>
                          {ch.label}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setChapters((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-rose-600 hover:text-rose-800 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: VOICEOVER RECORDING */}
            {activeTab === 'voiceover' && (
              <div className="space-y-3">
                <p className="text-[11px] text-[#516178] leading-relaxed">
                  현재 시점(<strong>{formatTimeSec(currentTime)}</strong>)에 짧은 임상 음성 해설을 녹음하면 최종 영상에 자동 합성됩니다. (서버비 0원 · 이후 자동 자막 연동 가능)
                </p>

                <label className="flex items-center gap-2 text-xs font-semibold text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={duckOriginalDuringVoiceover}
                    onChange={(e) => setDuckOriginalDuringVoiceover(e.target.checked)}
                    className="rounded accent-teal-600"
                  />
                  해설 구간 원음(핸드피스·석션 소음) 85% 자동 낮춤
                </label>

                {isRecordingVo ? (
                  <button
                    type="button"
                    onClick={handleStopVoiceover}
                    className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                  >
                    <Square size={13} fill="currentColor" />
                    녹음 중지 ({formatTimeSec(recordingSec)})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartVoiceover}
                    className="w-full py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                  >
                    <Mic size={14} className="text-teal-300" />
                    현재 시점부터 음성 해설 녹음 시작
                  </button>
                )}

                {voError && (
                  <p className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                    {voError}
                  </p>
                )}

                {voiceovers.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    {voiceovers.map((vo) => (
                      <div
                        key={vo.id}
                        className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[#0B1F3A] tabular-nums">
                            <span className="text-teal-700 font-mono mr-1.5">
                              {formatTimeSec(vo.startSec)}
                            </span>
                            {vo.label} ({vo.durationSec}초)
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteVoiceover(vo.id)}
                            className="text-rose-600 hover:text-rose-800 cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                        <audio src={vo.previewUrl} controls className="w-full h-8" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Export Footer */}
          <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#334155]">출력 화질</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setQuality('1080p')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${
                    quality === '1080p'
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  1080p (3.5Mbps 권장)
                </button>
                <button
                  type="button"
                  onClick={() => setQuality('720p')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${
                    quality === '720p'
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  720p (초경량)
                </button>
              </div>
            </div>

            {exportError && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-[11px] font-semibold text-rose-700">
                {exportError}
              </div>
            )}

            {exporting ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-teal-800">
                  <span className="truncate">{exportLabel}</span>
                  <span className="tabular-nums">{exportPct}%</span>
                </div>
                <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-600 transition-all duration-200"
                    style={{ width: `${exportPct}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="w-full py-1.5 rounded-lg border border-rose-300 text-rose-700 text-xs font-bold hover:bg-rose-50 cursor-pointer"
                >
                  변환 취소
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleExport}
                disabled={!webCodecsOk || !outputSummary.withinLimit}
                className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer transition-colors"
              >
                <CheckCircle size={15} />
                편집 완료 · 학습본 MP4 생성하기
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

