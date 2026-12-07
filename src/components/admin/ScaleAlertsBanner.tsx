'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  Trash2,
  Cloud,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';

type AlertLevel = 'ok' | 'warn' | 'urgent';

interface ScaleAlertItem {
  id: 'r2_activation' | 'admin_pagination' | 'expired_drafts' | 'waitlist_spam';
  title: string;
  level: AlertLevel;
  currentText: string;
  thresholdText: string;
  actionHint: string;
  canCleanupDrafts?: boolean;
}

interface ScaleAlertsResponse {
  checkedAt: string;
  r2Enabled: boolean;
  geminiEnabled: boolean;
  metrics: {
    totalUsers: number;
    totalCases: number;
    totalTransactions: number;
    expiredDrafts: number;
    waitlist24h: number;
  };
  alerts: ScaleAlertItem[];
}

export default function ScaleAlertsBanner() {
  const { user } = useAuth();
  const [data, setData] = useState<ScaleAlertsResponse | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [cleanMsg, setCleanMsg] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/scale-alerts', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json: ScaleAlertsResponse = await res.json();
      setData(json);
      const hasActionNeeded = json.alerts.some((a) => a.level !== 'ok');
      if (hasActionNeeded) setExpanded(true);
    } catch {
      // ignore silently
    }
  }, [user]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleCleanupDrafts = async () => {
    if (!user || cleaning) return;
    setCleaning(true);
    setCleanMsg(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/scale-alerts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'cleanup_expired_drafts' }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setCleanMsg(`만료 초안 ${json.deletedCount ?? 0}건을 정리했습니다.`);
        await loadAlerts();
      }
    } finally {
      setCleaning(false);
    }
  };

  if (!data) return null;

  const urgentCount = data.alerts.filter((a) => a.level === 'urgent').length;
  const warnCount = data.alerts.filter((a) => a.level === 'warn').length;
  const activeCount = urgentCount + warnCount;

  const headerBorder =
    urgentCount > 0
      ? 'border-rose-400 bg-rose-50/70'
      : warnCount > 0
      ? 'border-amber-400 bg-amber-50/70'
      : 'border-[#94A3B8] bg-white';

  return (
    <section
      aria-label="운영 스케일 및 R2 활성화 알람"
      className={`rounded-2xl border-2 ${headerBorder} mb-5 overflow-hidden transition-colors`}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
              urgentCount > 0
                ? 'bg-rose-600 text-white'
                : warnCount > 0
                ? 'bg-amber-500 text-white'
                : 'bg-[#0B1F3A] text-white'
            }`}
          >
            <Bell size={14} aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs sm:text-sm font-extrabold text-[#0B1F3A]">
                운영 스케일 · R2 활성화 알람
              </span>
              {activeCount > 0 ? (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    urgentCount > 0 ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'
                  }`}
                >
                  조치 권장 {activeCount}건
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-100 text-teal-800">
                  모두 여유
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#516178] mt-0.5">
              영상 {data.metrics.totalCases}편 · 회원 {data.metrics.totalUsers}명 · 거래{' '}
              {data.metrics.totalTransactions}건 · 만료 초안 {data.metrics.expiredDrafts}건
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${
              data.r2Enabled
                ? 'bg-teal-50 text-teal-800 border-teal-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            <Cloud size={11} aria-hidden="true" />
            R2 {data.r2Enabled ? 'ON' : '폴백'}
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${
              data.geminiEnabled
                ? 'bg-teal-50 text-teal-800 border-teal-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            <Sparkles size={11} aria-hidden="true" />
            AI자막 {data.geminiEnabled ? 'ON' : '수동'}
          </span>
          <span className="text-xs font-bold text-[#516178] inline-flex items-center gap-0.5">
            {expanded ? '접기' : '상세'}
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </span>
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-1 border-t border-slate-200/80 bg-white space-y-2.5">
          {cleanMsg && (
            <p className="text-xs font-bold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-3 py-1.5">
              {cleanMsg}
            </p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {data.alerts.map((item) => {
              const badgeCls =
                item.level === 'urgent'
                  ? 'bg-rose-100 text-rose-800 border-rose-200'
                  : item.level === 'warn'
                  ? 'bg-amber-100 text-amber-800 border-amber-200'
                  : 'bg-teal-50 text-teal-800 border-teal-200';
              const badgeLabel =
                item.level === 'urgent' ? '즉시 권장' : item.level === 'warn' ? '전환 권장' : '여유';
              const Icon =
                item.level === 'urgent'
                  ? AlertOctagon
                  : item.level === 'warn'
                  ? AlertTriangle
                  : CheckCircle2;

              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-extrabold text-[#0B1F3A]">{item.title}</p>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${badgeCls}`}
                      >
                        <Icon size={11} aria-hidden="true" />
                        {badgeLabel}
                      </span>
                    </div>
                    <p className="text-[11px] font-bold text-slate-700 mt-1">
                      현재: {item.currentText}{' '}
                      <span className="font-medium text-slate-500">({item.thresholdText})</span>
                    </p>
                    <p className="text-[11px] text-[#516178] mt-1 leading-relaxed">
                      {item.actionHint}
                    </p>
                  </div>
                  {item.canCleanupDrafts && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={handleCleanupDrafts}
                        disabled={cleaning}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 size={11} aria-hidden="true" />
                        <span>{cleaning ? '정리 중…' : '만료 초안 지금 정리'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

