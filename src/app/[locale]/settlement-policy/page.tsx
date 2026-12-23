import Link from 'next/link';
import { calculateKrwSettlement, formatKrw } from '@/lib/settlementService';

export default function SettlementPolicyPage({ params }: { params: { locale: string } }) {
  const locale = params?.locale === 'en' ? 'en' : 'ko';
  const isEn = locale === 'en';
  const sample = calculateKrwSettlement(22000, 0.033, 'business_invoice');
  const samplePersonal = calculateKrwSettlement(22000, 0.033, 'personal_3_3');

  return (
    <main className="min-h-screen bg-[#F4F0E8] py-12 px-5">
      <article className="max-w-3xl mx-auto bg-white border border-slate-900/10 rounded-3xl p-8 sm:p-10 shadow-sm space-y-6 text-slate-700 leading-relaxed">
        <div>
          <Link href={`/${locale}`} className="text-xs font-semibold text-teal-700 hover:underline">
            &larr; {isEn ? 'Back to RabTube' : 'RabTube 홈으로'}
          </Link>
          <h1 className="text-2xl font-black text-[#0F172A] mt-3">
            {isEn ? 'KRW Direct Payment & 70:30 Settlement Policy' : '원화 직접결제 및 70:30 정산 정책'}
          </h1>
          <p className="text-xs text-slate-400 mt-1">최종 개정일: 2026-12-24</p>
        </div>

        <section className="space-y-2">
          <h2 className="text-base font-extrabold text-[#0F172A]">1. 원화(KRW) 건당 직접결제 원칙</h2>
          <p className="text-sm">
            RabTube는 선불 포인트·토큰·가상자산을 발행하거나 보관하지 않으며, 월 구독 상품 없이
            필요한 임상 영상 및 치과 기자재를 원화(KRW)로 건당 직접 결제하는 투명한 구조를 운영합니다.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-extrabold text-[#0F172A]">2. 크리에이터 70% : 운영자 30% 정산 산식</h2>
          <p className="text-sm">
            유료 임상 영상 판매로 발생한 총 결제금액(VAT 포함)에서 부가가치세(10%)와 PG 결제대행 수수료(약 3.3%)를
            차감한 <strong>순매출을 기준으로 크리에이터 70%, 플랫폼 운영자 30%</strong>로 배분합니다.
          </p>
          <div className="rounded-2xl bg-[#FBF8F3] border border-slate-900/10 p-4 text-xs space-y-1.5 tabular-nums">
            <p className="font-bold text-[#0F172A]">정산 산식 예시 (단가 {formatKrw(sample.grossKrw)}, VAT 포함)</p>
            <p>• 부가세(10%): −{formatKrw(sample.vatKrw)} / PG 수수료(3.3%): −{formatKrw(sample.pgFeeKrw)}</p>
            <p>• <strong>순매출: {formatKrw(sample.netSalesKrw)}</strong></p>
            <p>• <strong className="text-teal-700">크리에이터 정산액(70%): {formatKrw(sample.creatorGrossKrw)}</strong> · 운영자 수수료(30%): {formatKrw(sample.platformFeeKrw)}</p>
            <p className="text-slate-500">
              * 개인(미사업자) 정산 시 3.3% 원천징수(−{formatKrw(samplePersonal.withholdingTaxKrw)}) 후 실지급액 {formatKrw(samplePersonal.creatorPayoutKrw)}
            </p>
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-extrabold text-[#0F172A]">3. 세무 처리 및 지급 기준</h2>
          <ul className="text-sm list-disc pl-5 space-y-1">
            <li><strong>사업자(개원의·법인)</strong>: 세금계산서 발행을 통해 정산액 전액을 지정 계좌로 지급합니다.</li>
            <li><strong>개인(미사업자·봉직의)</strong>: 관련 세법에 따라 사업소득세·지방소득세 합계 3.3%를 원천징수 후 지급합니다.</li>
            <li>최소 정산 신청 금액은 ₩10,000 이상이며, 영업일 기준 정산 검토 후 등록된 본인 명의 계좌로 송금합니다.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-extrabold text-[#0F172A]">4. 디지털 콘텐츠 청약철회(환불) 제한</h2>
          <p className="text-sm">
            전자상거래 등에서의 소비자보호에 관한 법률 제17조에 따라, 유료 임상 영상은 결제 후
            <strong>열람(재생)을 개시한 이후에는 청약철회 및 환불이 제한</strong>됩니다.
            미열람 상태의 결제 건은 결제일로부터 7일 이내 고객센터(support@rabtube.com)를 통해 전액 환불을 요청할 수 있습니다.
          </p>
        </section>
      </article>
    </main>
  );
}

