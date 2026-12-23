'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useAuth } from '@/lib/AuthContext';
import { formatApproxUsd, formatKrw, getProductPriceKrw } from '@/lib/settlementService';

export default function ProductDetailPage({ params }: { params: { id: string } }) {
  const locale = useLocale();
  const { user, profile } = useAuth();

  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);

  const [quantity, setQuantity] = useState(1);
  const [shippingAddress, setShippingAddress] = useState('');
  const [memo, setMemo] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [purchasing, setPurchasing] = useState(false);

  useEffect(() => {
    fetch(`/api/marketplace/products/${params.id}`)
      .then((res) => res.json())
      .then((resData) => {
        setData(resData);
        setIsLoading(false);
      })
      .catch(() => {
        setError(true);
        setIsLoading(false);
      });
  }, [params.id]);

  useEffect(() => {
    if (profile && profile.hospital && profile.region) {
      setShippingAddress(`${profile.region} ${profile.hospital}`);
    }
  }, [profile]);

  if (isLoading) return <div className="p-8 text-center text-sm text-slate-500">불러오는 중...</div>;
  if (error || !data?.success) {
    return <div className="p-8 text-center text-rose-600 font-semibold">상품을 불러올 수 없습니다.</div>;
  }

  const product = data;
  const unitPriceKrw = getProductPriceKrw({ priceKrw: product.priceKrw ?? product.priceCash, priceRab: product.priceRab });
  const totalKrw = unitPriceKrw * quantity;

  const handlePurchase = async () => {
    if (!user) return alert('로그인이 필요합니다.');
    if (!shippingAddress.trim()) return alert('배송지 주소를 입력해 주세요.');
    if (product.stock < quantity) return alert('재고가 부족합니다.');
    if (!agreed) return alert('구매 및 환불 정책에 동의해 주세요.');

    setPurchasing(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          itemType: 'product',
          itemId: product.id,
          quantity,
          shippingAddress: shippingAddress.trim(),
          memo: memo.trim(),
          locale,
          withdrawalRestrictionAgreed: true,
        }),
      });
      const resJson = await res.json();
      if (!res.ok || resJson.error) {
        throw new Error(resJson.error || '결제 요청 중 오류가 발생했습니다.');
      }
      if (resJson.checkoutUrl) {
        window.location.href = resJson.checkoutUrl;
        return;
      }
      throw new Error('결제창 URL을 받지 못했습니다.');
    } catch (err: any) {
      alert(err?.message || '결제 중 오류가 발생했습니다.');
      setPurchasing(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="mb-6">
        <Link href={`/${locale}/marketplace`} className="text-sm text-slate-500 hover:text-slate-900">
          &larr; 마켓플레이스로 돌아가기
        </Link>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-2">
          <div className="bg-slate-100 min-h-[360px] flex items-center justify-center">
            {product.imageUrl ? (
              <img src={product.imageUrl} alt={product.name} className="w-full h-full object-cover" />
            ) : (
              <span className="text-slate-400 text-sm">이미지 준비 중</span>
            )}
          </div>

          <div className="p-7 flex flex-col">
            <div className="mb-2">
              <span className="inline-block px-2 py-1 bg-slate-100 text-slate-600 text-xs rounded font-semibold mr-2">
                {product.category}
              </span>
              <span className="text-sm text-teal-700 font-bold">{product.brand}</span>
            </div>
            <h1 className="text-2xl font-extrabold text-[#0F172A] mb-2">{product.name}</h1>

            <div className="flex items-baseline flex-wrap gap-2.5 mb-6 pb-5 border-b border-slate-100">
              <span className="text-3xl font-black text-teal-700 tabular-nums">
                {formatKrw(unitPriceKrw)}
              </span>
              {locale === 'en' && (
                <span className="text-sm font-bold text-slate-500 tabular-nums">
                  ({formatApproxUsd(unitPriceKrw)})
                </span>
              )}
              <span className="text-xs text-slate-400 font-semibold">
                {locale === 'en' ? 'VAT incl. · Direct KRW Checkout' : 'VAT 포함 · 원화 직접결제'}
              </span>
            </div>

            <div className="text-sm text-slate-600 mb-6 whitespace-pre-wrap flex-grow leading-relaxed">
              {product.description || '상세 설명이 없습니다.'}
            </div>

            <div className="bg-[#FBF8F3] p-5 rounded-xl space-y-4 border border-slate-900/10">
              <div className="flex justify-between items-center">
                <span className="text-sm font-bold text-slate-700">구매 수량</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="w-8 text-center font-bold tabular-nums">{quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.min(product.stock, quantity + 1))}
                    className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="text-right text-xs text-slate-500">
                남은 재고: {product.stock}
                {product.unit}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">배송지 주소</label>
                <input
                  type="text"
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="치과 병원 주소를 입력해 주세요"
                  className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">배송 메모</label>
                <input
                  type="text"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  placeholder="배송 전 연락 요청 등"
                  className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white"
                />
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 accent-teal-700"
                />
                <span>
                  <Link href={`/${locale}/terms`} target="_blank" className="underline text-teal-700 font-semibold">
                    이용약관
                  </Link>{' '}
                  및 치과 기자재 교환·환불 규정에 동의합니다.
                </span>
              </label>

              <div className="pt-4 border-t border-slate-200">
                <div className="flex justify-between items-end mb-4">
                  <span className="text-sm font-semibold text-slate-600">총 결제 금액</span>
                  <span className="text-2xl font-black text-teal-700 tabular-nums">
                    {formatKrw(totalKrw)}
                  </span>
                </div>

                {user ? (
                  <button
                    type="button"
                    onClick={handlePurchase}
                    disabled={purchasing || !agreed || product.stock < quantity}
                    className="w-full py-3.5 bg-gradient-to-r from-[#0F766E] to-[#0D9488] text-white rounded-xl font-bold text-base hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {purchasing
                      ? '안전 결제창으로 이동 중...'
                      : product.stock < quantity
                      ? '재고 부족'
                      : `${formatKrw(totalKrw)} 원화 결제하기`}
                  </button>
                ) : (
                  <Link
                    href={`/${locale}/auth/login`}
                    className="block text-center w-full py-3.5 bg-slate-200 text-slate-700 rounded-xl font-bold text-sm"
                  >
                    로그인 후 원화 결제 가능합니다
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
