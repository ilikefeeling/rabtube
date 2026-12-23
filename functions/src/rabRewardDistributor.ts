/**
 * @deprecated RAB 보상 지급 모듈 (원화 KRW 직접결제 전환으로 전면 비활성화)
 * - 기존 Cloud Functions 호출 호환을 위해 안전한 no-op 스텁으로 유지
 */

import * as admin from 'firebase-admin';

export async function issueUploadReward(
  _userId: string,
  _caseId: string,
  _userCreatedAt: admin.firestore.Timestamp
): Promise<{ issued: boolean; amount: number; reason?: string }> {
  return { issued: false, amount: 0, reason: 'RAB 보상 정책 종료 (원화 직접결제 전환)' };
}

export async function issueQualityBonus(
  _userId: string,
  _caseId: string,
  _qualityScore: number
): Promise<void> {
  return;
}

export async function applyPenalty(
  _userId: string,
  _caseId: string,
  _reason: string
): Promise<void> {
  return;
}

export async function confirmDuePending(): Promise<number> {
  return 0;
}

export async function confirmPendingRewards(): Promise<number> {
  return 0;
}
