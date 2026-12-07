'use client';

import React, { useState } from 'react';
import { Calculator, TrendingUp, ArrowRight } from 'lucide-react';

export default function FeeSimulator() {
  const [uploadCount, setUploadCount] = useState(10);
  const [viewCount, setViewCount] = useState(100);
  const [viewPrice, setViewPrice] = useState(180);
  const [uploadReward, setUploadReward] = useState(25);
  const [uploadCharge, setUploadCharge] = useState(0);
  const [feeRate, setFeeRate] = useState(30);

  // 크리에이터 관점 (부동소수점 오차 방지를 위해 정수 퍼센트 연산 사용)
  const grossViewRab = uploadCount * viewCount * viewPrice;
  const platformViewRevenue = Math.round((grossViewRab * feeRate) / 100);
  const creatorViewRevenue = grossViewRab - platformViewRevenue;
  const creatorTotalNet = uploadReward - uploadCharge + creatorViewRevenue;

  // 플랫폼 관점
  const platformTotalNet = uploadCharge - uploadReward + platformViewRevenue;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* 입력부 */}
      <div className="bg-white border-2 border-[#94A3B8] shadow-[0_2px_6px_rgba(11,31,58,0.05)] rounded-2xl p-6">
        <h3 className="text-base font-extrabold text-[#0B1F3A] mb-6 flex items-center gap-2">
          <Calculator size={18} className="text-teal-700" />
          시뮬레이션 변수 설정
        </h3>

        <div className="space-y-5">
          <div>
            <label className="flex justify-between text-sm font-bold text-[#334155] mb-2">
              <span>월 업로드 수 (건)</span>
              <span className="text-teal-700 tabular-nums">{uploadCount.toLocaleString()}건</span>
            </label>
            <input
              type="range"
              min="1"
              max="100"
              value={uploadCount}
              onChange={(e) => setUploadCount(Number(e.target.value))}
              className="w-full accent-teal-600"
            />
          </div>

          <div>
            <label className="flex justify-between text-sm font-bold text-[#334155] mb-2">
              <span>월평균 시청수 (회/건)</span>
              <span className="text-teal-700 tabular-nums">{viewCount.toLocaleString()}회</span>
            </label>
            <input
              type="range"
              min="10"
              max="1000"
              step="10"
              value={viewCount}
              onChange={(e) => setViewCount(Number(e.target.value))}
              className="w-full accent-teal-600"
            />
          </div>

          <div>
            <label className="flex justify-between text-sm font-bold text-[#334155] mb-2">
              <span>열람 가격 설정 (RAB)</span>
              <span className="text-teal-700 tabular-nums">{viewPrice.toLocaleString()} RAB</span>
            </label>
            <input
              type="range"
              min="10"
              max="1000"
              step="10"
              value={viewPrice}
              onChange={(e) => setViewPrice(Number(e.target.value))}
              className="w-full accent-teal-600"
            />
          </div>

          <div className="pt-4 border-t-2 border-[#CBD5E1]">
            <label className="flex justify-between text-sm font-bold text-[#334155] mb-2">
              <span>시청 수수료율 (%)</span>
              <span className="text-rose-600 tabular-nums">{feeRate}%</span>
            </label>
            <input
              type="range"
              min="0"
              max="100"
              value={feeRate}
              onChange={(e) => setFeeRate(Number(e.target.value))}
              className="w-full accent-rose-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block text-xs font-bold text-[#516178] mb-1">
                기본 업로드 보상 (RAB)
              </label>
              <input
                type="number"
                value={uploadReward}
                onChange={(e) => setUploadReward(Number(e.target.value))}
                className="w-full px-3 py-2 border-2 border-[#94A3B8] rounded-xl text-sm focus:border-[#0B1F3A] outline-none tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#516178] mb-1">
                업로드 수수료 (현재 정책: 0 RAB)
              </label>
              <input
                type="number"
                value={uploadCharge}
                onChange={(e) => setUploadCharge(Number(e.target.value))}
                className="w-full px-3 py-2 border-2 border-[#94A3B8] rounded-xl text-sm focus:border-[#0B1F3A] outline-none tabular-nums"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 출력부 */}
      <div className="space-y-6">
        {/* 플랫폼 관점 */}
        <div className="bg-white border-2 border-[#0B1F3A] shadow-[0_2px_8px_rgba(11,31,58,0.08)] rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4 pb-3 border-b-2 border-[#CBD5E1]">
            <h3 className="text-base font-extrabold text-[#0B1F3A] flex items-center gap-2">
              <TrendingUp size={18} className="text-teal-700" />
              운영자(플랫폼) 재무 산출
            </h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-[#EEF3F8] text-[#0B1F3A]">
              수수료 {feeRate}%
            </span>
          </div>
          <div className="space-y-3 text-sm">
            <div className="flex justify-between items-center py-1">
              <span className="text-[#516178]">플랫폼 시청 수수료 수익</span>
              <span className="font-bold text-teal-700 tabular-nums">
                +{platformViewRevenue.toLocaleString()} RAB
              </span>
            </div>
            <div className="flex justify-between items-center py-1">
              <span className="text-[#516178]">업로드 수수료 수익</span>
              <span className="font-bold text-teal-700 tabular-nums">
                +{uploadCharge.toLocaleString()} RAB
              </span>
            </div>
            <div className="flex justify-between items-center py-1 border-b border-[#CBD5E1] pb-3">
              <span className="text-[#516178]">업로드 보상 지출</span>
              <span className="font-bold text-rose-600 tabular-nums">
                -{uploadReward.toLocaleString()} RAB
              </span>
            </div>
            <div className="flex justify-between items-center pt-2">
              <span className="font-extrabold text-[#0B1F3A]">월간 플랫폼 예상 순수익</span>
              <span
                className={`text-lg font-extrabold tabular-nums ${
                  platformTotalNet >= 0 ? 'text-teal-700' : 'text-rose-600'
                }`}
              >
                {platformTotalNet >= 0 ? '+' : ''}
                {platformTotalNet.toLocaleString()} RAB
              </span>
            </div>
          </div>
        </div>

        {/* 크리에이터 관점 요약 */}
        <div className="bg-white border-2 border-[#94A3B8] shadow-[0_2px_6px_rgba(11,31,58,0.05)] rounded-2xl p-6">
          <h3 className="text-sm font-extrabold text-[#0B1F3A] mb-4 flex items-center gap-2">
            <ArrowRight size={16} className="text-teal-700" />
            크리에이터 예상 수익 구조 (참고용)
          </h3>
          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between items-center py-1">
              <span className="text-[#516178]">누적 업로드 보상</span>
              <span className="font-bold text-teal-700 tabular-nums">
                +{uploadReward.toLocaleString()} RAB
              </span>
            </div>
            <div className="flex justify-between items-center py-1">
              <span className="text-[#516178]">업로드 수수료</span>
              <span className="font-bold text-rose-600 tabular-nums">
                -{uploadCharge.toLocaleString()} RAB
              </span>
            </div>
            <div className="flex justify-between items-center py-1">
              <span className="text-[#516178]">월 시청 누적 수익 (수수료 {feeRate}% 제외)</span>
              <span className="font-bold text-teal-700 tabular-nums">
                +{creatorViewRevenue.toLocaleString()} RAB
              </span>
            </div>
            <div className="flex justify-between items-center pt-3 mt-1 border-t-2 border-[#CBD5E1]">
              <span className="font-extrabold text-[#0B1F3A]">크리에이터 월간 예상 수익</span>
              <span className="font-extrabold text-teal-700 text-base tabular-nums">
                +{creatorTotalNet.toLocaleString()} RAB
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
