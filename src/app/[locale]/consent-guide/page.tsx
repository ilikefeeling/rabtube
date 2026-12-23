import Link from 'next/link';

export default function ConsentGuidePage({ params }: { params: { locale: string } }) {
  const locale = params?.locale === 'en' ? 'en' : 'ko';
  const isEn = locale === 'en';

  return (
    <main className="min-h-screen bg-[#F4F0E8] py-12 px-5">
      <article className="max-w-3xl mx-auto bg-white border border-slate-900/10 rounded-3xl p-8 sm:p-10 shadow-sm space-y-6 text-slate-700 leading-relaxed">
        <div>
          <Link href={`/${locale}`} className="text-xs font-semibold text-teal-700 hover:underline">
            &larr; {isEn ? 'Back to RabTube' : 'RabTube 홈으로'}
          </Link>
          <h1 className="text-2xl font-black text-[#0F172A] mt-3">
            {isEn ? 'Patient Consent & De-identification Guide' : '임상 영상 촬영·환자 비식별화 가이드'}
          </h1>
          <p className="text-xs text-slate-400 mt-1">최종 개정일: 2026-12-24</p>
        </div>

        <section className="space-y-2">
          <h2 className="text-base font-extrabold text-[#0F172A]">1. 환자 개인정보 비식별화 원칙</h2>
          <p className="text-sm">
            RabTube에 등록되는 모든 치과 임상 영상은 특정 개인을 식별할 수 없도록 완전히 비식별화되어야 합니다.
            환자의 안면 전체, 성명, 주민등록번호, 병원 차트번호, 전화번호, 방사선 사진 상의 환자 식별 표기 등은
            업로드 전 온디바이스 AI 얼굴 블러 편집기 또는 모자이크 처리를 통해 반드시 가려야 합니다.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-extrabold text-[#0F172A]">2. 구강 내 국소 촬영 및 학술·교육 동의</h2>
          <p className="text-sm">
            치아 및 구강 내 국소 시술 영상이라 하더라도 환자에게 학술·임상 교육 목적의 비식별 기록 활용 사실을
            사전에 안내하고 동의를 받는 것을 원칙으로 합니다. 안면 윤곽이 일부라도 노출되는 증례는 서면 동의 확보가 필수입니다.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-extrabold text-[#0F172A]">3. 폐쇄망 보안 및 무단 유출 금지</h2>
          <p className="text-sm">
            RabTube는 대한민국 치과의사 면허 인증을 통과한 의료인만 접근 가능한 폐쇄형 임상 학습 플랫폼입니다.
            모든 재생 영상에는 시청자의 면허번호·성명 워터마크가 실시간 표시되며, 화면 녹화·재배포·외부 공유 시
            즉시 이용 제한 및 관련 법령에 따른 책임이 따릅니다.
          </p>
        </section>
      </article>
    </main>
  );
}

