'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/lib/AuthContext';

export default function LandingPage() {
  const t = useTranslations('Landing');
  const locale = useLocale();
  const isKo = locale !== 'en';
  const { user } = useAuth();

  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Interactive Revenue Calculator State
  const [uploads, setUploads] = useState(4);
  const [casePrice, setCasePrice] = useState(100);
  const [views, setViews] = useState(20);
  const [quality, setQuality] = useState(75);

  const baseBonus = Math.floor((quality / 100) * 20);
  const uploadEarn = uploads * (25 + baseBonus);
  const viewEarn = uploads * views * Math.floor(casePrice * 0.7);
  const netRab = Math.max(0, uploadEarn + viewEarn);
  const approxUsd = netRab * 0.01988;
  const approxKrw = Math.round(approxUsd * 1400);

  const faqs = [
    { q: t('faq_q1'), a: t('faq_a1') },
    { q: t('faq_q2'), a: t('faq_a2') },
    { q: t('faq_q3'), a: t('faq_a3') },
    { q: t('faq_q4'), a: t('faq_a4') },
    { q: t('faq_q5'), a: t('faq_a5') },
    { q: t('faq_q6'), a: t('faq_a6') },
  ];

  const principles = isKo
    ? [
        {
          title: '치과의사 면허 인증 · 사본 자동 파기',
          body: '면허 번호 확인을 거친 치과의사만 참여하는 폐쇄형 플랫폼입니다. 정회원 승인 완료 시 면허증 사본 파일은 개인정보 보호를 위해 즉시 자동 파기됩니다.',
        },
        {
          title: '내장 수술 편집기 · AI 얼굴 블러',
          body: '별도 편집 프로그램 없이 브라우저에서 컷편집·온디바이스 AI 얼굴 블러·음성 더빙·AI 안경 폴더 불러오기와 모바일 48시간 빠른 전송을 바로 지원합니다.',
        },
        {
          title: '건별 자율 과금(최소 10 RAB) 및 70% 정산',
          body: '월정액 구독·충전 할인 없이 업로더가 영상별 시청 가격(10~10,000 RAB)을 직접 정합니다. RAB 보유 치과의사가 시청할 때마다 70% 수익이 출금 가능 잔액으로 정산됩니다.',
        },
        {
          title: 'AI 안경 무료 임대 지원',
          body: '회원가입, 임상 영상 10건 이상 업로드(유료 영상 5건 이상 포함), 누적 영상 시간 30분 이상 조건을 충족하면 1인칭 진료 촬영용 AI 안경 무료 임대 대상자가 됩니다.',
          link: { href: '/landing.html?event=ai-glasses#waitlist', label: '무료 임대 안내 및 지원' },
        },
      ]
    : [
        {
          title: 'Verified Dentists & Auto License Purge',
          body: 'Access is restricted to licensed dentists. Uploaded license scans are automatically purged upon approval for strict privacy.',
        },
        {
          title: 'Built-in Surgical Editor & On-Device Blur',
          body: 'Trim clips, apply on-device AI face blur, record voiceovers, import AI glasses folders, or transfer via mobile 48h draft box right in your browser.',
        },
        {
          title: 'Pay-Per-Video Pricing (10–10,000 RAB)',
          body: 'No subscriptions or top-up discounts. Creators set prices from 10 to 10,000 RAB and receive 70% withdrawable earnings whenever RAB-holding peers unlock their case.',
        },
        {
          title: 'AI Glasses Free Rental Program',
          body: 'Members who upload 10+ clinical videos (including 5+ paid cases) totaling 30+ minutes qualify for complimentary AI glasses rental for hands-free POV recording.',
          link: { href: '/landing.html?event=ai-glasses#waitlist', label: 'View eligibility' },
        },
      ];

  const steps = isKo
    ? [
        {
          label: '1단계',
          title: '촬영 · 내장 편집기 업로드',
          body: 'AI 안경·모바일 빠른 전송이나 PC에서 영상을 올리고, 내장 수술 편집기(AI 얼굴 블러·컷편집·더빙)로 15분(450MB) 이내 임상 케이스를 완성합니다.',
        },
        {
          label: '2단계',
          title: '가격 자율 설정 (최소 10 RAB)',
          body: '영상의 난이도와 희소성에 맞춰 업로더가 10~10,000 RAB 사이로 시청 가격을 직접 설정합니다. RAB 보유 치과의사 전용으로 보호됩니다.',
        },
        {
          label: '3단계',
          title: '70% 시청 수익 정산 · 출금',
          body: '동료 치과의사가 시청할 때마다 70% 수익이 적립됩니다. 정산된 크리에이터 수익 RAB는 마켓 구매와 현금 출금에 활용할 수 있습니다.',
        },
      ]
    : [
        {
          label: 'Step 1',
          title: 'Record, Edit & Upload',
          body: 'Import from AI glasses or mobile quick transfer, refine with the built-in surgical editor (AI face blur, trim, voiceover), and add structured clinical metadata.',
        },
        {
          label: 'Step 2',
          title: 'Set Your Price (Min 10 RAB)',
          body: 'Choose the exact pay-per-view price from 10 to 10,000 RAB based on clinical depth. Playback is gated to verified RAB-holding dentists.',
        },
        {
          label: 'Step 3',
          title: 'Earn 70% & Cash Out',
          body: 'Receive 70% creator revenue each time peers unlock your case, withdrawable directly or usable across the marketplace.',
        },
      ];

  return (
    <div className="bg-white text-[#0B1F3A]">
      {/* ================================================================
          1. HERO — Left-Aligned Clinical Editorial Layout
      ================================================================ */}
      <section className="border-b-2 border-[#CBD5E1]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <p className="text-xs font-semibold text-teal-700">
                {isKo ? '치과의사 전용 임상 영상 아카이브' : 'Clinical Video Archive for Licensed Dentists'}
              </p>

              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-[#0B1F3A] leading-[1.3] tracking-[-0.03em]">
                {isKo ? (
                  <>
                    매일 쌓이는 진료 노하우,
                    <br />
                    정당한 자산으로 남기세요.
                  </>
                ) : (
                  <>
                    Turn daily clinical expertise
                    <br />
                    into a lasting asset.
                  </>
                )}
              </h1>

              <p className="text-[15px] sm:text-base text-[#475569] leading-[1.75] max-w-xl">
                {isKo
                  ? '면허 인증을 마친 치과의사만 참여하는 폐쇄형 임상 영상 플랫폼입니다. 업로더가 영상별 시청 가격을 직접 결정하고, 국내외 동료가 시청할 때마다 수익이 정산됩니다.'
                  : 'A verified closed platform for dental clinicians. Set your own pay-per-view price for each surgical case and earn whenever peers learn from your work.'}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {user ? (
                  <>
                    <Link
                      href="/upload"
                      className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-sm font-semibold transition-colors"
                    >
                      {isKo ? '영상 업로드하기' : 'Upload a Case'}
                    </Link>
                    <Link
                      href="/"
                      className="px-5 py-2.5 rounded-xl bg-white hover:bg-[#F7F9FB] border border-[#CBD5E1] text-[#0B1F3A] text-sm font-semibold transition-colors"
                    >
                      {t('nav_feed')}
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      href="/auth/register"
                      className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-sm font-semibold transition-colors"
                    >
                      {isKo ? '면허 인증하고 시작하기' : 'Get Started Free'}
                    </Link>
                    <a
                      href="#calculator"
                      className="px-5 py-2.5 rounded-xl bg-white hover:bg-[#F7F9FB] border border-[#CBD5E1] text-[#0B1F3A] text-sm font-semibold transition-colors"
                    >
                      {isKo ? '예상 수익 계산하기' : 'Estimate Revenue'}
                    </a>
                  </>
                )}
              </div>

              {/* Clean 3-column key facts (crisp hairline separated) */}
              <div className="grid grid-cols-3 divide-x divide-[#CBD5E1] border-t border-[#CBD5E1] pt-6 max-w-lg">
                <div className="pr-4">
                  <p className="text-[11px] text-[#64748B]">{isKo ? '참여 대상' : 'Access'}</p>
                  <p className="text-sm font-bold text-[#0B1F3A] mt-0.5">
                    {isKo ? '치과의사 면허 인증' : 'Verified Only'}
                  </p>
                </div>
                <div className="px-4">
                  <p className="text-[11px] text-[#64748B]">{isKo ? '과금 방식' : 'Pricing'}</p>
                  <p className="text-sm font-bold text-[#0B1F3A] mt-0.5">
                    {isKo ? '월정액 없음 · 건별' : 'Pay Per Video'}
                  </p>
                </div>
                <div className="pl-4">
                  <p className="text-[11px] text-[#64748B]">{isKo ? '장비 지원' : 'Equipment'}</p>
                  <p className="text-sm font-bold text-[#0B1F3A] mt-0.5">
                    {isKo ? 'AI 안경 무료 임대' : 'AI Glasses Rental'}
                  </p>
                </div>
              </div>
            </div>

            {/* Right: Real Photography Frame + Editorial Caption */}
            <div className="lg:col-span-5 space-y-3">
              <div className="relative aspect-[16/11] w-full rounded-2xl overflow-hidden border-2 border-[#94A3B8] shadow-[0_2px_6px_rgba(11,31,58,0.08)] bg-[#0B1F3A]">
                <Image
                  src="/images/promo-ai-glasses.jpg"
                  alt={isKo ? '1인칭 치과 임상 촬영용 AI 스마트 안경' : 'AI smart glasses for POV dental recording'}
                  fill
                  priority
                  className="object-cover"
                  sizes="(max-width: 1024px) 100vw, 42vw"
                />
              </div>
              <div className="flex items-start justify-between gap-4 px-1">
                <p className="text-xs text-[#64748B] leading-relaxed">
                  {isKo
                    ? '진료 시 1인칭 시점으로 자연스럽게 기록하는 AI 안경. 회원가입·업로드 10건(유료 5건 이상)·누적 30분 충족 시 무료 임대 대상입니다.'
                    : 'Hands-free POV recording with AI smart glasses. Eligible for free rental after 10+ uploads (5+ paid) and 30+ total minutes.'}
                </p>
                <a
                  href="/landing.html?event=ai-glasses#waitlist"
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap inline-flex items-center gap-0.5 shrink-0"
                >
                  <span>{isKo ? '지원 안내' : 'Apply'}</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          2. HOW IT WORKS — 3 Crisp White Bordered Step Cards on #F1F5F9
      ================================================================ */}
      <section id="flow" className="bg-[#EDF2F7] border-b-2 border-[#CBD5E1]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="max-w-xl mb-10">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] tracking-[-0.025em]">
              {isKo ? '업로드부터 정산까지' : 'How RabTube works'}
            </h2>
            <p className="text-sm sm:text-[15px] text-[#516178] mt-2 leading-relaxed">
              {isKo
                ? '복잡한 편집이나 별도 유통 채널 없이, 평소 진료 기록을 바로 수익형 임상 콘텐츠로 전환합니다.'
                : 'Turn routine surgical documentation into structured, peer-accessible clinical content.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
            {steps.map((item) => (
              <div
                key={item.label}
                className="bg-white border-2 border-[#94A3B8] shadow-[0_2px_6px_rgba(11,31,58,0.06)] rounded-2xl p-6 space-y-2.5"
              >
                <span className="text-xs font-bold text-teal-700">{item.label}</span>
                <h3 className="text-base sm:text-lg font-bold text-[#0B1F3A]">{item.title}</h3>
                <p className="text-sm text-[#475569] leading-[1.7]">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================================================================
          3. REVENUE SIMULATOR — Clean Light Financial Sheet
      ================================================================ */}
      <section id="calculator" className="bg-white border-b-2 border-[#CBD5E1]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="max-w-xl mb-10">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] tracking-[-0.025em]">
              {isKo ? '월간 예상 수익 시뮬레이터' : 'Monthly revenue estimator'}
            </h2>
            <p className="text-sm sm:text-[15px] text-[#516178] mt-2 leading-relaxed">
              {isKo
                ? '업로드 건수와 영상별 가격, 월평균 시청 수를 조절해 예상 RAB 적립 규모를 확인해 보세요.'
                : 'Adjust upload volume, per-video price, and monthly views to estimate your RAB earnings.'}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
            {/* Sliders */}
            <div className="lg:col-span-7 space-y-6 bg-white border-2 border-[#94A3B8] shadow-[0_2px_6px_rgba(11,31,58,0.06)] rounded-2xl p-6 sm:p-7">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-uploads" className="font-semibold text-[#334155]">
                    {t('calc_rev_u_l')}
                  </label>
                  <span className="font-bold text-[#0B1F3A] tabular-nums">{uploads}건</span>
                </div>
                <input
                  id="calc-uploads"
                  type="range"
                  min={1}
                  max={10}
                  value={uploads}
                  onChange={(e) => setUploads(Number(e.target.value))}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-price" className="font-semibold text-[#334155]">
                    {t('calc_rev_p_l')}
                  </label>
                  <span className="font-bold text-[#0B1F3A] tabular-nums">
                    {casePrice.toLocaleString()} RAB
                  </span>
                </div>
                <input
                  id="calc-price"
                  type="range"
                  min={10}
                  max={2000}
                  step={10}
                  value={casePrice}
                  onChange={(e) => setCasePrice(Number(e.target.value))}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-views" className="font-semibold text-[#334155]">
                    {t('calc_rev_v_l')}
                  </label>
                  <span className="font-bold text-[#0B1F3A] tabular-nums">{views}회</span>
                </div>
                <input
                  id="calc-views"
                  type="range"
                  min={0}
                  max={100}
                  value={views}
                  onChange={(e) => setViews(Number(e.target.value))}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-quality" className="font-semibold text-[#334155]">
                    {t('calc_rev_q_l')}
                  </label>
                  <span className="font-bold text-[#0B1F3A] tabular-nums">{quality}%</span>
                </div>
                <input
                  id="calc-quality"
                  type="range"
                  min={0}
                  max={100}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </div>
            </div>

            {/* Clean Financial Readout */}
            <div className="lg:col-span-5 bg-[#F8FAFC] border-2 border-[#94A3B8] shadow-[0_2px_6px_rgba(11,31,58,0.06)] rounded-2xl p-6 sm:p-7 space-y-5">
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[#516178]">{t('calc_rev_out_2')}</span>
                  <span className="font-semibold text-[#0B1F3A] tabular-nums">
                    +{uploadEarn.toLocaleString()} RAB
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#516178]">{isKo ? '월 시청 수익 배분' : 'Monthly view share'}</span>
                  <span className="font-semibold text-[#0B1F3A] tabular-nums">
                    +{viewEarn.toLocaleString()} RAB
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#516178]">{t('uc_rp_fee')}</span>
                  <span className="font-semibold text-[#64748B] tabular-nums">0 RAB</span>
                </div>
              </div>

              <div className="border-t border-[#CBD5E1] pt-5">
                <p className="text-xs font-semibold text-[#516178]">{t('calc_rev_out_1')}</p>
                <p className="text-3xl sm:text-4xl font-extrabold text-[#0B1F3A] tracking-[-0.03em] mt-1 tabular-nums">
                  {netRab.toLocaleString()}
                  <span className="text-base font-bold text-teal-700 ml-1.5">RAB</span>
                </p>
                <p className="text-xs text-[#64748B] mt-1.5 tabular-nums">
                  ≈ ${approxUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  {isKo ? ` (약 ${approxKrw.toLocaleString()}원 참고치)` : ''}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          4. TRUST & CLINICAL STANDARDS — 2-Column Definition List
      ================================================================ */}
      <section id="policy" className="bg-[#EDF2F7] border-b-2 border-[#CBD5E1]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-4 space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] tracking-[-0.025em]">
                {isKo ? '운영 원칙 및 보안 기준' : 'Clinical trust & standards'}
              </h2>
              <p className="text-sm text-[#516178] leading-relaxed">
                {isKo
                  ? '민감한 임상 자료를 안심하고 공유할 수 있도록 명확한 인증·비식별화 기준을 적용합니다.'
                  : 'Clear verification and privacy standards designed for real clinical documentation.'}
              </p>
            </div>

            <dl className="lg:col-span-8 bg-white border-2 border-[#94A3B8] shadow-[0_2px_6px_rgba(11,31,58,0.06)] rounded-2xl divide-y divide-[#CBD5E1] px-6">
              {principles.map((p) => (
                <div key={p.title} className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6">
                  <dt className="sm:col-span-4 text-sm font-bold text-[#0B1F3A]">{p.title}</dt>
                  <dd className="sm:col-span-8 text-sm text-[#475569] leading-[1.7] space-y-2">
                    <p>{p.body}</p>
                    {p.link && (
                      <a
                        href={p.link.href}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
                      >
                        <span>{p.link.label}</span>
                        <ArrowUpRight size={13} aria-hidden="true" />
                      </a>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* ================================================================
          5. FAQ — Clean Hairline Accordion + Quiet Closing CTA
      ================================================================ */}
      <section id="faq" className="bg-white">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-4 space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] tracking-[-0.025em]">
                {isKo ? '자주 묻는 질문' : 'Frequently asked questions'}
              </h2>
              <p className="text-sm text-[#516178] leading-relaxed">
                {isKo
                  ? '업로드, 수익 정산, 환자 정보 보호와 관련해 자주 확인하시는 사항입니다.'
                  : 'Common questions about uploads, RAB settlement, and patient privacy.'}
              </p>
            </div>

            <div className="lg:col-span-8 divide-y divide-[#CBD5E1] border-t border-b border-[#CBD5E1]">
              {faqs.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={idx}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer group"
                    >
                      <span className="text-[15px] font-semibold text-[#0B1F3A] group-hover:text-teal-700 transition-colors">
                        {faq.q}
                      </span>
                      <ChevronDown
                        size={17}
                        aria-hidden="true"
                        className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#0B1F3A]' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="pb-5 pr-8 text-sm text-[#475569] leading-[1.75]">
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Quiet Closing Action Bar */}
          <div className="mt-16 pt-10 border-t border-[#CBD5E1] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-extrabold text-[#0B1F3A]">
                {isKo ? '첫 임상 케이스를 지금 등록해 보세요' : 'Ready to share your first clinical case?'}
              </h3>
              <p className="text-sm text-[#516178] mt-0.5">
                {isKo
                  ? '면허 인증 후 별도 월정액 없이 바로 업로드를 시작할 수 있습니다.'
                  : 'Verify your license once and start uploading with no monthly subscription.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {user ? (
                <>
                  <Link
                    href="/upload"
                    className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-sm font-semibold transition-colors"
                  >
                    {isKo ? '동영상 업로드' : 'Upload Video'}
                  </Link>
                  <Link
                    href="/my"
                    className="px-5 py-2.5 rounded-xl bg-white hover:bg-[#F7F9FB] border border-[#CBD5E1] text-[#0B1F3A] text-sm font-semibold transition-colors"
                  >
                    {isKo ? '크리에이터 스튜디오' : 'Creator Studio'}
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href="/auth/register"
                    className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-sm font-semibold transition-colors"
                  >
                    {isKo ? '무료 회원가입' : 'Sign Up Free'}
                  </Link>
                  <Link
                    href="/auth/login"
                    className="px-5 py-2.5 rounded-xl bg-white hover:bg-[#F7F9FB] border border-[#CBD5E1] text-[#0B1F3A] text-sm font-semibold transition-colors"
                  >
                    {isKo ? '로그인' : 'Log In'}
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
