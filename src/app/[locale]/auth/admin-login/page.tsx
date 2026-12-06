'use client';

import { useState } from 'react';
import Link from 'next/link';
import { signInWithCustomToken } from 'firebase/auth';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { auth } from '@/lib/firebase';
import { useRouter } from 'next/navigation';

export default function AdminLoginPage() {
  const [passkey, setPasskey] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passkey.trim()) return;

    setLoading(true);
    try {
      const res = await fetch('/api/auth/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passkey }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to login');

      await signInWithCustomToken(auth, data.token);
      router.push('/admin/users');
    } catch (error: any) {
      alert(error.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#EDF2F7] flex items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4">
        <div className="flex items-center justify-between text-xs font-semibold text-[#516178]">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 hover:text-[#0B1F3A] transition-colors"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>서비스 홈으로</span>
          </Link>
        </div>

        <form
          onSubmit={handleLogin}
          className="bg-white rounded-2xl border-2 border-[#94A3B8] shadow-[0_2px_8px_rgba(11,31,58,0.06)] p-7 sm:p-8 space-y-5"
        >
          <div className="text-center space-y-1.5">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3A] text-white flex items-center justify-center mx-auto">
              <ShieldCheck size={22} aria-hidden="true" />
            </div>
            <h1 className="text-xl font-extrabold text-[#0B1F3A]">RabTube 관리자 접속</h1>
            <p className="text-xs text-[#516178]">최고관리자 전용 인증 화면입니다.</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#334155] mb-1.5">
                관리자 Passkey
              </label>
              <input
                type="password"
                value={passkey}
                onChange={(e) => setPasskey(e.target.value)}
                placeholder="Passkey를 입력하세요"
                className="input-field py-2.5"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#0B1F3A] hover:bg-[#132E52] text-white font-bold py-3 rounded-xl transition-colors disabled:opacity-50 cursor-pointer text-sm"
            >
              {loading ? '인증 중…' : '로그인'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
