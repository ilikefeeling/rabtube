/**
 * AI 안경 · 모바일 임시 초안함(Video Drafts) 서비스
 *
 * - 진료 직후 스마트폰(/ko/upload/quick)에서 빠르게 전송한 영상을 48시간 임시 초안으로 보관하고
 *   PC 크리에이터 스튜디오(/ko/my → AI 자동 편집함)에서 원클릭으로 이어서 편집·게시합니다.
 * - 삭제 또는 게시 완료 시 임시 스토리지 객체(R2 / Firebase)를 즉시 정리해 저장비 누수를 방지합니다.
 */

import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  deleteDoc,
  updateDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { ref, deleteObject } from 'firebase/storage';
import { db, storage, auth } from './firebase';
import { uploadVideoToBestStorage } from './videoStorageProvider';
import type { CaseCategory, VideoDraft } from '@/types';
import type { AiGlassesPresetId } from './aiGlassesPresets';

const COL_DRAFTS = 'video_drafts';
export const DRAFT_TTL_HOURS = 48;

export async function createQuickVideoDraft(params: {
  file: File;
  userId: string;
  title: string;
  category: CaseCategory | '';
  toothNumber?: string;
  memo?: string;
  glassesPreset: AiGlassesPresetId;
  durationSec: number;
  allowExtended30m?: boolean;
  onPercent: (pct: number) => void;
}): Promise<string> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);

  const uploaded = await uploadVideoToBestStorage({
    file: params.file,
    userId: params.userId,
    allowExtended30m: params.allowExtended30m ?? true,
    idToken,
    onPercent: params.onPercent,
    prefix: 'drafts',
  });

  const expiresAt = new Date(Date.now() + DRAFT_TTL_HOURS * 60 * 60 * 1000);

  const docRef = await addDoc(collection(db, COL_DRAFTS), {
    userId: params.userId,
    title: params.title.trim() || params.file.name.replace(/\.[^/.]+$/, '').slice(0, 80),
    category: params.category || '',
    toothNumber: params.toothNumber?.trim() || '',
    memo: params.memo?.trim() || '',
    glassesPreset: params.glassesPreset,
    fileName: params.file.name,
    fileSizeBytes: params.file.size,
    durationSec: Math.max(0, Math.round(params.durationSec || 0)),
    videoUrl: uploaded.videoUrl,
    storageProvider: uploaded.provider,
    storageKey: uploaded.storageKey,
    status: 'pending_edit',
    expiresAt: Timestamp.fromDate(expiresAt),
    createdAt: serverTimestamp(),
  });

  return docRef.id;
}

export async function getMyVideoDrafts(userId: string): Promise<VideoDraft[]> {
  try {
    const q = query(
      collection(db, COL_DRAFTS),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => docToDraft(d));
  } catch {
    // 복합 인덱스 생성 전 안전한 폴백 쿼리
    const qFallback = query(
      collection(db, COL_DRAFTS),
      where('userId', '==', userId)
    );
    const snap = await getDocs(qFallback);
    return snap.docs
      .map((d) => docToDraft(d))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
}

export async function getVideoDraftById(draftId: string): Promise<VideoDraft | null> {
  const snap = await getDoc(doc(db, COL_DRAFTS, draftId));
  if (!snap.exists()) return null;
  return docToDraft(snap);
}

export async function markDraftPublished(draftId: string): Promise<void> {
  await updateDoc(doc(db, COL_DRAFTS, draftId), {
    status: 'completed',
  }).catch(() => {});
}

export async function deleteVideoDraft(draft: VideoDraft): Promise<void> {
  try {
    if (draft.storageProvider === 'r2' && draft.storageKey) {
      const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
      if (idToken) {
        await fetch('/api/video/delete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ storageKey: draft.storageKey }),
        });
      }
    } else if (draft.videoUrl && !draft.videoUrl.startsWith('r2://')) {
      await deleteObject(ref(storage, draft.videoUrl));
    }
  } catch {
    // 이미 만료/삭제된 파일이어도 문서 정리 진행
  }
  await deleteDoc(doc(db, COL_DRAFTS, draft.id));
}

function docToDraft(snap: any): VideoDraft {
  const d = snap.data();
  return {
    id: snap.id,
    userId: String(d.userId || ''),
    title: String(d.title || ''),
    category: (d.category || '') as CaseCategory | '',
    toothNumber: String(d.toothNumber || ''),
    memo: String(d.memo || ''),
    glassesPreset: (d.glassesPreset || 'meta_rayban') as AiGlassesPresetId,
    fileName: String(d.fileName || 'draft.mp4'),
    fileSizeBytes: Number(d.fileSizeBytes || 0),
    durationSec: Number(d.durationSec || 0),
    videoUrl: String(d.videoUrl || ''),
    storageProvider: (d.storageProvider || 'firebase') as 'r2' | 'firebase',
    storageKey: String(d.storageKey || ''),
    status: (d.status || 'pending_edit') as 'pending_edit' | 'completed',
    expiresAt: (d.expiresAt as Timestamp)?.toDate?.() ?? new Date(Date.now() + 48 * 3600 * 1000),
    createdAt: (d.createdAt as Timestamp)?.toDate?.() ?? new Date(),
  };
}

