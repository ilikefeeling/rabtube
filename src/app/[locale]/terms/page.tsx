'use client';

import Link from 'next/link';
import { useLocale } from 'next-intl';
import { ChevronLeft } from 'lucide-react';

export default function TermsPage() {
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
              {isKo ? '법적 고지' : 'Legal'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.02em]">
              {isKo ? 'RabTube 이용약관' : 'RabTube Terms of Service'}
            </h1>
            <p className="text-xs text-slate-500 mt-2">
              {isKo ? '시행일: [시행일 입력 예정] · 최종 수정: 2026-12-24' : 'Effective Date: [TBD] · Last Updated: 2026-12-24'}
            </p>
          </header>

          {isKo ? (
            <div className="space-y-6 text-sm text-[#334155] leading-[1.8]">
              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">제1조 (목적)</h2>
                <p>
                  본 약관은 [상호/법인명 입력 예정](이하 &ldquo;회사&rdquo;)가 운영하는 치과의사 전용 임상 영상 아카이브 및 마켓플레이스 플랫폼 &ldquo;RabTube&rdquo;(이하 &ldquo;서비스&rdquo;)의 이용 조건, 절차 및 회사와 회원 간의 권리·의무와 책임 사항을 규정함을 목적으로 합니다.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">제2조 (용어의 정의)</h2>
                <ul className="list-disc pl-5 space-y-1">
                  <li>&ldquo;회원&rdquo;이란 본 약관에 동의하고 회원가입 및 치과의사 면허 인증 절차를 완료하여 서비스를 이용하는 자를 말합니다.</li>
                  <li>&ldquo;크리에이터(업로더)&rdquo;란 임상 케이스 영상을 업로드하고 원화(KRW) 건당 시청 단가를 설정하여 수익을 정산받는 회원을 말합니다.</li>
                  <li>&ldquo;원화 건당 결제&rdquo;란 별도 선불 충전이나 월 구독 없이 회원이 선택한 임상 영상 또는 마켓플레이스 상품을 원화(KRW)로 직접 결제하는 방식을 말합니다.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">제3조 (회원가입, 등급 분리 및 인증)</h2>
                <p>
                  서비스는 치과의사 면허 인증 폐쇄형 원칙을 기반으로 하되, 교육 목적을 위해 회원 등급을 아래와 같이 2단계로 엄격히 분리(RBAC)하여 운영합니다.
                </p>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>면허 인증 치과의사(dentist_verified)</strong>: 치과의사 면허 인증을 완료한 정회원으로, 전체 임상 영상 유료 열람, 임상 영상 업로드·판매, 원화(KRW) 70% 정산 및 마켓플레이스 이용이 가능합니다.</li>
                  <li><strong>치대·치전원 학생(student_verified)</strong>: 전국 11개 치과대학·치의학전문대학원 공식 이메일(.ac.kr) 자동 인증 또는 해외 치대 재학증명서 수동 검토를 완료한 재학생 회원입니다. 전체 임상 영상을 동일한 원화(KRW) 건당 결제로 열람할 수 있으며(동적 STUDENT 워터마크 적용), 영상 업로드·판매·원화 정산·마켓플레이스 이용은 서버 및 클라이언트 레벨에서 전면 제한됩니다.</li>
                  <li><strong>연 1회 재인증 및 무보관(Zero-Storage) 원칙</strong>: 학생 인증의 유효기간은 인증일로부터 1년이며, 만료 시 학생 열람 권한이 자동 비활성화되어 재인증(또는 면허 취득 시 치과의사 전환)이 필요합니다. 현재 베타 단계에서는 마스킹된 면허증·재학증명서 사본을 검토 완료 즉시 서버에서 자동 파기하며, 정식 서비스 전환 시 보건복지부 면허 조회 등 공공 API 기반 실시간 무보관(Zero-Storage) 검증 체계로 고도화할 예정입니다.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">제4조 (영상 업로드, 저작권 및 환자 개인정보 보호)</h2>
                <ul className="list-disc pl-5 space-y-1">
                  <li>업로드되는 임상 영상의 저작권은 원 저작자(크리에이터)에게 귀속되며, 크리에이터는 서비스 내 스트리밍·미리보기·프로모션 노출에 필요한 비독점적 이용권을 회사에 부여합니다.</li>
                  <li>크리에이터는 환자의 안면·성명·주민등록번호·차트번호 등 개인을 식별할 수 있는 정보를 반드시 비식별화(얼굴 블러 등) 처리한 뒤 게시해야 하며, 환자 동의 및 의료법 등 관련 법령 준수 책임을 집니다.</li>
                  <li>회원은 서비스 내 영상을 무단 녹화, 캡처, 재배포하거나 동적 면허번호·학생 식별 워터마크(STUDENT · 마스킹 이메일 · 접속 시각)를 훼손해서는 안 됩니다.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">제5조 (원화 건당 결제, 70:30 정산 및 청약철회 제한)</h2>
                <ul className="list-disc pl-5 space-y-1">
                  <li>서비스는 선불 포인트·토큰·월 구독을 운영하지 않으며, 모든 유료 영상 및 마켓플레이스 상품은 결제대행사(PG)를 통해 원화(KRW)로 건당 직접 결제됩니다.</li>
                  <li>유료 영상 판매 금액(VAT 포함)에서 부가가치세(10%)와 PG 수수료(약 3.3%)를 차감한 <strong>순매출의 70%</strong>는 크리에이터에게 원화로 정산되며, <strong>30%</strong>는 플랫폼 운영·인프라 수수료로 귀속됩니다.</li>
                  <li>정산 시 사업자(개원의·법인)는 세금계산서를 발행하며, 개인(미사업자)은 사업소득 3.3% 원천징수 후 지급합니다.</li>
                  <li>전자상거래법 제17조에 따라 디지털 콘텐츠(임상 영상)는 결제 후 열람(재생) 개시 시 청약철회 및 환불이 제한됩니다. 미열람 건은 결제일로부터 7일 이내 전액 환불이 가능합니다.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">제6조 (서비스 이용 제한 및 면책)</h2>
                <p>
                  서비스에 게시된 임상 영상은 치과의사 간 학술·임상 참고 자료이며, 개별 환자에 대한 진단·치료 결과에 대한 법적 책임은 시술자에게 있습니다. 회사는 천재지변, 불가항력, 회원의 귀책사유로 인한 서비스 장애에 대해 책임을 지지 않습니다.
                </p>
              </section>

              <section className="space-y-2 pt-4 border-t border-slate-900/10 text-xs text-slate-500">
                <h2 className="text-sm font-bold text-[#0F172A]">사업자 정보 (예비창업 단계 안내)</h2>
                <p className="text-[#0F766E] font-semibold">
                  ※ 현재 RabTube는 예비창업(베타) 단계로 운영 중이며, 정식 유료 서비스 오픈 전 아래 사업자등록·통신판매업 정보를 일괄 확정하여 고지할 예정입니다.
                </p>
                <p>상호(법인명): [상호/법인명 입력 예정] · 대표자: [대표자명 입력 예정]</p>
                <p>사업자등록번호: [사업자등록번호 입력 예정] · 통신판매업신고번호: [통신판매업신고번호 입력 예정]</p>
                <p>사업장 주소: [사업장 주소 입력 예정]</p>
                <p>문의 이메일: support@rabtube.com · 고객센터: [전화번호 입력 예정]</p>
              </section>
            </div>
          ) : (
            <div className="space-y-6 text-sm text-[#334155] leading-[1.8]">
              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">1. Purpose</h2>
                <p>
                  These Terms of Service govern the use of RabTube, a closed clinical dental video archive and marketplace operated by [Company Name TBD] (&ldquo;Company&rdquo;).
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">2. Eligibility, Two-Tier RBAC &amp; Verification</h2>
                <p>
                  RabTube enforces strict two-tier role-based access control: (1) <strong>Verified Dentists (dentist_verified)</strong> may view all cases, upload, monetize with 70% KRW net-sales settlement, and use the marketplace; (2) <strong>Verified Dental Students (student_verified)</strong> verified via official dental school email (.ac.kr) or manual overseas enrollment review may purchase and view clinical cases in KRW with a dynamic STUDENT watermark, and are blocked from uploading, selling, settlement, and marketplace features. Student status expires after 1 year and requires annual re-verification. All submitted license scans and student certificates are automatically purged immediately upon review completion, with a roadmap to real-time Zero-Storage public license API verification at full commercial launch.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">3. Content, Patient Privacy &amp; Watermarking</h2>
                <p>
                  Creators retain copyright to their clinical videos and must de-identify all patient PII (including facial blur) prior to publication. Unauthorized recording, redistribution, or watermark removal is strictly prohibited.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A]">4. Direct KRW Payments, 70:30 Net Sales Settlement &amp; Refunds</h2>
                <p>
                  RabTube operates on direct pay-per-case KRW checkout without prepaid tokens or monthly subscriptions. Creators receive 70% of net sales (after VAT and PG processing fees) in KRW, and the platform retains 30%. Refunds for digital videos are restricted once playback begins under applicable e-commerce law; unwatched purchases may be refunded within 7 days.
                </p>
              </section>
              <section className="space-y-2 pt-4 border-t border-slate-900/10 text-xs text-slate-500">
                <h2 className="text-sm font-bold text-[#0F172A]">Business Information</h2>
                <p>Company: [Company Name TBD] · CEO: [CEO Name TBD]</p>
                <p>Business Registration No.: [TBD] · E-Commerce Registration No.: [TBD]</p>
                <p>Address: [Business Address TBD] · Support: support@rabtube.com</p>
              </section>
            </div>
          )}
        </article>
      </main>
    </div>
  );
}

