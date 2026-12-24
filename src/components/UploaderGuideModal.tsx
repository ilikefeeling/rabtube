'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import {
  X,
  CheckCircle2,
  ArrowRight,
  Clock,
  MessageCircle,
  ShieldCheck,
  Upload,
  LayoutDashboard,
} from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useAuth } from '@/lib/AuthContext';
import { getMyCases } from '@/lib/firebaseService';

type StepStatus = 'done' | 'pending' | 'current' | 'upcoming';

export default function UploaderGuideModal() {
  const { isUploaderGuideOpen, setIsUploaderGuideOpen } = useUIStore();
  const { user, profile } = useAuth();
  const router = useRouter();
  const locale = useLocale();
  const isEn = locale === 'en';
  const [uploadedCount, setUploadedCount] = useState<number>(0);

  useEffect(() => {
    if (!isUploaderGuideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsUploaderGuideOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isUploaderGuideOpen, setIsUploaderGuideOpen]);

  useEffect(() => {
    if (!isUploaderGuideOpen || !user) return;
    let active = true;
    getMyCases(user.uid)
      .then((list) => {
        if (active) setUploadedCount(list.length);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isUploaderGuideOpen, user]);

  if (!isUploaderGuideOpen) return null;

  const isSignedUp = Boolean(user);
  const isVerified = profile?.status === 'approved' || profile?.role === 'admin';
  const isVerifyPending = profile?.status === 'pending';
  const hasUploaded = uploadedCount > 0;

  const step1Status: StepStatus = isSignedUp ? 'done' : 'current';
  const step2Status: StepStatus = isVerified
    ? 'done'
    : isVerifyPending
    ? 'pending'
    : isSignedUp
    ? 'current'
    : 'upcoming';
  const step3Status: StepStatus = hasUploaded
    ? 'done'
    : isVerified
    ? 'current'
    : 'upcoming';
  const step4Status: StepStatus = hasUploaded ? 'current' : 'upcoming';

  const steps = isEn
    ? [
        {
          num: '1',
          title: 'Sign In with Kakao',
          desc: 'Start in 3 seconds with your Kakao account.',
          href: isSignedUp ? `/${locale}/my` : `/${locale}/auth/login`,
          status: step1Status,
          icon: MessageCircle,
          actionLabel: isSignedUp ? 'Completed' : 'Sign In',
        },
        {
          num: '2',
          title: 'Dental License Verification',
          desc: 'Submit clinic details and license scan. Copies are automatically purged upon approval.',
          href: !isSignedUp ? `/${locale}/auth/login` : isVerified ? `/${locale}/my` : `/${locale}/dashboard/verify`,
          status: step2Status,
          icon: ShieldCheck,
          actionLabel: isVerified ? 'Verified' : isVerifyPending ? 'Pending Review' : 'Verify Now',
        },
        {
          num: '3',
          title: 'Built-in Editor & Video Upload',
          desc: 'Edit with on-device AI face blur and noise-reduced voiceover, then set your price from ₩1,000 KRW.',
          href: !isSignedUp ? `/${locale}/auth/login` : `/${locale}/upload`,
          status: step3Status,
          icon: Upload,
          actionLabel: hasUploaded ? `${uploadedCount} Uploaded` : 'Upload',
        },
        {
          num: '4',
          title: '70% Net-Sales KRW Settlement',
          desc: 'Receive 70% of net sales (after VAT & PG fee) in KRW whenever verified dentists unlock your case.',
          href: !isSignedUp ? `/${locale}/auth/login` : `/${locale}/settlements`,
          status: step4Status,
          icon: LayoutDashboard,
          actionLabel: 'Settlements',
        },
      ]
    : [
        {
          num: '1',
          title: '카카오 회원가입',
          desc: '카카오 계정으로 3초 만에 간편 가입합니다.',
          href: isSignedUp ? `/${locale}/my` : `/${locale}/auth/login`,
          status: step1Status,
          icon: MessageCircle,
          actionLabel: isSignedUp ? '가입 완료' : '가입하기',
        },
        {
          num: '2',
          title: '치과의사 면허 인증',
          desc: '병원 정보·면허증 제출 후 정회원 승인되며, 승인 완료 즉시 면허증 사본은 자동 파기됩니다.',
          href: !isSignedUp ? `/${locale}/auth/login` : isVerified ? `/${locale}/my` : `/${locale}/dashboard/verify`,
          status: step2Status,
          icon: ShieldCheck,
          actionLabel: isVerified ? '인증 완료' : isVerifyPending ? '승인 대기 중' : '인증하기',
        },
        {
          num: '3',
          title: '내장 편집기 · 임상 영상 업로드',
          desc: '브라우저 내장 수술 편집기(AI 얼굴 블러·컷편집·음성 더빙)와 모바일 빠른 전송으로 올리고, 최소 ₩1,000부터 원화 시청 단가를 설정합니다.',
          href: !isSignedUp ? `/${locale}/auth/login` : `/${locale}/upload`,
          status: step3Status,
          icon: Upload,
          actionLabel: hasUploaded ? `${uploadedCount}건 등록됨` : '업로드',
        },
        {
          num: '4',
          title: '순매출 70% 원화 정산 · AI 안경 확인',
          desc: '동료 결제 시 부가세·PG 수수료 제외 순매출의 70%가 원화(KRW)로 정산됩니다.',
          href: !isSignedUp ? `/${locale}/auth/login` : `/${locale}/settlements`,
          status: step4Status,
          icon: LayoutDashboard,
          actionLabel: '정산 관리',
        },
      ];

  const handleStepClick = (href: string) => {
    setIsUploaderGuideOpen(false);
    router.push(href);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0B1F3A]/50 backdrop-blur-[2px] p-4 overscroll-contain"
      onClick={() => setIsUploaderGuideOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-labelledby="uploader-guide-title"
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl border-2 border-[#94A3B8] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b-2 border-[#CBD5E1] flex items-center justify-between gap-3">
          <div>
            <h2
              id="uploader-guide-title"
              className="text-base sm:text-lg font-extrabold text-[#0B1F3A] tracking-[-0.02em]"
            >
              {isEn ? 'Creator Quick-Start Guide' : '업로더 빠른 시작 가이드'}
            </h2>
            <p className="text-xs text-[#516178] mt-0.5">
              {isEn
                ? 'Click any step below to jump directly to that page.'
                : '원하는 단계를 클릭하면 해당 페이지로 바로 이동합니다.'}
            </p>
          </div>
          <button
            type="button"
            aria-label="가이드 닫기"
            onClick={() => setIsUploaderGuideOpen(false)}
            className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-slate-500 hover:text-[#0B1F3A] hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* 4 Clickable Steps */}
        <div className="p-5 bg-[#EDF2F7] space-y-2.5">
          {steps.map((s) => {
            const Icon = s.icon;
            const isCurrent = s.status === 'current';
            const isDone = s.status === 'done';
            const isPending = s.status === 'pending';

            return (
              <button
                key={s.num}
                type="button"
                onClick={() => handleStepClick(s.href)}
                className={`w-full text-left p-4 rounded-xl bg-white border-2 transition-colors flex items-center gap-3.5 cursor-pointer group ${
                  isCurrent
                    ? 'border-[#0B1F3A] shadow-[0_2px_8px_rgba(11,31,58,0.10)]'
                    : 'border-[#94A3B8] hover:border-[#0B1F3A]'
                }`}
              >
                {/* Step Number / Check Indicator */}
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 font-extrabold text-sm ${
                    isDone
                      ? 'bg-teal-50 text-teal-700 border border-teal-300'
                      : isCurrent
                      ? 'bg-[#0B1F3A] text-white'
                      : 'bg-[#F1F5F9] text-[#516178] border border-[#CBD5E1]'
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2 size={18} aria-hidden="true" />
                  ) : isPending ? (
                    <Clock size={17} aria-hidden="true" />
                  ) : (
                    <span>{s.num}</span>
                  )}
                </div>

                {/* Title & 1-Line Description */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Icon
                      size={14}
                      className={isCurrent ? 'text-teal-700' : 'text-slate-400'}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-bold text-[#0B1F3A] truncate">
                      {s.title}
                    </span>
                  </div>
                  <p className="text-xs text-[#516178] mt-0.5 leading-snug">{s.desc}</p>
                </div>

                {/* Right Action Label */}
                <div className="shrink-0 flex items-center gap-1 text-xs font-bold">
                  <span
                    className={
                      isDone
                        ? 'text-teal-700'
                        : isPending
                        ? 'text-amber-700'
                        : isCurrent
                        ? 'text-[#0B1F3A]'
                        : 'text-[#516178] group-hover:text-[#0B1F3A]'
                    }
                  >
                    {s.actionLabel}
                  </span>
                  <ArrowRight
                    size={14}
                    aria-hidden="true"
                    className="text-slate-400 group-hover:text-[#0B1F3A] group-hover:translate-x-0.5 transition-transform"
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Quiet Footer Note */}
        <div className="px-6 py-3.5 bg-white border-t-2 border-[#CBD5E1] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11.5px] text-[#516178]">
          <span>
            {isEn
              ? 'Free AI Glasses Rental: Sign up · 10+ uploads (5+ paid) · 30+ total minutes'
              : 'AI 안경 무료 임대: 회원가입 · 업로드 10건(유료 5건 이상) · 영상 시간 30분 이상'}
          </span>
          <button
            type="button"
            onClick={() => setIsUploaderGuideOpen(false)}
            className="text-xs font-semibold text-[#0B1F3A] hover:underline self-end sm:self-auto cursor-pointer"
          >
            {isEn ? 'Close' : '닫기'}
          </button>
        </div>
      </div>
    </div>
  );
}
