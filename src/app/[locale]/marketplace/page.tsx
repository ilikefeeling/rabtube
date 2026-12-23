'use client';

import { useState, useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { formatKrwWithUsdHint, getProductPriceKrw } from '@/lib/settlementService';
import Link from 'next/link';
import { DENTAL_CATEGORIES, DentalCategory } from '@/types';
import { useAuth } from '@/lib/AuthContext';
import { upvoteRequest } from '@/lib/marketplaceService';

export default function MarketplacePage() {
  const locale = useLocale();
  const t = useTranslations('Marketplace');
  const [activeTab, setActiveTab] = useState<'shop' | 'requests'>('shop');
  const [category, setCategory] = useState<DentalCategory | ''>('');
  
  const [products, setProducts] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();

  useEffect(() => {
    fetchData();
  }, [activeTab, category]);

  const fetchData = async () => {
    setLoading(true);
    try {
      if (activeTab === 'shop') {
        const res = await fetch(`/api/marketplace/products${category ? `?category=${category}` : ''}`);
        const data = await res.json();
        if (data.success) setProducts(data.products);
      } else {
        const res = await fetch(`/api/marketplace/product-requests${category ? `?category=${category}` : ''}`);
        const data = await res.json();
        if (data.success) setRequests(data.requests);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleUpvote = async (reqId: string) => {
    if (!user) return alert(t('loginReq'));
    try {
      await upvoteRequest(user.uid, reqId);
      alert('Success');
      fetchData();
    } catch (error: any) {
      console.error(error);
      alert(error.message || '오류가 발생했습니다.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
        {activeTab === 'requests' && (
          <Link href="/marketplace/product-request/new" className="btn-primary flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
            {t('requestNew')}
          </Link>
        )}
      </div>

      <div className="border-b border-gray-200 mb-6">
        <nav className="-mb-px flex space-x-8">
          <button
            onClick={() => setActiveTab('shop')}
            className={`${activeTab === 'shop' ? 'border-teal-500 text-teal-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'} whitespace-nowrap pb-4 px-1 border-b-2 font-medium text-sm`}
          >
            쇼핑몰
          </button>
          <button
            onClick={() => setActiveTab('requests')}
            className={`${activeTab === 'requests' ? 'border-teal-500 text-teal-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'} whitespace-nowrap pb-4 px-1 border-b-2 font-medium text-sm`}
          >
            상품등록 요청
          </button>
        </nav>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        <button
          onClick={() => setCategory('')}
          className={`px-3 py-1.5 rounded-full text-sm font-medium ${category === '' ? 'bg-teal-100 text-teal-800' : 'bg-gray-100 text-gray-800 hover:bg-gray-200'}`}
        >
          전체
        </button>
        {DENTAL_CATEGORIES.map(c => (
          <button
            key={c.id}
            onClick={() => setCategory(c.id)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium ${category === c.id ? 'bg-teal-100 text-teal-800' : 'bg-gray-100 text-gray-800 hover:bg-gray-200'}`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-12 text-gray-500">{t('loading')}</div>
      ) : activeTab === 'shop' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {products.length === 0 ? (
            <div className="col-span-full text-center py-12 text-gray-500 bg-gray-50 rounded-lg">
              {t('emptyShop')}
            </div>
          ) : (
            products.map(p => (
              <Link key={p.id} href={`/marketplace/product/${p.id}`} className="block border rounded-lg overflow-hidden hover:shadow-lg transition-shadow bg-white">
                <div className="aspect-w-1 aspect-h-1 bg-gray-200">
                  {p.imageUrl ? (
                    <img src={p.imageUrl} alt={p.name} className="object-cover w-full h-full" />
                  ) : (
                    <div className="flex items-center justify-center h-48 bg-gray-100 text-gray-400">{t('noImage')}</div>
                  )}
                </div>
                <div className="p-4">
                  <div className="text-xs text-primary-600 font-medium mb-1">{p.brand}</div>
                  <h3 className="font-semibold text-gray-900 line-clamp-2 mb-2">{p.name}</h3>
                  <div className="flex justify-between items-center gap-2">
                    <span className="font-bold text-base text-teal-700 tabular-nums">
                      {formatKrwWithUsdHint(getProductPriceKrw({ priceKrw: p.priceKrw ?? p.priceCash, priceRab: p.priceRab }), locale)}
                    </span>
                    <span className="text-xs text-slate-400 font-semibold shrink-0">
                      {locale === 'en' ? 'VAT incl.' : 'VAT 포함'}
                    </span>
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>
      ) : (
        <div>
          <div className="flex justify-end mb-4">
            <Link href="/marketplace/product-request/new" className="px-4 py-2 bg-primary-600 text-white rounded-md text-sm font-medium hover:bg-primary-700">
              상품등록 신청하기
            </Link>
          </div>
          <div className="space-y-4">
            {requests.length === 0 ? (
              <div className="text-center py-16 border rounded-xl bg-white shadow-sm">
                <div className="text-4xl mb-4">🛒</div>
                <h3 className="text-lg font-bold text-gray-900 mb-2">{t('emptyRequestsTitle')}</h3>
                <p className="text-sm text-gray-500 mb-6">{t('emptyRequestsDesc')}</p>
                <Link href="/marketplace/product-request/new" className="btn-primary inline-flex items-center gap-2 px-6 py-2.5">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                  {t('requestButton')}
                </Link>
              </div>
            ) : (
              requests.map(req => (
                <div key={req.id} className="border rounded-lg p-5 bg-white flex justify-between items-start">
                  <div className="flex gap-4 items-start">
                    {req.imageUrl && (
                      <div className="w-24 h-24 flex-shrink-0 bg-gray-50 rounded-md overflow-hidden border border-gray-100">
                        <img src={req.imageUrl} alt={req.title} className="w-full h-full object-cover" />
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="px-2 py-1 bg-gray-100 text-gray-600 text-xs rounded font-medium">{req.category}</span>
                        <span className={`px-2 py-1 text-xs rounded font-medium ${req.status === 'LISTED' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}`}>
                          {req.status === 'LISTED' ? t('listed') : req.status === 'REVIEWING' ? t('reviewing') : t('surveying')}
                        </span>
                      </div>
                      <h3 className="font-bold text-lg text-gray-900 mb-1">{req.title}</h3>
                      <p className="text-sm text-gray-600 mb-2">{req.description}</p>
                      <div className="text-xs text-gray-500">
                        {t('preferredBrand')}: {req.preferredBrand || t('any')} | {t('estQuantity')}: {req.quantity}{req.unit} | {new Date(req.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-center">
                    <button 
                      onClick={() => handleUpvote(req.id)}
                      className={`flex flex-col items-center justify-center p-2 rounded-md border ${req.upvoterIds?.includes(user?.uid) ? 'bg-teal-50 border-teal-200 text-teal-600' : 'hover:bg-gray-50 border-gray-200 text-gray-600'}`}
                      disabled={req.status === 'LISTED'}
                    >
                      <svg className="w-5 h-5 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" /></svg>
                      <span className="font-bold">{req.upvoteCount || 0}</span>
                    </button>
                    <span className="text-xs text-gray-500 mt-1">{t('iNeedThisToo')}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
