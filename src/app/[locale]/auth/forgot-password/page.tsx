'use client';

import { useState } from 'react';
import Link from 'next/link';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { AlertCircle, CheckCircle, ArrowLeft } from 'lucide-react';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleResetPassword = async () => {
    if (!email) {
      setError('이메일을 입력해 주세요');
      return;
    }
    setLoading(true);
    setError('');
    setSuccess(false);
    try {
      await sendPasswordResetEmail(auth, email);
      setSuccess(true);
    } catch (e: any) {
      const msg: Record<string, string> = {
        'auth/invalid-email': '유효하지 않은 이메일 형식입니다',
        'auth/user-not-found': '등록되지 않은 이메일입니다',
      };
      setError(msg[e.code] ?? '비밀번호 재설정 메일 전송 중 오류가 발생했습니다');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#EDF2F7] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between text-xs font-semibold text-[#516178]">
          <Link
            href="/auth/login"
            className="inline-flex items-center gap-1.5 hover:text-[#0B1F3A] transition-colors"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>로그인으로 돌아가기</span>
          </Link>
        </div>

        <div className="bg-white rounded-2xl border-2 border-[#94A3B8] shadow-[0_2px_8px_rgba(11,31,58,0.06)] p-7 sm:p-8">
          <h1 className="text-xl font-extrabold text-[#0B1F3A] mb-1.5">비밀번호 찾기</h1>
          <p className="text-xs text-[#516178] mb-5">
            가입하신 이메일로 비밀번호 재설정 링크를 보내드립니다.
          </p>

          <div className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-[#334155] block mb-1.5">이메일</label>
              <input
                type="email"
                className="input-field"
                placeholder="doctor@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleResetPassword()}
                disabled={loading || success}
              />
            </div>

            {error && (
              <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-700 text-xs p-3 rounded-xl font-medium">
                <AlertCircle size={14} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="flex items-start gap-2 bg-teal-50 border border-teal-200 text-teal-800 text-xs p-3 rounded-xl leading-relaxed">
                <CheckCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-bold">이메일 전송 완료</p>
                  <p className="text-[11px] text-teal-700 mt-0.5">
                    입력하신 메일함으로 재설정 링크가 발송되었습니다.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleResetPassword}
              disabled={loading || success}
              className="btn-primary w-full py-2.5"
            >
              {loading ? '전송 중…' : '비밀번호 재설정 메일 전송'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
