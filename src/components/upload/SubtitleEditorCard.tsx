'use client';

import React, { useState } from 'react';
import { Subtitles, Sparkles, Upload, Loader2, CheckCircle, AlertCircle } from 'lucide-react';
import { extractLightweightAudioChunks } from '@/lib/audioExtractor';
import { normalizeSubtitleText, parseVtt, serializeVtt, type VttCue } from '@/lib/vttUtils';
import type { VideoSubtitles } from '@/types';

interface Props {
  file: File | null;
  clinicalHint?: string;
  idTokenGetter: () => Promise<string | undefined>;
  subtitles: VideoSubtitles;
  onChange: (next: VideoSubtitles) => void;
  disabled?: boolean;
}

export default function SubtitleEditorCard({
  file,
  clinicalHint,
  idTokenGetter,
  subtitles,
  onChange,
  disabled = false,
}: Props) {
  const [activeLang, setActiveLang] = useState<'ko' | 'en'>('ko');
  const [isGenerating, setIsGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState(0);
  const [genStatus, setGenStatus] = useState('');
  const [notice, setNotice] = useState<{ type: 'info' | 'success' | 'error'; text: string } | null>(
    null
  );
  const [showEditor, setShowEditor] = useState(false);

  const koCueCount = parseVtt(subtitles.ko).length;
  const enCueCount = parseVtt(subtitles.en).length;

  const handleGenerateAiSubtitles = async () => {
    if (!file || isGenerating || disabled) return;
    setIsGenerating(true);
    setGenProgress(5);
    setGenStatus('브라우저에서 초경량 음성(8kHz) 추출 중…');
    setNotice(null);

    try {
      const idToken = await idTokenGetter();
      if (!idToken) {
        throw new Error('로그인 세션이 만료되었습니다. 다시 로그인해 주세요.');
      }

      const chunks = await extractLightweightAudioChunks(file, (pct) => {
        setGenProgress(Math.round(pct * 0.35));
      });

      const allKo: VttCue[] = [];
      const allEn: VttCue[] = [];

      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        setGenStatus(`AI 치과 용어 인식 · 한/영 번역 중 (${i + 1}/${chunks.length})…`);
        const res = await fetch('/api/video/subtitles', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            audioBase64: ch.base64,
            mimeType: ch.mimeType,
            offsetSec: ch.offsetSec,
            durationSec: ch.durationSec,
            clinicalHint,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `자막 생성 오류 (HTTP ${res.status})`);
        }
        if (data.available === false) {
          setNotice({
            type: 'info',
            text:
              data.reason ||
              'AI 자막 API 키가 아직 설정되지 않았습니다. 아래에서 .vtt 파일을 직접 업로드하거나 입력해 주세요.',
          });
          setShowEditor(true);
          return;
        }

        const cues = Array.isArray(data.cues) ? data.cues : [];
        for (const c of cues) {
          if (c.ko) allKo.push({ startSec: c.startSec, endSec: c.endSec, text: c.ko });
          if (c.en) allEn.push({ startSec: c.startSec, endSec: c.endSec, text: c.en });
        }

        setGenProgress(35 + Math.round(((i + 1) / chunks.length) * 65));
      }

      const koVtt = serializeVtt(allKo);
      const enVtt = serializeVtt(allEn);

      if (!koVtt && !enVtt) {
        setNotice({
          type: 'info',
          text: '영상에서 인식된 음성 해설이 없습니다. 편집기에서 음성 해설을 녹음하거나 수동 자막을 입력해 주세요.',
        });
      } else {
        onChange({
          ko: koVtt || subtitles.ko,
          en: enVtt || subtitles.en,
        });
        setShowEditor(true);
        setNotice({
          type: 'success',
          text: `한/영 자동 자막 생성 완료 (한국어 ${allKo.length}구간 · 영문 ${allEn.length}구간). 치과 용어를 가볍게 검수해 주세요.`,
        });
      }
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.message || '자동 자막 생성 중 오류가 발생했습니다.',
      });
    } finally {
      setIsGenerating(false);
      setGenStatus('');
      setGenProgress(0);
    }
  };

  const handleVttFileUpload = async (
    lang: 'ko' | 'en',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const raw = await f.text();
    const normalized = normalizeSubtitleText(raw);
    onChange({
      ...subtitles,
      [lang]: normalized,
    });
    setActiveLang(lang);
    setShowEditor(true);
    setNotice({
      type: 'success',
      text: `${lang === 'ko' ? '한국어' : '영문'} 자막 파일(${f.name})이 적용되었습니다.`,
    });
    e.target.value = '';
  };

  return (
    <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
            <Subtitles size={14} className="text-teal-700" />
            한/영 학습 자막 (WebVTT · 선택)
          </label>
          <p className="text-[11px] text-[#516178] mt-0.5">
            오디오만 경량 추출해 치과 전문용어 보정 + 한/영 동시 자막을 생성합니다.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!file || isGenerating || disabled}
            onClick={handleGenerateAiSubtitles}
            className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {isGenerating ? (
              <>
                <Loader2 size={12} className="animate-spin" />
                생성 중 {genProgress}%
              </>
            ) : (
              <>
                <Sparkles size={12} />
                AI 한/영 자동 자막 생성
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowEditor((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[#334155] text-[11px] font-semibold cursor-pointer"
          >
            {showEditor ? '접기' : '직접 입력·업로드'}
          </button>
        </div>
      </div>

      {isGenerating && (
        <div className="space-y-1">
          <p className="text-[11px] font-semibold text-teal-800">{genStatus}</p>
          <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-600 transition-all duration-200"
              style={{ width: `${genProgress}%` }}
            />
          </div>
        </div>
      )}

      {notice && (
        <div
          className={`rounded-lg px-3 py-2 text-[11px] font-semibold flex items-start gap-1.5 border ${
            notice.type === 'success'
              ? 'bg-teal-50 border-teal-200 text-teal-900'
              : notice.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle size={13} className="shrink-0 mt-0.5 text-teal-700" />
          ) : (
            <AlertCircle size={13} className="shrink-0 mt-0.5" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {(koCueCount > 0 || enCueCount > 0) && !showEditor && (
        <div className="flex items-center gap-2 text-[11px] font-semibold text-teal-800">
          <CheckCircle size={13} />
          <span>
            적용된 자막: 한국어 {koCueCount}구간 · English {enCueCount}구간
          </span>
        </div>
      )}

      {showEditor && (
        <div className="space-y-2.5 pt-2 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setActiveLang('ko')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  activeLang === 'ko'
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                한국어 ({koCueCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveLang('en')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  activeLang === 'en'
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                English ({enCueCount})
              </button>
            </div>

            <label className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-semibold text-[#0B1F3A] inline-flex items-center gap-1 cursor-pointer">
              <Upload size={11} />
              {activeLang === 'ko' ? '한국어 .vtt/.srt 불러오기' : '영문 .vtt/.srt 불러오기'}
              <input
                type="file"
                accept=".vtt,.srt,text/vtt,text/plain"
                onChange={(e) => handleVttFileUpload(activeLang, e)}
                disabled={disabled}
                className="hidden"
              />
            </label>
          </div>

          <textarea
            rows={5}
            disabled={disabled}
            value={activeLang === 'ko' ? subtitles.ko || '' : subtitles.en || ''}
            onChange={(e) =>
              onChange({
                ...subtitles,
                [activeLang]: e.target.value,
              })
            }
            placeholder={
              activeLang === 'ko'
                ? 'WEBVTT\n\n00:00:01.000 --> 00:00:05.000\n#46 부위 절개 후 전층 판막을 거상합니다.'
                : 'WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nElevating a full-thickness mucoperiosteal flap at #46.'
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[11px] font-mono leading-relaxed text-slate-800 focus:outline-none focus:border-[#0B1F3A]"
          />
        </div>
      )}
    </div>
  );
}

