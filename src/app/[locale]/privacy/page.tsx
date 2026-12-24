'use client';

import Link from 'next/link';
import { useLocale } from 'next-intl';
import { ChevronLeft } from 'lucide-react';

export default function PrivacyPage() {
  const locale = useLocale();
  const isKo = locale !== 'en';

  return (
    <div className="min-h-screen bg-[#F4F0E8] text-[#0F172A]">
      <main className="max-w-3xl mx-auto px-5 sm:px-8 py-10 pb-16">
        <Link
          href={`/${locale}`}
          className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 mb-6 transition-colors"
        >
          <ChevronLeft size={14} />
          <span>{isKo ? '피드로 돌아가기' : 'Back to Feed'}</span>
        </Link>

        <article className="ceramic-surface rounded-2xl p-6 sm:p-10 space-y-8">
          <header className="border-b border-slate-900/10 pb-6">
            <p className="text-xs font-bold text-[#0F766E] tracking-wide mb-2">
              {isKo ? '개인정보 보호' : 'Privacy'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.02em]">
              {isKo ? 'RabTube 개인정보처리방침' : 'RabTube Privacy Policy'}
            </h1>
            <p className="text-xs text-slate-500 mt-2">
              {isKo ? '시행일: [시행일 입력 예정] · 최종 수정: 2026-12-24' : 'Effective Date: [TBD] · Last Updated: 2026-12-24'}
            </p>
          </header>

          {isKo ? (
            <div className="space-y-6 text-sm text-[#334155] leading-[1.8]">
              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">1. 수집하는 개인정보 항목</h2>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>회원가입 및 면허 인증 (치과의사)</strong>: 소셜 로그인(카카오) 식별자, 성명, 이메일, 병원/소속명, 치과의사 면허번호 및 면허증 사본(주민등록번호 뒷자리 마스킹 제출 · 승인 즉시 자동 파기)</li>
                  <li><strong>치대·치전원 학생 인증 (무보관 원칙 우선)</strong>: 학교 공식 이메일(.ac.kr) 도메인, 소속 대학명, 학년, 인증일·만료일(1년). 해외 치대 등 예외 수동 검토 시 재학증명서 사본(학번·성명·재학 상태 외 민감정보 마스킹 필수 · 검토 완료 즉시 원본 자동 파기)</li>
                  <li><strong>창립 아티스트 사전등록 및 AI 안경 임대 지원</strong>: 참여 유형, 성함, 병원/소속, 이메일, 휴대폰 번호</li>
                  <li><strong>원화 결제 및 70% 정산</strong>: PG 결제 거래 식별자, 영수증 URL, 정산 계좌 정보 및 세무 구분(사업자등록번호 또는 3.3% 원천징수 정보) — 카드번호 등 결제 민감정보는 회사가 직접 저장하지 않음</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">2. 개인정보의 수집 및 이용 목적</h2>
                <ul className="list-disc pl-5 space-y-1">
                  <li>치과의사 면허 확인을 통한 폐쇄형 플랫폼 정회원 자격 심사 및 동적 워터마크 제공</li>
                  <li>임상 영상 업로드·원화 건당 결제·70% 원화 정산 및 마켓플레이스 서비스 제공</li>
                  <li>1세대 아티스트 오픈 초대, AI 안경 무료 임대 안내 및 고객 문의 응대</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">3. 개인정보의 보유 및 이용 기간</h2>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>치과의사 면허증 사본 및 학생 재학증명서 사본 파일</strong>: 승인 또는 반려 처리 완료 즉시 서버에서 자동 파기 (무보관 원칙 · 정식 서비스 전환 시 공공 API 실시간 Zero-Storage 검증 체계로 고도화 예정)</li>
                  <li><strong>학생 인증 유효 정보</strong>: 인증일로부터 1년간 유지 후 만료 시 권한 자동 비활성화 (연 1회 재인증)</li>
                  <li><strong>회원 정보</strong>: 회원 탈퇴 시 지체 없이 파기(단, 전자상거래법 등 관계 법령에 따라 보존 의무가 있는 거래 기록은 법정 기간 동안 보관)</li>
                  <li><strong>사전등록 정보</strong>: 오픈 초대 및 임대 안내 목적 달성 시 또는 동의 철회 요청 시 즉시 파기</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">4. 개인정보 처리 위탁 및 국외 이전</h2>
                <p>
                  회사는 원활한 서비스 제공을 위해 클라우드 인프라(Firebase/Google Cloud, Cloudflare R2 등) 및 결제 대행(토스페이먼츠/포트원/Stripe 등 PG사) 업무를 위탁할 수 있으며, 관계 법령에 따라 안전하게 관리합니다.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">5. 이용자의 권리와 행사 방법</h2>
                <p>
                  이용자는 언제든지 자신의 개인정보 열람, 정정, 삭제, 처리정지 및 동의 철회를 요청할 수 있으며, 아래 개인정보 보호책임자 또는 고객센터 이메일(support@rabtube.com)로 연락하시면 지체 없이 조치하겠습니다.
                </p>
              </section>

              <section className="space-y-2 pt-4 border-t border-slate-900/10 text-xs text-slate-500">
                <h2 className="text-sm font-bold text-[#0F172A]">개인정보 보호책임자 (예비창업 단계 안내)</h2>
                <p className="text-[#0F766E] font-semibold">
                  ※ 현재 예비창업(베타) 단계이며, 정식 유료 서비스 오픈 전 개인정보 보호책임자 및 사업자 연락처를 일괄 확정하여 고지할 예정입니다.
                </p>
                <p>성명: [보호책임자 성명 입력 예정] · 직책: [직책 입력 예정]</p>
                <p>이메일: support@rabtube.com · 연락처: [연락처 입력 예정]</p>
              </section>
            </div>
          ) : (
            <div className="space-y-6 text-sm text-[#334155] leading-[1.8]">
              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">1. Information We Collect</h2>
                <p>
                  We collect account credentials (Kakao OAuth ID, name, email, clinic/affiliation), dental license verification info (scan files are automatically purged immediately upon approval), dental student verification info (.ac.kr school email domain, school name, grade, 1-year validity; manual overseas enrollment certificates are masked and immediately purged upon review), waitlist/AI glasses application info, and payment transaction identifiers.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">2. Purpose &amp; Retention</h2>
                <p>
                  Data is used solely for licensed dentist and dental student verification, clinical video streaming/settlement, waitlist invitations, and customer support. Submitted license scans and student certificates are purged automatically upon review (with a roadmap to real-time Zero-Storage public license API verification at full launch); account data is deleted upon account closure unless retention is required by law.
                </p>
              </section>
              <section className="space-y-2 pt-4 border-t border-slate-900/10 text-xs text-slate-500">
                <h2 className="text-sm font-bold text-[#0F172A]">Data Protection Officer</h2>
                <p>Name: [DPO Name TBD] · Email: support@rabtube.com · Phone: [Phone TBD]</p>
              </section>
            </div>
          )}
        </article>
      </main>
    </div>
  );
}

