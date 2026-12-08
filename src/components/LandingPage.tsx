'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight, ChevronDown, Volume2, Glasses, Wand2, ShieldCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/lib/AuthContext';

const KRW_PER_RAB = 0.01988 * 1400;
const YT_KRW_PER_VIEW = 3;

const PRESETS = {
  light:  { c: 4,  v: 30,  p: 100 },
  pro:    { c: 10, v: 80,  p: 100 },
  master: { c: 20, v: 150, p: 200 },
} as const;

type PresetKey = keyof typeof PRESETS;

export default function LandingPage() {
  const t = useTranslations('Landing');
  const locale = useLocale();
  const isKo = locale !== 'en';
  const { user } = useAuth();

  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [preset, setPreset] = useState<PresetKey | null>('pro');

  // Unified Revenue Simulator State (100% aligned with landing-v3.html — 70% view share, 0 upload fee)
  const [uploads, setUploads] = useState(10);
  const [views, setViews] = useState(80);
  const [casePrice, setCasePrice] = useState(100);

  const totalViews = uploads * views;
  const monthlyRab = totalViews * Math.floor(Math.max(10, casePrice) * 0.7);
  const monthlyKrw = Math.round(monthlyRab * KRW_PER_RAB);
  const annualKrw = monthlyKrw * 12;
  const approxUsd = monthlyRab * 0.01988;
  const ytKrw = Math.max(1, totalViews * YT_KRW_PER_VIEW);
  const ytMult = Math.max(1, Math.round(monthlyKrw / ytKrw));

  const applyPreset = (key: PresetKey) => {
    setPreset(key);
    setUploads(PRESETS[key].c);
    setViews(PRESETS[key].v);
    setCasePrice(PRESETS[key].p);
  };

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
          icon: Glasses,
          title: 'AI 안경 1클릭 · 모바일 48시간 전송',
          body: 'Meta Ray-Ban·루페캠·스마트폰 촬영본을 진료 직후 48시간 임시함으로 바로 전송합니다. 회원가입 · 업로드 10건 이상(유료 5건 포함) · 누적 30분 이상 충족 시 AI 안경 무료 임대 대상자가 됩니다.',
          link: { href: '/landing-v3.html#waitlist', label: 'AI 안경 무료 임대 지원하기' },
        },
        {
          icon: Wand2,
          title: '브라우저 내장 3분 수술 편집기 · AI 얼굴 블러',
          body: '별도 편집 프로그램 설치 없이 브라우저에서 컷편집 · 온디바이스 AI 얼굴 블러 · 핸드피스 소음 감쇄 음성 더빙까지 3분 안에 완성합니다.',
        },
        {
          icon: ShieldCheck,
          title: '100% 치과의사 면허 폐쇄망 · 승인 즉시 사본 파기',
          body: '면허 인증 치과의사만 참여하며 정회원 승인 즉시 면허증 사본 파일은 자동 파기됩니다. RAB 보유 치과의사 전용 시청(최소 10 RAB~10,000 RAB) · 동적 면허번호 워터마크 · 창작자 수익 70% 현금 출금을 지원합니다.',
        },
      ]
    : [
        {
          icon: Glasses,
          title: 'AI Glasses 1-Click · 48h Mobile Transfer',
          body: 'Send Meta Ray-Ban, loupe-cam, or smartphone clips directly to your 48h draft box. Upload 10+ clinical videos (5+ paid) totaling 30+ minutes to qualify for free AI glasses rental.',
          link: { href: '/landing-v3.html#waitlist', label: 'Apply for AI Glasses Rental' },
        },
        {
          icon: Wand2,
          title: 'Built-in 3-Min Surgical Editor & On-Device Blur',
          body: 'Trim clips, apply on-device AI face blur, and record noise-reduced voiceovers directly in your browser with zero software installation.',
        },
        {
          icon: ShieldCheck,
          title: '100% Licensed Dentist Closed Network & Auto License Purge',
          body: 'License scans are automatically purged upon approval. Playback is restricted to RAB-holding dentists (10–10,000 RAB) with dynamic license watermarks and 70% withdrawable creator earnings.',
        },
      ];

  return (
    <div className="text-[#0F172A]">
      {/* ================================================================
          1. HERO — Editorial Gallery Daylight (100% Aligned with landing-v3)
      ================================================================ */}
      <section className="editorial-linen border-b border-slate-900/10">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <p className="inline-flex items-center gap-2 text-xs font-extrabold tracking-wide text-[#C81E1E]">
                <span className="w-5 h-[1.5px] bg-[#C81E1E]" aria-hidden="true" />
                {isKo ? '치과의사에게 묻습니다' : 'For Licensed Dental Clinicians'}
              </p>

              <h1
                className="text-4xl sm:text-5xl lg:text-[62px] font-normal text-[#0F172A] leading-[0.98] tracking-[-0.02em]"
                style={{ fontFamily: 'var(--font-serif)' }}
              >
                Stop laboring.
                <br />
                <span className="text-[#0F766E]">Start arting, Doc.</span>
              </h1>

              <div className="w-20 h-[2.5px] bg-[#C81E1E]" aria-hidden="true" />

              <p className="text-lg sm:text-2xl font-extrabold text-[#0F172A] leading-[1.4] tracking-[-0.03em]">
                {isKo ? (
                  <>
                    체어 옆 <span className="text-[#C81E1E]">고임금 일용직</span>으로 끝낼 겁니까,
                    <br />
                    당신의 수술을 평생 로열티 작품으로 남길 겁니까.
                  </>
                ) : (
                  <>
                    Turn daily chair-side labor into a{' '}
                    <span className="text-[#0F766E]">lifetime clinical royalty asset.</span>
                  </>
                )}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {user ? (
                  <>
                    <Link href="/upload" className="btn-primary !px-5 !py-3">
                      {isKo ? '영상 업로드하기' : 'Upload a Case'}
                    </Link>
                    <a
                      href="/promo-video-v3.html"
                      className="btn-secondary !px-5 !py-3 inline-flex items-center gap-2"
                    >
                      <Volume2 size={15} aria-hidden="true" />
                      <span>{isKo ? '55초 낭독 영상 듣기' : 'Watch 55s Film'}</span>
                    </a>
                  </>
                ) : (
                  <>
                    <Link href="/auth/register" className="btn-primary !px-5 !py-3">
                      {isKo ? '면허 인증하고 시작하기' : 'Get Started Free'}
                    </Link>
                    <a
                      href="/promo-video-v3.html"
                      className="btn-secondary !px-5 !py-3 inline-flex items-center gap-2"
                    >
                      <Volume2 size={15} aria-hidden="true" />
                      <span>{isKo ? '55초 낭독 영상 먼저 듣기' : 'Watch 55s Film'}</span>
                    </a>
                  </>
                )}
              </div>

              {/* Clean 3-column key facts */}
              <div className="grid grid-cols-3 divide-x divide-slate-900/12 border-t border-slate-900/12 pt-6 max-w-lg">
                <div className="pr-4">
                  <p className="text-[11px] text-[#64748B]">{isKo ? '참여 대상' : 'Access'}</p>
                  <p className="text-sm font-bold text-[#0F172A] mt-0.5">
                    {isKo ? '100% 치과의사 전용' : 'Verified Only'}
                  </p>
                </div>
                <div className="px-4">
                  <p className="text-[11px] text-[#64748B]">{isKo ? '업로드 · 구독' : 'Fees'}</p>
                  <p className="text-sm font-bold text-[#0F172A] mt-0.5">
                    {isKo ? '0 RAB · 월정액 없음' : '0 RAB · No Sub'}
                  </p>
                </div>
                <div className="pl-4">
                  <p className="text-[11px] text-[#64748B]">{isKo ? '장비 지원' : 'Equipment'}</p>
                  <p className="text-sm font-bold text-[#0F172A] mt-0.5">
                    {isKo ? 'AI 안경 무료 임대' : 'AI Glasses Rental'}
                  </p>
                </div>
              </div>
            </div>

            {/* Right: Gallery Matted Photography Frame */}
            <div className="lg:col-span-5 space-y-3">
              <div className="bg-white p-2.5 rounded-2xl border border-slate-900/10 shadow-[0_22px_52px_rgba(24,20,15,0.13)]">
                <div className="relative aspect-[16/11] w-full rounded-xl overflow-hidden bg-[#0F172A]">
                  <Image
                    src="/images/promo-ai-glasses.jpg"
                    alt={isKo ? '1인칭 치과 임상 촬영용 AI 스마트 안경' : 'AI smart glasses for POV dental recording'}
                    fill
                    priority
                    className="object-cover"
                    sizes="(max-width: 1024px) 100vw, 42vw"
                  />
                </div>
              </div>
              <div className="flex items-start justify-between gap-4 px-1">
                <p className="text-xs text-[#475569] leading-relaxed">
                  {isKo
                    ? '진료 시 1인칭 시점으로 자연스럽게 기록하는 AI 안경. 회원가입·업로드 10건(유료 5건 포함)·누적 30분 충족 시 무료 임대 대상입니다.'
                    : 'Hands-free POV recording with AI smart glasses. Eligible for free rental after 10+ uploads (5+ paid) and 30+ total minutes.'}
                </p>
                <a
                  href="/landing-v3.html#waitlist"
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap inline-flex items-center gap-0.5 shrink-0"
                >
                  <span>{isKo ? '임대 지원' : 'Apply'}</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          2. YOUTUBE VS RABTUBE — Revenue Reversal (Aligned with landing-v3)
      ================================================================ */}
      <section id="compare" className="editorial-sand border-b border-slate-900/10">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="max-w-2xl mb-10">
            <p className="inline-flex items-center gap-2 text-xs font-extrabold tracking-wide text-[#C81E1E] mb-3">
              <span className="w-5 h-[1.5px] bg-[#C81E1E]" aria-hidden="true" />
              {isKo ? '수익 구조의 역전' : 'Revenue Reversal'}
            </p>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#0F172A] tracking-[-0.03em] leading-[1.22]">
              {isKo ? (
                <>
                  유튜버가 10만 뷰 구걸해 벌 돈을,
                  <br />
                  당신은 치과의사 1,000명에게서 법니다.
                </>
              ) : (
                <>
                  Earn from 1,000 licensed peers what YouTubers chase 100,000 views for.
                </>
              )}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-5 ceramic-surface rounded-2xl p-7">
              <p className="text-xs font-bold text-[#475569]">
                {isKo ? '일반 YouTube 크리에이터 (1,000회 시청)' : 'Typical YouTube Creator (1,000 views)'}
              </p>
              <p className="text-4xl font-black text-slate-400 line-through decoration-[#C81E1E] mt-3 tabular-nums">
                ₩3,000
              </p>
              <div className="mt-5 h-2 rounded-full bg-slate-900/10 overflow-hidden">
                <div className="h-full w-[3%] rounded-full bg-[#C81E1E]" />
              </div>
              <p className="text-xs sm:text-sm text-[#475569] mt-3">
                {isKo ? (
                  <>
                    치과 수술·출혈 영상은 노란딱지로 <strong className="text-[#C81E1E]">₩0</strong>
                  </>
                ) : (
                  <>
                    Surgical dental videos are demonetized to <strong className="text-[#C81E1E]">₩0</strong>
                  </>
                )}
              </p>
            </div>

            <div className="md:col-span-7 bg-white/90 backdrop-blur-md border-[1.5px] border-teal-700/35 rounded-2xl p-7 shadow-[0_20px_48px_rgba(15,118,110,0.13)]">
              <p className="text-xs font-bold text-[#0F766E]">
                {isKo ? 'RabTube 치과의사 아티스트 (1,000회 · 70% 정산)' : 'RabTube Dentist Artist (1,000 views · 70% share)'}
              </p>
              <p className="text-4xl sm:text-5xl font-black text-[#0F766E] tracking-[-0.035em] mt-3 tabular-nums">
                ₩5,844,720
              </p>
              <div className="mt-5 h-2 rounded-full bg-slate-900/10 overflow-hidden">
                <div
                  className="h-full w-full rounded-full"
                  style={{ background: 'linear-gradient(135deg, #0F766E 0%, #0D9488 100%)' }}
                />
              </div>
              <p className="text-xs sm:text-sm text-[#334155] mt-3">
                {isKo ? (
                  <>
                    표준 100 RAB 케이스도 1,000회 = <strong className="text-[#0F172A]">₩1,948,240</strong> (유튜브 대비 최대{' '}
                    <strong className="text-[#0F766E]">1,950배</strong>)
                  </>
                ) : (
                  <>
                    Even a standard 100 RAB case yields <strong className="text-[#0F172A]">₩1,948,240</strong> per 1,000 views (up to{' '}
                    <strong className="text-[#0F766E]">1,950×</strong> YouTube)
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          3. 1-TAP REVENUE SIMULATOR (100% Aligned with landing-v3)
      ================================================================ */}
      <section id="calculator" className="editorial-celadon border-b border-slate-900/10">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="max-w-xl mb-8">
            <p className="inline-flex items-center gap-2 text-xs font-extrabold tracking-wide text-[#0F766E] mb-3">
              <span className="w-5 h-[1.5px] bg-[#0F766E]" aria-hidden="true" />
              {isKo ? '로열티 시뮬레이터' : 'Royalty Simulator'}
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-[-0.025em]">
              {isKo ? '버튼 한 번으로 확인하는 내 수술 작품의 연간 로열티' : 'Estimate your annual clinical royalty'}
            </h2>
          </div>

          {/* 1-Tap Presets */}
          <div className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-white/70 backdrop-blur-md border border-slate-900/10 shadow-sm mb-6">
            {([
              { key: 'light',  labelKo: '가볍게',      subKo: '4편 · 월 30회',   labelEn: 'Starter', subEn: '4 cases · 30/mo' },
              { key: 'pro',    labelKo: '본격 아티스트', subKo: '10편 · 월 80회',  labelEn: 'Artist',  subEn: '10 cases · 80/mo' },
              { key: 'master', labelKo: '글로벌 마스터', subKo: '20편 · 월 150회', labelEn: 'Master',  subEn: '20 cases · 150/mo' },
            ] as const).map((item) => {
              const active = preset === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => applyPreset(item.key)}
                  className={`py-3.5 px-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
                    active
                      ? 'text-white shadow-md'
                      : 'text-[#0F172A] hover:bg-white/80'
                  }`}
                  style={
                    active
                      ? { background: 'linear-gradient(135deg, #0F766E 0%, #0D9488 100%)' }
                      : undefined
                  }
                >
                  <div>{isKo ? item.labelKo : item.labelEn}</div>
                  <div className={`text-[11px] font-medium mt-0.5 ${active ? 'text-white/85' : 'text-[#64748B]'}`}>
                    {isKo ? item.subKo : item.subEn}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Readout */}
            <div className="lg:col-span-6 ceramic-surface rounded-2xl p-6 sm:p-7 space-y-4">
              <span
                className="inline-block px-3 py-1 rounded-full text-xs font-extrabold text-white tabular-nums"
                style={{ background: 'linear-gradient(135deg, #0F766E 0%, #0D9488 100%)' }}
              >
                {isKo ? `유튜브 대비 ${ytMult.toLocaleString()}배 수익` : `${ytMult.toLocaleString()}× YouTube RPM`}
              </span>
              <div>
                <p className="text-xs font-bold text-[#475569]">
                  {isKo ? 'RabTube 월 예상 정산 (업로더 70% · 출금 가능)' : 'Monthly Creator Earnings (70% Withdrawable)'}
                </p>
                <p className="text-4xl sm:text-5xl font-black text-[#0F172A] tracking-[-0.035em] mt-1 tabular-nums">
                  ₩{monthlyKrw.toLocaleString('ko-KR')}
                </p>
                <p className="text-sm sm:text-base font-extrabold text-[#0F766E] mt-1.5 tabular-nums">
                  {isKo ? `연간 ₩${annualKrw.toLocaleString('ko-KR')}` : `Annual ₩${annualKrw.toLocaleString('ko-KR')}`}
                  <span className="text-xs font-semibold text-[#64748B] ml-2">
                    ({monthlyRab.toLocaleString()} RAB · ≈ ${approxUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/mo)
                  </span>
                </p>
              </div>
              <div className="border-t border-slate-900/10 pt-4 text-xs sm:text-sm text-[#475569] space-y-1">
                <p>
                  {isKo ? '월 총 조회수 ' : 'Monthly views: '}
                  <strong className="text-[#0F172A] tabular-nums">{totalViews.toLocaleString()}회</strong>
                  {' · '}
                  {isKo ? '유튜브 예상: ' : 'YouTube est.: '}
                  <strong className="text-[#C81E1E] line-through tabular-nums">₩{ytKrw.toLocaleString()}</strong>
                </p>
                <p>
                  {isKo ? (
                    <>
                      업로드 수수료 <strong className="text-[#0F172A]">0 RAB 무료</strong> · 충전 할인 0% 정가
                    </>
                  ) : (
                    <>
                      Upload fee <strong className="text-[#0F172A]">0 RAB Free</strong> · 0% top-up discount
                    </>
                  )}
                </p>
              </div>
            </div>

            {/* Sliders */}
            <div className="lg:col-span-6 ceramic-surface rounded-2xl p-6 sm:p-7 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-uploads" className="font-semibold text-[#334155]">
                    {isKo ? '보유 영상 수' : 'Uploaded Cases'}
                  </label>
                  <span className="font-bold text-[#0F172A] tabular-nums">{uploads}편</span>
                </div>
                <input
                  id="calc-uploads"
                  type="range"
                  min={1}
                  max={30}
                  value={uploads}
                  onChange={(e) => { setPreset(null); setUploads(Number(e.target.value)); }}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-views" className="font-semibold text-[#334155]">
                    {isKo ? '편당 월 조회수' : 'Monthly Views per Case'}
                  </label>
                  <span className="font-bold text-[#0F172A] tabular-nums">{views}회</span>
                </div>
                <input
                  id="calc-views"
                  type="range"
                  min={10}
                  max={300}
                  step={10}
                  value={views}
                  onChange={(e) => { setPreset(null); setViews(Number(e.target.value)); }}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="calc-price" className="font-semibold text-[#334155]">
                    {isKo ? '시청 단가 (최소 10 RAB)' : 'Price per View (Min 10 RAB)'}
                  </label>
                  <span className="font-bold text-[#0F172A] tabular-nums">{casePrice.toLocaleString()} RAB</span>
                </div>
                <input
                  id="calc-price"
                  type="range"
                  min={10}
                  max={1000}
                  step={10}
                  value={casePrice}
                  onChange={(e) => { setPreset(null); setCasePrice(Number(e.target.value)); }}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          4. ZERO EXCUSES WORKFLOW & TRUST STANDARDS
      ================================================================ */}
      <section id="policy" className="editorial-linen border-b border-slate-900/10">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div>
                <p className="inline-flex items-center gap-2 text-xs font-extrabold tracking-wide text-[#8B6331] mb-3">
                  <span className="w-5 h-[1.5px] bg-[#8B6331]" aria-hidden="true" />
                  {isKo ? '편집과 보안의 해답' : 'Workflow & Security'}
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-[-0.025em] leading-[1.25]">
                  {isKo ? (
                    <>
                      편집할 시간 없다, 유출이 걱정된다 —
                      <br />
                      <span className="text-[#0F766E]">핑계는 모두 없앴습니다.</span>
                    </>
                  ) : (
                    <>
                      Built for effortless clinical capture and{' '}
                      <span className="text-[#0F766E]">zero-leak security.</span>
                    </>
                  )}
                </h2>
              </div>

              <div className="ceramic-surface rounded-2xl divide-y divide-slate-900/10 px-6">
                {principles.map((p) => {
                  const Icon = p.icon;
                  return (
                    <div key={p.title} className="py-5 flex items-start gap-4">
                      <Icon size={20} className="text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="space-y-1.5">
                        <h3 className="text-sm sm:text-base font-bold text-[#0F172A]">{p.title}</h3>
                        <p className="text-xs sm:text-sm text-[#475569] leading-[1.65]">{p.body}</p>
                        {p.link && (
                          <a
                            href={p.link.href}
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#0F766E] hover:underline pt-0.5"
                          >
                            <span>{p.link.label}</span>
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="bg-white p-2.5 rounded-2xl border border-slate-900/10 shadow-[0_22px_52px_rgba(24,20,15,0.12)]">
                <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden">
                  <Image
                    src="/images/promo-computer-cases.jpg"
                    alt={isKo ? '진료실 임상 영상 정리' : 'Organizing clinical videos in studio'}
                    fill
                    className="object-cover"
                    sizes="(max-width: 1024px) 100vw, 40vw"
                  />
                </div>
                <div className="flex items-center justify-between px-2 pt-2.5 pb-1 text-xs font-semibold text-[#475569]">
                  <span>{isKo ? '컴퓨터 속 임상 영상 · 3분 완성' : 'Existing clinical cases · 3 min'}</span>
                  <span className="text-[#0F766E] font-extrabold">{isKo ? '온디바이스 $0' : 'On-device $0'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          5. FAQ — Updated Policies + Closing CTA
      ================================================================ */}
      <section id="faq" className="editorial-ivory">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-4 space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-[-0.025em]">
                {isKo ? '자주 묻는 질문' : 'Frequently asked questions'}
              </h2>
              <p className="text-sm text-[#475569] leading-relaxed">
                {isKo
                  ? '업로드, 70% 수익 정산, 온디바이스 얼굴 블러, AI 안경 무료 임대 기준을 확인하세요.'
                  : 'Key policies on uploads, 70% creator settlement, on-device blur, and AI glasses rental.'}
              </p>
            </div>

            <div className="lg:col-span-8 ceramic-surface rounded-2xl divide-y divide-slate-900/10 px-6">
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
                      <span className="text-[15px] font-semibold text-[#0F172A] group-hover:text-teal-700 transition-colors">
                        {faq.q}
                      </span>
                      <ChevronDown
                        size={17}
                        aria-hidden="true"
                        className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#0F172A]' : ''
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

          {/* Closing Action Bar */}
          <div className="mt-16 pt-10 border-t border-slate-900/12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-extrabold text-[#0F172A]">
                {isKo ? '1세대 아티스트로 로열티를 시작하세요' : 'Start earning as a 1st-generation clinical artist'}
              </h3>
              <p className="text-sm text-[#475569] mt-0.5">
                {isKo
                  ? '면허 인증 후 월정액·업로드 수수료 없이 바로 시작할 수 있습니다.'
                  : 'Verify your license once and start uploading with zero subscriptions or upload fees.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {user ? (
                <>
                  <Link href="/upload" className="btn-primary !px-5 !py-2.5">
                    {isKo ? '동영상 업로드' : 'Upload Video'}
                  </Link>
                  <Link href="/my" className="btn-secondary !px-5 !py-2.5">
                    {isKo ? '크리에이터 스튜디오' : 'Creator Studio'}
                  </Link>
                </>
              ) : (
                <>
                  <Link href="/auth/register" className="btn-primary !px-5 !py-2.5">
                    {isKo ? '무료 회원가입' : 'Sign Up Free'}
                  </Link>
                  <a href="/landing-v3.html#waitlist" className="btn-secondary !px-5 !py-2.5">
                    {isKo ? 'AI 안경 무료 임대 지원' : 'Apply for AI Glasses'}
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
