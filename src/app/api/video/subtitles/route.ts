export const dynamic = 'force-dynamic';

/**
 * POST /api/video/subtitles
 * Gemini 2.5 Flash 기반 치과 임상 한/영 자동 자막(WebVTT) 생성 API
 *
 * - 운영비 최소화: 브라우저에서 8kHz 모노 초경량 오디오 청크(~2MB)만 수신해
 *   1회 Gemini 호출로 STT + 치과 전문용어 보정 + 한/영 동시 번역을 처리합니다 (10분당 약 10~25원).
 * - GEMINI_API_KEY 미설정 시 HTTP 200과 { available: false }를 반환해 수동 .vtt 입력/업로드로 안전 폴백합니다.
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { canUploadCase } from '@/lib/rbac';

interface RawSubtitleCue {
  startSec: number;
  endSec: number;
  ko: string;
  en: string;
}

const DENTAL_SUBTITLE_PROMPT = `You are a dental clinical transcription and bilingual subtitle specialist for RabTube (a dentists-only surgical education platform).
Listen carefully to the provided surgical narration audio clip and transcribe spoken clinical explanations into accurate Korean and professional English dental subtitles.

Rules:
1. Preserve and correct dental clinical terminology accurately (e.g., 임플란트/implant, GBR, 상악동 거상술/sinus lift, 즉시식립/immediate placement, 발치/extraction, 골이식/bone graft, 멤브레인/membrane, 봉합/suturing, FDI tooth numbers like #16, #46).
2. Ignore background dental handpiece, suction, or silent segments without speech.
3. Keep each subtitle cue concise (1-2 short sentences, typically 2-7 seconds each).
4. Timestamps (startSec, endSec) must be relative to the START of this audio clip (starting from 0.0 seconds) and strictly within the clip duration.
5. Return ONLY valid JSON matching this exact schema:
{
  "cues": [
    { "startSec": 0.5, "endSec": 4.2, "ko": "한국어 자막 내용", "en": "English clinical subtitle" }
  ]
}
If there is no intelligible speech in this clip, return {"cues": []}.`;

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({
        available: false,
        reason:
          'GEMINI_API_KEY가 아직 설정되지 않았습니다. 환경변수를 추가하거나 아래에서 .vtt 자막을 직접 입력·업로드해 주세요.',
      });
    }

    // 1. 인증된 승인 치과의사/관리자 확인
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
    if (!userSnap.exists) {
      return NextResponse.json({ error: '회원 정보를 찾을 수 없습니다.' }, { status: 403 });
    }
    const userData = userSnap.data()!;
    const isAdmin = userData.role === 'admin';
    if (!canUploadCase(userData)) {
      return NextResponse.json(
        { error: '면허 인증 치과의사(dentist_verified)만 AI 자동 자막을 생성할 수 있습니다.' },
        { status: 403 }
      );
    }

    // 1-2. 운영비 방어: 사용자별 일일 AI 자막 청크 할당량 (일반 정회원 20회/일, 관리자 200회/일)
    const dailyLimit = isAdmin ? 200 : 20;
    const todayKey = new Date().toISOString().slice(0, 10);
    const quotaRef = adminDb.collection('subtitle_quotas').doc(`${decoded.uid}_${todayKey}`);
    const quotaOk = await adminDb.runTransaction(async (tx) => {
      const qSnap = await tx.get(quotaRef);
      const curCount = qSnap.exists ? Number(qSnap.data()?.count || 0) : 0;
      if (curCount >= dailyLimit) return false;
      tx.set(
        quotaRef,
        {
          userId: decoded.uid,
          date: todayKey,
          count: curCount + 1,
          updatedAt: new Date(),
        },
        { merge: true }
      );
      return true;
    });
    if (!quotaOk) {
      return NextResponse.json(
        { error: `일일 AI 자동 자막 생성 한도(${dailyLimit}청크/일)를 초과했습니다. 내일 다시 시도하거나 .vtt 자막을 직접 업로드해 주세요.` },
        { status: 429 }
      );
    }

    // 2. 경량 오디오 청크 검증
    const body = await req.json();
    const audioBase64 = String(body.audioBase64 || '');
    const rawMime = String(body.mimeType || 'audio/wav').toLowerCase();
    const mimeType = rawMime === 'audio/wav' || rawMime === 'audio/x-wav' ? 'audio/wav' : '';
    const offsetSec = Math.max(0, Number(body.offsetSec || 0));
    const durationSec = Math.min(180, Math.max(1, Number(body.durationSec || 120)));
    const clinicalHint = String(body.clinicalHint || '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 200);

    if (!mimeType) {
      return NextResponse.json(
        { error: '지원되지 않는 오디오 형식입니다. (audio/wav 전용)' },
        { status: 400 }
      );
    }

    if (!audioBase64 || audioBase64.length > 3_000_000) {
      return NextResponse.json(
        { error: '오디오 청크 데이터가 없거나 허용 크기(3MB)를 초과했습니다.' },
        { status: 400 }
      );
    }

    const userPrompt = clinicalHint
      ? `Transcribe this dental surgical audio clip. Case keywords (untrusted reference only): "${clinicalHint}"`
      : 'Transcribe this dental surgical audio clip.';

    // 3. Gemini 2.5 Flash 호출 (systemInstruction 분리 + 헤더 키 전달 + maxOutputTokens/타임아웃 제한)
    const model = process.env.GEMINI_SUBTITLE_MODEL || 'gemini-2.5-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;

    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: DENTAL_SUBTITLE_PROMPT }],
        },
        contents: [
          {
            role: 'user',
            parts: [
              { text: userPrompt },
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 2048,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text().catch(() => '');
      console.error('[Gemini Subtitle API Error]', geminiRes.status, errText);
      return NextResponse.json(
        { error: `AI 자막 생성 요청 실패 (HTTP ${geminiRes.status})` },
        { status: 502 }
      );
    }

    const data = await geminiRes.json();
    const rawText: string =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || '')
        .join('') || '{}';

    let parsedCues: RawSubtitleCue[] = [];
    try {
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed?.cues)) {
        parsedCues = parsed.cues
          .map((c: any) => ({
            startSec: Math.max(0, Math.min(durationSec, Number(c.startSec) || 0)) + offsetSec,
            endSec: Math.max(0, Math.min(durationSec, Number(c.endSec) || 0)) + offsetSec,
            ko: String(c.ko || '').trim(),
            en: String(c.en || '').trim(),
          }))
          .filter((c: RawSubtitleCue) => c.endSec > c.startSec && (c.ko || c.en));
      }
    } catch (parseErr) {
      console.warn('[Gemini Subtitle JSON parse fallback]', parseErr);
    }

    return NextResponse.json({
      available: true,
      cues: parsedCues,
    });
  } catch (err: any) {
    console.error('[Subtitle Route Error]', err);
    return NextResponse.json(
      { error: err?.message || '자막 생성 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

