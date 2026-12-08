export const dynamic = 'force-dynamic';

/**
 * GET  /api/admin/scale-alerts — 트래픽 증가·R2 전환·만료 초안·스팸 방어 임계치 알람 조회 ($0 집계 쿼리)
 * POST /api/admin/scale-alerts — 만료된 48시간 임시 초안(video_drafts) 원클릭 정리
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import { deleteR2Object, isR2Configured } from '@/lib/r2Server';

export type AlertLevel = 'ok' | 'warn' | 'urgent';

export interface ScaleAlertItem {
  id: 'r2_activation' | 'admin_pagination' | 'expired_drafts' | 'waitlist_spam';
  title: string;
  level: AlertLevel;
  currentText: string;
  thresholdText: string;
  actionHint: string;
  canCleanupDrafts?: boolean;
}

async function verifyAdminRequest(req: NextRequest): Promise<string | null> {
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
    if (!userSnap.exists || userSnap.data()?.role !== 'admin') return null;
    return decoded.uid;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const adminUid = await verifyAdminRequest(req);
  if (!adminUid) {
    return NextResponse.json({ error: '관리자 권한이 필요합니다.' }, { status: 403 });
  }

  try {
    const now = new Date();
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [
      usersCountSnap,
      casesCountSnap,
      txCountSnap,
      expiredDraftsSnap,
      waitlist24hSnap,
    ] = await Promise.all([
      adminDb.collection('users').count().get(),
      adminDb.collection('cases').count().get(),
      adminDb.collection('rab_transactions').count().get(),
      adminDb.collection('video_drafts').where('expiresAt', '<', now).count().get().catch(() => null),
      adminDb.collection('waitlist').where('createdAt', '>=', dayAgo).count().get().catch(() => null),
    ]);

    const totalUsers = usersCountSnap.data().count;
    const totalCases = casesCountSnap.data().count;
    const totalTransactions = txCountSnap.data().count;
    const expiredDrafts = expiredDraftsSnap ? expiredDraftsSnap.data().count : 0;
    const waitlist24h = waitlist24hSnap ? waitlist24hSnap.data().count : 0;

    const r2Enabled = isR2Configured();
    const geminiEnabled = Boolean(process.env.GEMINI_API_KEY?.trim());

    const alerts: ScaleAlertItem[] = [
      {
        id: 'r2_activation',
        title: 'Cloudflare R2 활성화 (전송료 $0 전환)',
        level: r2Enabled
          ? 'ok'
          : totalCases >= 150
          ? 'urgent'
          : totalCases >= 50
          ? 'warn'
          : 'ok',
        currentText: r2Enabled ? 'R2 활성화됨' : `미설정 · 누적 영상 ${totalCases}편`,
        thresholdText: '기준: 영상 50편(권장) / 150편(즉시)',
        actionHint: r2Enabled
          ? '신규 업로드가 Cloudflare R2(전송료 $0)로 정상 라우팅 중입니다.'
          : totalCases >= 50
          ? 'Firebase 전송료 증가 구간에 진입했습니다. Vercel에 R2 키 4개 등록 + CORS 설정 후 재배포를 권장합니다.'
          : '초기 소규모 구간입니다. Firebase Storage 무료 폴백으로 정상 운영 중이며 50편 도달 시 알람이 강조됩니다.',
      },
      {
        id: 'admin_pagination',
        title: '관리자 대시보드 쿼리 페이지네이션 최적화',
        level:
          totalUsers >= 1000 || totalTransactions >= 10000
            ? 'urgent'
            : totalUsers >= 500 || totalTransactions >= 5000
            ? 'warn'
            : 'ok',
        currentText: `회원 ${totalUsers.toLocaleString()}명 · 거래 ${totalTransactions.toLocaleString()}건`,
        thresholdText: '기준: 회원 500명 또는 거래 5,000건',
        actionHint:
          totalUsers >= 500 || totalTransactions >= 5000
            ? '관리자 통계 조회 시 Firestore 읽기 비용이 증가하는 구간입니다. 페이지네이션·집계 쿼리 전환을 권장합니다.'
            : '현재 규모에서는 Firestore 읽기 비용이 미미합니다.',
      },
      {
        id: 'expired_drafts',
        title: '48시간 만료 임시 초안(video_drafts) 정리',
        level: expiredDrafts >= 10 ? 'urgent' : expiredDrafts >= 1 ? 'warn' : 'ok',
        currentText: `만료 초안 ${expiredDrafts}건`,
        thresholdText: '기준: 만료 1건(정리 권장) / 10건(스케줄러 권장)',
        actionHint:
          expiredDrafts >= 1
            ? '48시간 보관 기한이 지난 임시 초안이 남아 있습니다. 우측 버튼으로 즉시 정리하거나 Cloud Functions 자동 삭제 스케줄러를 켜세요.'
            : '만료되어 방치된 임시 초안이 없습니다.',
        canCleanupDrafts: expiredDrafts > 0,
      },
      {
        id: 'waitlist_spam',
        title: 'Waitlist 사전등록 스팸 방어 (Turnstile / Rate Limit)',
        level: waitlist24h >= 100 ? 'urgent' : waitlist24h >= 30 ? 'warn' : 'ok',
        currentText: `최근 24시간 ${waitlist24h}건`,
        thresholdText: '기준: 24시간 30건(주의) / 100건(즉시)',
        actionHint:
          waitlist24h >= 30
            ? '단기간 대량 등록이 감지되었습니다. Cloudflare Turnstile 또는 IP Rate Limit 적용을 권장합니다.'
            : '비정상 대량 등록 징후가 없습니다.',
      },
    ];

    return NextResponse.json({
      checkedAt: now.toISOString(),
      r2Enabled,
      geminiEnabled,
      metrics: {
        totalUsers,
        totalCases,
        totalTransactions,
        expiredDrafts,
        waitlist24h,
      },
      alerts,
    });
  } catch (err: any) {
    console.error('[Scale Alerts Error]', err);
    return NextResponse.json(
      { error: err?.message || '알람 지표 조회 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const adminUid = await verifyAdminRequest(req);
  if (!adminUid) {
    return NextResponse.json({ error: '관리자 권한이 필요합니다.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    if (body?.action !== 'cleanup_expired_drafts') {
      return NextResponse.json({ error: '지원되지 않는 작업입니다.' }, { status: 400 });
    }

    const now = new Date();
    const snap = await adminDb
      .collection('video_drafts')
      .where('expiresAt', '<', now)
      .limit(50)
      .get();

    let deletedCount = 0;
    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const draftKey = String(data.storageKey || '');
      const ownerUid = String(data.userId || '');
      if (
        data.storageProvider === 'r2' &&
        draftKey &&
        ownerUid &&
        !draftKey.includes('..') &&
        !draftKey.includes('\\') &&
        draftKey.startsWith(`drafts/${ownerUid}/`) &&
        isR2Configured()
      ) {
        await deleteR2Object(draftKey).catch(() => {});
      }
      await docSnap.ref.delete();
      deletedCount++;
    }

    return NextResponse.json({ deletedCount });
  } catch (err: any) {
    console.error('[Cleanup Expired Drafts Error]', err);
    return NextResponse.json(
      { error: err?.message || '만료 초안 정리 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

