'use client';

import React, { useState, useRef } from 'react';
import Link from 'next/link';
import {
  Glasses,
  Upload,
  CheckCircle,
  Clock,
  FileVideo,
  ArrowRight,
  ChevronLeft,
  Sparkles,
  Smartphone,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import {
  AI_GLASSES_PRESETS,
  type AiGlassesPresetId,
} from '@/lib/aiGlassesPresets';
import {
  VIDEO_LIMIT_POLICY,
  formatBytes,
  formatTimeSec,
  probeVideoFile,
} from '@/lib/videoGate';
import { createQuickVideoDraft, DRAFT_TTL_HOURS } from '@/lib/draftService';
import type { CaseCategory } from '@/types';

const CATEGORIES: CaseCategory[] = ['임플란트', '보철', '치주', '교정', '보존', '소아', '구강외과'];

export default function QuickGlassesUploadPage() {
  const { user, loading: authLoading } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [preset, setPreset] = useState<AiGlassesPresetId>('meta_rayban');
  const [file, setFile] = useState<File | null>(null);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CaseCategory | ''>('');
  const [toothNumber, setToothNumber] = useState('');
  const [memo, setMemo] = useState('');

  const [uploading, setUploading] = useState(false);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [createdDraftId, setCreatedDraftId] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setError(null);

    if (picked.size > VIDEO_LIMIT_POLICY.EXTENDED_MAX_SIZE_BYTES) {
      setError(
        `모바일 빠른 전송 최대 용량(900MB)을 초과했습니다 (${formatBytes(
          picked.size
        )}). 대용량 원본은 PC 업로드 화면에서 로컬 압축 후 올려 주세요.`
      );
      return;
    }

    setFile(picked);
    if (!title.trim()) {
      setTitle(picked.name.replace(/\.[^/.]+$/, '').slice(0, 60));
    }
    const meta = await probeVideoFile(picked);
    setDurationSec(meta.durationSec);
  };

  const handleSubmitDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !file || uploading) return;

    setUploading(true);
    setPercent(0);
    setError(null);

    try {
      const draftId = await createQuickVideoDraft({
        file,
        userId: user.uid,
        title,
        category,
        toothNumber,
        memo,
        glassesPreset: preset,
        durationSec,
        allowExtended30m: true,
        onPercent: setPercent,
      });
      setCreatedDraftId(draftId);
    } catch (err: any) {
      setError(err?.message || '초안 전송 중 오류가 발생했습니다.');
    } finally {
      setUploading(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setDurationSec(0);
    setTitle('');
    setToothNumber('');
    setMemo('');
    setPercent(0);
    setError(null);
    setCreatedDraftId(null);
  };

  if (!authLoading && !user) {
    return (
      <div className="min-h-[calc(100vh-56px)] bg-[#EDF2F7] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border-2 border-[#94A3B8] shadow-xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#EEF3F8] text-[#0B1F3A] flex items-center justify-center mx-auto">
            <Glasses size={24} />
          </div>
          <h1 className="text-lg font-extrabold text-[#0B1F3A]">
            AI 안경 빠른 전송을 위해 로그인하세요
          </h1>
          <p className="text-xs text-[#516178] leading-relaxed">
            진료 직후 스마트폰에서 촬영본을 초안함에 올리고, PC 편집기에서 3분 만에 편집·게시할 수 있습니다.
          </p>
          <button
            type="button"
            onClick={() => {
              window.location.href = '/api/auth/kakao/login';
            }}
            className="w-full py-3 rounded-xl font-bold text-sm cursor-pointer"
            style={{ backgroundColor: '#FEE500', color: '#000000' }}
          >
            카카오로 3초 만에 로그인
          </button>
          <Link href="/" className="block text-xs font-semibold text-[#516178] hover:text-[#0B1F3A]">
            피드로 돌아가기
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#EDF2F7] py-6 px-4">
      <div className="max-w-xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <Link
            href="/upload"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#516178] hover:text-[#0B1F3A]"
          >
            <ChevronLeft size={14} /> PC 전체 업로드로 전환
          </Link>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-bold">
            <Smartphone size={12} /> 모바일 · AI 안경 빠른 전송
          </span>
        </div>

        <div className="bg-white rounded-2xl border-2 border-[#94A3B8] shadow-md overflow-hidden">
          <div className="px-5 py-4 bg-[#0B1F3A] text-white flex items-center justify-between gap-3">
            <div>
              <h1 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
                <Glasses size={19} className="text-teal-300" />
                AI 안경 수술 촬영본 빠른 전송
              </h1>
              <p className="text-xs text-slate-300 mt-0.5">
                {DRAFT_TTL_HOURS}시간 임시 초안함에 올린 뒤 PC 편집기에서 블러·배속·자막을 마무리하세요.
              </p>
            </div>
          </div>

          {createdDraftId ? (
            <div className="p-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-teal-50 border-2 border-teal-200 text-teal-700 flex items-center justify-center mx-auto">
                <CheckCircle size={30} />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-extrabold text-[#0B1F3A]">
                  초안함에 안전하게 전송되었습니다
                </h2>
                <p className="text-xs text-[#516178] leading-relaxed">
                  임시 초안은 운영비 절감을 위해 <strong>{DRAFT_TTL_HOURS}시간 후 자동 만료</strong>됩니다.
                  <br />
                  PC의 <strong>크리에이터 스튜디오 → AI 자동 편집함</strong>에서 바로 이어서 편집하세요.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <Link
                  href={`/upload?draftId=${createdDraftId}`}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  <Sparkles size={14} /> 지금 바로 편집기에서 열기
                </Link>
                <Link
                  href="/my?tab=editor"
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
                >
                  초안함 보기 <ArrowRight size={14} />
                </Link>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="text-xs font-semibold text-[#516178] hover:text-[#0B1F3A] underline cursor-pointer"
              >
                촬영본 하나 더 전송하기
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitDraft} className="p-5 space-y-5">
              {/* 1. AI 안경 기종 선택 */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-[#0B1F3A] block">
                  1. 촬영 기기 프리셋 선택
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {AI_GLASSES_PRESETS.map((p) => {
                    const active = preset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPreset(p.id)}
                        className={`text-left p-3 rounded-xl border-2 transition-colors cursor-pointer ${
                          active
                            ? 'border-teal-600 bg-teal-50/70'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-extrabold text-[#0B1F3A]">
                            {p.shortName}
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                            {p.badge}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-[#516178] mt-1 leading-snug">
                          {p.typicalClipMinutes} · 구강 {p.recommendedCrop.zoom}x
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. 영상 선택 */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-[#0B1F3A] block">
                  2. 촬영 영상 선택 (최대 900MB)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,video/x-msvideo,.mp4,.mov,.webm"
                  onChange={handleFileChange}
                  disabled={uploading}
                  className="hidden"
                />
                {file ? (
                  <div className="rounded-xl bg-teal-50/60 border border-teal-200 p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0B1F3A] truncate flex items-center gap-1.5">
                        <FileVideo size={14} className="text-teal-700 shrink-0" />
                        <span className="truncate">{file.name}</span>
                      </p>
                      <p className="text-[11px] text-[#516178] mt-1 tabular-nums flex items-center gap-2">
                        <span>{formatBytes(file.size)}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock size={11} /> {formatTimeSec(durationSec)}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-[#0B1F3A] shrink-0 cursor-pointer"
                    >
                      변경
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-7 px-4 rounded-xl border-2 border-dashed border-[#94A3B8] hover:border-teal-600 bg-[#F8FAFC] flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Upload size={26} className="text-teal-700" />
                    <span className="text-xs sm:text-sm font-bold text-[#0B1F3A]">
                      앨범 / AI 안경 앱에서 수술 영상 선택
                    </span>
                    <span className="text-[11px] text-[#516178]">
                      MP4 · MOV · WEBM 지원 · 전송 후 PC에서 정밀 편집
                    </span>
                  </button>
                )}
              </div>

              {/* 3. 진료실 10초 메모 */}
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <p className="text-xs font-extrabold text-[#0B1F3A]">
                  3. 진료실 간단 메모 (선택 · PC 편집 시 자동 입력)
                </p>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={uploading}
                  placeholder="예: #46 발치 후 즉시식립 + GBR"
                  className="input-field text-xs"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CaseCategory | '')}
                    disabled={uploading}
                    className="select-field text-xs"
                  >
                    <option value="">진료 과목 선택</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={toothNumber}
                    onChange={(e) => setToothNumber(e.target.value)}
                    disabled={uploading}
                    placeholder="치아번호 (예: #16, #46)"
                    className="input-field text-xs"
                  />
                </div>
                <textarea
                  rows={2}
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  disabled={uploading}
                  placeholder="특이사항이나 나중에 넣을 해설 키워드 (예: Bio-Oss 0.5g, 35Ncm 토크)"
                  className="input-field text-xs resize-none"
                />
              </div>

              {error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-700 flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {uploading && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold text-teal-800 tabular-nums">
                    <span>초안함으로 전송 중…</span>
                    <span>{percent}%</span>
                  </div>
                  <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-600 transition-all duration-200"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={!file || uploading}
                className="w-full py-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors"
              >
                <Upload size={16} />
                {uploading ? `전송 중 ${percent}%…` : '48시간 초안함으로 빠른 전송'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

