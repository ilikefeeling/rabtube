'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { signInWithCustomToken } from 'firebase/auth';
import { AlertCircle } from 'lucide-react';
import { auth, db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';

function SuccessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const legacyToken = searchParams.get('token');
  const [error, setError] = useState('');

  useEffect(() => {
    const completeLogin = async () => {
      try {
        let token: string = legacyToken ?? '';
        if (!token) {
          const res = await fetch('/api/auth/kakao/token', {
            method: 'POST',
            credentials: 'same-origin',
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.token) {
            throw new Error(data.error || '인증 토큰이 없습니다. 다시 시도해 주세요.');
          }
          token = String(data.token);
        }

        const userCredential = await signInWithCustomToken(auth, token);
        const user = userCredential.user;

        const docRef = doc(db, 'users', user.uid);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          const status = docSnap.data().status;
          if (status === 'approved') {
            router.replace('/');
          } else {
            router.replace('/dashboard/verify');
          }
        } else {
          router.replace('/dashboard/verify');
        }
      } catch (err: any) {
        console.error('Custom token sign in failed:', err);
        setError(err?.message || '카카오 로그인 연동에 실패했습니다.');
        setTimeout(() => router.replace('/auth/login'), 2000);
      }
    };

    completeLogin();
  }, [legacyToken, router]);

  return (
    <div className="min-h-screen bg-[#EDF2F7] flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white rounded-2xl border-2 border-[#94A3B8] shadow-[0_2px_8px_rgba(11,31,58,0.06)] p-8 text-center space-y-4">
        {!error ? (
          <>
            <div className="w-10 h-10 border-[3px] border-teal-700 border-t-transparent rounded-full animate-spin mx-auto" />
            <div className="space-y-1">
              <h1 className="text-lg font-extrabold text-[#0B1F3A]">카카오 로그인 처리 중…</h1>
              <p className="text-xs text-[#516178]">잠시만 기다려 주세요.</p>
            </div>
          </>
        ) : (
          <>
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <AlertCircle size={24} aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-extrabold text-[#0B1F3A]">로그인 실패</h1>
              <p className="text-xs text-[#516178]">{error}</p>
            </div>
            <Link
              href="/auth/login"
              className="inline-block w-full py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs font-bold transition-colors"
            >
              로그인 화면으로 돌아가기
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function KakaoSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#EDF2F7] flex items-center justify-center px-4">
          <div className="w-10 h-10 border-[3px] border-teal-700 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <SuccessContent />
    </Suspense>
  );
}
