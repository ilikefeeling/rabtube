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
          <p className="text-xs text-slate-400 mt-1">
            {isEn ? 'Last Updated: 2026-12-24' : '최종 개정일: 2026-12-24'}
          </p>
        </div>

        {isEn ? (
          <>
            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#0F172A]">1. Patient De-identification Principle</h2>
              <p className="text-sm">
                All clinical dental videos uploaded to RabTube must be fully de-identified so no individual patient can be recognized.
                Full facial features, patient names, national ID numbers, chart numbers, phone numbers, and radiograph overlays must be masked prior to upload using RabTube&apos;s built-in on-device AI face blur editor or equivalent masking.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#0F172A]">2. Intraoral Recording &amp; Educational Consent</h2>
              <p className="text-sm">
                Even for localized intraoral procedures, clinicians must inform patients in advance and obtain consent for de-identified academic and clinical education use. Written patient consent is mandatory whenever any portion of the facial contour is visible.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-[#0F172A]">3. Closed-Network RBAC Security &amp; Dynamic Watermarking</h2>
              <p className="text-sm">
                RabTube operates as a closed clinical education network under strict two-tier RBAC restricted to verified licensed dentists (<code>dentist_verified</code>) and verified dental school students (<code>student_verified</code> via official .ac.kr email or zero-retention enrollment review, with annual re-verification).
                Every playback stream displays a real-time dynamic watermark — the viewer&apos;s license number for dentists, or <strong>STUDENT · masked email · access timestamp</strong> for dental students.
                Screen recording, redistribution, or external sharing results in immediate suspension and legal liability. All submitted verification documents are automatically purged upon review, with a roadmap to real-time Zero-Storage public license API verification at official launch.
              </p>
            </section>
          </>
        ) : (
          <>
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
              <h2 className="text-base font-extrabold text-[#0F172A]">3. 2단계 폐쇄망 보안(치과의사·치대생) 및 동적 워터마크</h2>
              <p className="text-sm">
                RabTube는 면허 인증 치과의사(<code>dentist_verified</code>)와 전국 치대·치전원 재학생 인증 회원(<code>student_verified</code>, .ac.kr 자동 인증·연 1회 재인증)만 접근 가능한 2단계 권한 분리(RBAC) 폐쇄형 임상 학습 플랫폼입니다.
                모든 재생 영상에는 치과의사의 경우 <strong>면허번호·성명</strong>, 학생 회원의 경우 <strong>STUDENT · 마스킹 이메일 · 접속 시각</strong> 동적 워터마크가 실시간 표시되며, 화면 녹화·재배포·외부 공유 시 즉시 이용 제한 및 관련 법령에 따른 책임이 따릅니다.
                제출된 면허증·재학증명서 사본은 검토 완료 즉시 서버에서 자동 파기되며, 정식 서비스 전환 시 보건복지부 면허 조회 등 공공 API 기반 실시간 무보관(Zero-Storage) 검증 체계로 고도화할 예정입니다.
              </p>
            </section>
          </>
        )}
      </article>
    </main>
  );
}
