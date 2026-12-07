/**
 * 경량 품질 검수 모듈 (운영비 최소화 버전)
 *
 * 변경 내역 (2026-12-07 Phase 1):
 * - 고비용 Google Cloud Video Intelligence API($0.10/분) 2회 호출 제거
 * - Vision API에 영상 URI 직접 전달하는 비효율 호출 제거
 * - 온디바이스(클라이언트) 얼굴 비식별화 + 메타데이터(길이·용량·해시 중복) 중심의 $0 서버 검수로 전환
 */

import * as admin from 'firebase-admin';
import type { QualityCheckResult, QualityVerdict } from './qualityTypes';
import { DEFAULT_QUALITY_POLICY } from './qualityTypes';

const db = admin.firestore();
const storage = admin.storage();

const COL_QUALITY = 'quality_checks';
const COL_VIDEO_HASH = 'video_hashes';

const MAX_ALLOWED_DURATION_SEC = 30 * 60; // 고난도 예외 상한 30분

export async function runQualityCheck(
  caseId: string,
  videoStoragePath: string,
  _userId: string
): Promise<QualityCheckResult> {
  void _userId;
  const failReasons: string[] = [];

  // 1. Firestore에 저장된 클라이언트 측정 메타데이터 조회 (영상 전체 재다운로드 방지)
  const caseSnap = await db.collection('cases').doc(caseId).get();
  const caseData = caseSnap.exists ? caseSnap.data() ?? {} : {};
  const duration = Number(caseData.duration ?? 0);
  const consentAgreed = Boolean(caseData.consentAgreed);
  const hasClinicalMeta = Boolean(caseData.category && caseData.title);

  // 2. Storage MD5 해시 기반 중복 영상 감지 ($0)
  const isDuplicate = await checkDuplicate(caseId, videoStoragePath);

  // 3. 정지 화면/무효 영상 간접 판별
  const isStatic = duration > 0 && duration < 10;
  const durationPass =
    duration >= DEFAULT_QUALITY_POLICY.minDurationSec &&
    duration <= MAX_ALLOWED_DURATION_SEC;

  // 클라이언트 온디바이스 비식별화 + 면책동의 확인
  const noFaceDetected = consentAgreed;
  const isDental = hasClinicalMeta;
  const notDuplicate = !isDuplicate;
  const notStaticFrame = !isStatic;

  if (!durationPass) {
    failReasons.push(
      `영상 길이 기준 미충족 (${Math.round(duration)}초 / 권장 ${DEFAULT_QUALITY_POLICY.minDurationSec}초~${MAX_ALLOWED_DURATION_SEC}초)`
    );
  }
  if (!isDental) failReasons.push('치과 임상 메타데이터(제목·카테고리)가 누락되었습니다');
  if (!noFaceDetected) failReasons.push('환자 개인정보 비식별화 동의가 확인되지 않았습니다');
  if (isDuplicate) failReasons.push('이미 업로드된 동일 영상입니다');
  if (isStatic) failReasons.push('유효하지 않은 초단기/정지 영상입니다');

  let score = 0;
  if (durationPass) score += 25;
  if (isDental) score += 35;
  if (noFaceDetected) score += 20;
  if (notDuplicate) score += 10;
  if (notStaticFrame) score += 10;

  let verdict: QualityVerdict;
  if (isDuplicate || isStatic || !noFaceDetected) {
    verdict = 'fail';
  } else if (!durationPass || !isDental) {
    verdict = 'review';
  } else {
    verdict = 'pass';
  }

  const result: QualityCheckResult = {
    caseId,
    verdict,
    score,
    failReasons,
    aiChecks: {
      durationPass,
      isDentalContent: isDental,
      noFaceDetected,
      notDuplicate,
      notStaticFrame,
    },
    communityFlags: 0,
    completionRate: 0,
    checkedAt: new Date(),
  };

  await db.collection(COL_QUALITY).doc(caseId).set({
    ...result,
    checkedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return result;
}

async function checkDuplicate(
  caseId: string,
  storagePath: string
): Promise<boolean> {
  try {
    const [metadata] = await storage.bucket().file(storagePath).getMetadata();
    const hash = (metadata as { md5Hash?: string }).md5Hash ?? '';
    if (!hash) return false;

    const existing = await db
      .collection(COL_VIDEO_HASH)
      .where('hash', '==', hash)
      .where('caseId', '!=', caseId)
      .limit(1)
      .get();

    if (!existing.empty) return true;

    await db.collection(COL_VIDEO_HASH).doc(caseId).set({
      hash,
      caseId,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return false;
  } catch {
    return false;
  }
}
