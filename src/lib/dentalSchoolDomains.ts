/**
 * 전국 11개 치과대학 · 치의학전문대학원 공식 이메일 도메인(.ac.kr) 화이트리스트
 * - 설정 파일로 분리 관리하여 추후 도메인 추가/수정 시 즉시 반영 가능
 */

export interface DentalSchoolDomain {
  domain: string;
  schoolNameKo: string;
  schoolNameEn: string;
}

export const DENTAL_SCHOOL_DOMAINS: readonly DentalSchoolDomain[] = [
  { domain: 'snu.ac.kr', schoolNameKo: '서울대학교 치의학대학원', schoolNameEn: 'Seoul National Univ. School of Dentistry' },
  { domain: 'yonsei.ac.kr', schoolNameKo: '연세대학교 치과대학', schoolNameEn: 'Yonsei Univ. College of Dentistry' },
  { domain: 'khu.ac.kr', schoolNameKo: '경희대학교 치과대학', schoolNameEn: 'Kyung Hee Univ. College of Dentistry' },
  { domain: 'dankook.ac.kr', schoolNameKo: '단국대학교 치과대학', schoolNameEn: 'Dankook Univ. College of Dentistry' },
  { domain: 'gwnu.ac.kr', schoolNameKo: '강릉원주대학교 치과대학', schoolNameEn: 'Gangneung-Wonju National Univ. College of Dentistry' },
  { domain: 'knu.ac.kr', schoolNameKo: '경북대학교 치과대학', schoolNameEn: 'Kyungpook National Univ. School of Dentistry' },
  { domain: 'pusan.ac.kr', schoolNameKo: '부산대학교 치의학전문대학원', schoolNameEn: 'Pusan National Univ. School of Dentistry' },
  { domain: 'jnu.ac.kr', schoolNameKo: '전남대학교 치의학전문대학원', schoolNameEn: 'Chonnam National Univ. School of Dentistry' },
  { domain: 'jbnu.ac.kr', schoolNameKo: '전북대학교 치과대학', schoolNameEn: 'Jeonbuk National Univ. School of Dentistry' },
  { domain: 'chosun.ac.kr', schoolNameKo: '조선대학교 치과대학', schoolNameEn: 'Chosun Univ. College of Dentistry' },
  { domain: 'wku.ac.kr', schoolNameKo: '원광대학교 치과대학', schoolNameEn: 'Wonkwang Univ. College of Dentistry' },
] as const;

export function extractEmailDomain(email: string): string {
  const normalized = String(email || '').trim().toLowerCase();
  const atIdx = normalized.lastIndexOf('@');
  if (atIdx < 1) return '';
  return normalized.slice(atIdx + 1);
}

/**
 * 이메일이 화이트리스트 치과대학·치전원 도메인(.ac.kr 또는 하위 서브도메인)인지 검증
 */
export function matchDentalSchoolDomain(email: string): DentalSchoolDomain | null {
  const domain = extractEmailDomain(email);
  if (!domain) return null;
  return (
    DENTAL_SCHOOL_DOMAINS.find(
      (entry) => domain === entry.domain || domain.endsWith(`.${entry.domain}`)
    ) || null
  );
}

/**
 * 동적 워터마크 및 로그용 이메일 마스킹 (예: ab***@snu.ac.kr)
 */
export function maskEmailForWatermark(email?: string | null): string {
  const raw = String(email || '').trim();
  const atIdx = raw.indexOf('@');
  if (atIdx < 1) return 'student';
  const local = raw.slice(0, atIdx);
  const domain = raw.slice(atIdx + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

