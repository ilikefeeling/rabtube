/**
 * RabTube 2단계 권한 분리(RBAC) 공용 판정 모듈 (서버 API · 클라이언트 UI 공용)
 *
 * - dentist_verified: 치과의사 면허 인증 완료 (전체 열람, 업로드, 판매, 원화 정산, 마켓플레이스 가능)
 * - student_verified: 치대·치전원 재학생 인증 완료 (allowStudentAccess === true 영상만 유료 열람 가능; 업로드·판매·정산·마켓 불가; 1년 만료)
 * - unverified: 미인증 또는 학생 인증 만료 (공개 랜딩 및 인증 화면만 접근 가능)
 *
 * 하위 호환: 기존 status === 'approved' 이고 memberTier가 미설정된 회원은 dentist_verified로 간주합니다.
 */

import type { MemberTier } from '@/types';

export interface RbacUserLike {
  role?: string | null;
  status?: string | null;
  memberTier?: MemberTier | string | null;
  studentExpiresAt?: Date | { toDate?: () => Date } | string | number | null;
}

export function toDateOrNull(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof (v as any)?.toDate === 'function') {
    const d = (v as any).toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  const parsed = new Date(v as string | number);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isAdminUser(user?: RbacUserLike | null): boolean {
  return user?.role === 'admin';
}

export function isStudentExpired(user?: RbacUserLike | null, now = new Date()): boolean {
  if (!user || user.memberTier !== 'student_verified') return false;
  const expiresAt = toDateOrNull(user.studentExpiresAt);
  if (!expiresAt) return true;
  return expiresAt.getTime() <= now.getTime();
}

/**
 * 사용자의 현재 유효 권한 등급을 계산합니다.
 * - student_verified라도 studentExpiresAt이 만료되면 자동으로 'unverified'로 회수됩니다.
 */
export function getEffectiveMemberTier(user?: RbacUserLike | null, now = new Date()): MemberTier {
  if (!user) return 'unverified';
  if (user.role === 'admin') return 'dentist_verified';
  if (user.status === 'rejected' || user.status === 'deleted') return 'unverified';

  if (user.memberTier === 'dentist_verified') {
    return user.status === 'approved' ? 'dentist_verified' : 'unverified';
  }
  if (user.memberTier === 'student_verified') {
    if (user.status !== 'approved') return 'unverified';
    if (isStudentExpired(user, now)) return 'unverified';
    return 'student_verified';
  }

  // 기존 치과의사 회원 하위 호환 (memberTier 필드 도입 전 승인된 정회원)
  if (user.status === 'approved') {
    return 'dentist_verified';
  }

  return 'unverified';
}

export function isDentistVerified(user?: RbacUserLike | null): boolean {
  return isAdminUser(user) || getEffectiveMemberTier(user) === 'dentist_verified';
}

export function isActiveStudent(user?: RbacUserLike | null): boolean {
  return !isAdminUser(user) && getEffectiveMemberTier(user) === 'student_verified';
}

export function canUploadCase(user?: RbacUserLike | null): boolean {
  return isDentistVerified(user);
}

export function canRequestSettlement(user?: RbacUserLike | null): boolean {
  return isDentistVerified(user);
}

export function canPurchaseMarketplace(user?: RbacUserLike | null): boolean {
  return isDentistVerified(user);
}

export function canAccessCase(
  user: RbacUserLike | null | undefined,
  caseData: { allowStudentAccess?: boolean; visibility?: string; userId?: string },
  uid?: string | null
): { allowed: boolean; reason?: 'UNVERIFIED' | 'STUDENT_EXPIRED' | 'STUDENT_RESTRICTED' | 'PRIVATE' } {
  if (isAdminUser(user)) return { allowed: true };
  if (uid && caseData.userId && caseData.userId === uid) return { allowed: true };
  if (caseData.visibility === '비공개') return { allowed: false, reason: 'PRIVATE' };

  if (user?.memberTier === 'student_verified' && isStudentExpired(user)) {
    return { allowed: false, reason: 'STUDENT_EXPIRED' };
  }

  const tier = getEffectiveMemberTier(user);
  if (tier === 'dentist_verified') return { allowed: true };
  if (tier === 'student_verified') {
    if (caseData.allowStudentAccess === true) return { allowed: true };
    return { allowed: false, reason: 'STUDENT_RESTRICTED' };
  }

  return { allowed: false, reason: 'UNVERIFIED' };
}

