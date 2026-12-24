import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function RegisterPage({
  params,
}: {
  params: { locale: string };
}) {
  const locale = params?.locale === 'en' ? 'en' : 'ko';
  // 이메일 회원가입 폼이 제거되고 카카오 간편가입으로 통일되어 로그인 페이지로 리다이렉트합니다.
  redirect(`/${locale}/auth/login`);
}
