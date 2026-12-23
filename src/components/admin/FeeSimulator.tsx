'use client';

import React, { useState } from 'react';
import { Calculator, TrendingUp, ArrowRight } from 'lucide-react';
import { calculateKrwSettlement, formatKrw } from '@/lib/settlementService';

export default function FeeSimulator() {
  const [uploadCount, setUploadCount] = useState(5);
  const [buyersPerCase, setBuyersPerCase] = useState(20);
  const [priceKrw, setPriceKrw] = useState(22000);
  const [pgFeePct, setPgFeePct] = useState(3.3);

  const totalBuyers = uploadCount * buyersPerCase;
  const perOrder = calculateKrwSettlement(priceKrw, pgFeePct / 100, 'business_invoice');
  const totalGrossKrw = perOrder.grossKrw * totalBuyers;
  const totalVatKrw = perOrder.vatKrw * totalBuyers;
  const totalPgFeeKrw = perOrder.pgFeeKrw * totalBuyers;
  const totalNetSalesKrw = perOrder.netSalesKrw * totalBuyers;
  const creatorTotalKrw = perOrder.creatorGrossKrw * totalBuyers;
  const platformTotalKrw = perOrder.platformFeeKrw * totalBuyers;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* 입력부 */}
      <div className="bg-white border-2 border-[#94A3B8] shadow-[0_2px_6px_rgba(11,31,58,0.05)] rounded-2xl p-6">
        <h3 className="text-base font-extrabold text-[#0B1F3A] mb-6 flex items-center gap-2">
          <Calculator size={18} className="text-teal-700" />
          원화(KRW) 70:30 정산 시뮬레이터
        </h3>

        <div className="space-y-5">
          <div>
            <label className="flex justify-between text-sm font-bold text-[#334155] mb-2">
              <span>유료 임상 영상 수 (건)</span>
              <span className="text-teal-700 tabular-nums">{uploadCount.toLocaleString()}건</span>
            </label>
            <input
              type="range"
              min="1"
              max="50"
              value={uploadCount}
              onChange={(e) => setUploadCount(Number(e.target.value))}
              className="w-full accent-teal-600"
            />
          </div>

          <div>
            <label className="flex justify-between text-sm font-bold text-[#334155] mb-2">
              <span>영상당 월 유료 구매자 수 (명/건)</span>
              <span className="text-teal-700 tabular-nums">{buyersPerCase.toLocaleString()}명</span>
            </label>
            <input
              type="range"
              min="1"
              max="200"
              step="1"
              value={buyersPerCase}
              onChange={(e) => setBuyersPerCase(Number(e.target.value))}
              className="w-full accent-teal-600"
            />
          </div>

          <div>
            <label className="flex justify-between text-sm font-bold text-[#334155] mb-2">
              <span>건당 시청 단가 (VAT 포함)</span>
              <span className="text-teal-700 tabular-nums">{formatKrw(priceKrw)}</span>
            </label>
            <input
              type="range"
              min="1000"
              max="100000"
              step="1000"
              value={priceKrw}
              onChange={(e) => setPriceKrw(Number(e.target.value))}
              className="w-full accent-teal-600"
            />
          </div>

          <div className="pt-4 border-t-2 border-[#CBD5E1]">
            <label className="flex justify-between text-sm font-bold text-[#334155] mb-2">
              <span>국내 PG 수수료율 (%)</span>
              <span className="text-slate-700 tabular-nums">{pgFeePct.toFixed(1)}%</span>
            </label>
            <input
              type="range"
              min="2.0"
              max="5.0"
              step="0.1"
              value={pgFeePct}
              onChange={(e) => setPgFeePct(Number(e.target.value))}
              className="w-full accent-teal-600"
            />
          </div>
        </div>
      </div>

      {/* 출력부 */}
      <div className="space-y-6">
        <div className="bg-white border-2 border-[#0B1F3A] shadow-[0_2px_8px_rgba(11,31,58,0.08)] rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4 pb-3 border-b-2 border-[#CBD5E1]">
            <h3 className="text-base font-extrabold text-[#0B1F3A] flex items-center gap-2">
              <TrendingUp size={18} className="text-teal-700" />
              순매출 및 운영자(30%) 산출
            </h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-[#EEF3F8] text-[#0B1F3A]">
              총 {totalBuyers.toLocaleString()}건 결제
            </span>
          </div>
          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between items-center py-1">
              <span className="text-[#516178]">총 결제 매출 (VAT 포함)</span>
              <span className="font-bold text-[#0B1F3A] tabular-nums">{formatKrw(totalGrossKrw)}</span>
            </div>
            <div className="flex justify-between items-center py-1">
              <span className="text-[#516178]">부가가치세 (10%)</span>
              <span className="font-bold text-slate-500 tabular-nums">-{formatKrw(totalVatKrw)}</span>
            </div>
            <div className="flex justify-between items-center py-1">
              <span className="text-[#516178]">PG 결제 수수료 ({pgFeePct.toFixed(1)}%)</span>
              <span className="font-bold text-slate-500 tabular-nums">-{formatKrw(totalPgFeeKrw)}</span>
            </div>
            <div className="flex justify-between items-center py-1 border-b border-[#CBD5E1] pb-3">
              <span className="font-bold text-[#0B1F3A]">순매출 (배분 모수)</span>
              <span className="font-extrabold text-[#0B1F3A] tabular-nums">{formatKrw(totalNetSalesKrw)}</span>
            </div>
            <div className="flex justify-between items-center pt-2">
              <span className="font-extrabold text-[#0B1F3A]">운영자 수수료 수익 (30%)</span>
              <span className="text-lg font-extrabold text-teal-700 tabular-nums">
                +{formatKrw(platformTotalKrw)}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white border-2 border-[#94A3B8] shadow-[0_2px_6px_rgba(11,31,58,0.05)] rounded-2xl p-6">
          <h3 className="text-sm font-extrabold text-[#0B1F3A] mb-4 flex items-center gap-2">
            <ArrowRight size={16} className="text-teal-700" />
            크리에이터 정산 수익 (순매출 70%)
          </h3>
          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between items-center py-1">
              <span className="text-[#516178]">1건 결제당 크리에이터 정산</span>
              <span className="font-bold text-teal-700 tabular-nums">+{formatKrw(perOrder.creatorGrossKrw)}</span>
            </div>
            <div className="flex justify-between items-center pt-3 mt-1 border-t-2 border-[#CBD5E1]">
              <span className="font-extrabold text-[#0B1F3A]">월 예상 원화 정산액 (세전)</span>
              <span className="font-extrabold text-teal-700 text-lg tabular-nums">
                +{formatKrw(creatorTotalKrw)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
