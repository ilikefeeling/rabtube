/**
 * 클라이언트 영상 스토리지 추상화 어댑터
 *
 * - 우선순위 1: Cloudflare R2 (Egress $0) — Presigned PUT URL 직접 업로드 & 단기 Signed GET URL 재생
 * - 자동 안전 폴백: R2 환경변수가 미설정인 환경에서는 기존 Firebase Storage로 투명 폴백
 */

import { ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from './firebase';
import type { CaseVideo, VideoStorageProvider } from '@/types';

export interface VideoUploadResult {
  provider: VideoStorageProvider;
  videoUrl: string;
  storageKey: string;
}

function uploadFileViaXhr(
  url: string,
  file: File,
  contentType: string,
  onPercent: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);
    xhr.setRequestHeader('Content-Type', contentType);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onPercent(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onPercent(100);
        resolve();
      } else {
        reject(new Error(`R2 업로드 실패 (HTTP ${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('네트워크 오류로 R2 업로드에 실패했습니다.'));
    xhr.send(file);
  });
}

function uploadFileViaFirebase(
  file: File,
  userId: string,
  contentType: string,
  onPercent: (pct: number) => void,
  prefix: 'videos' | 'drafts' = 'videos'
): Promise<VideoUploadResult> {
  return new Promise((resolve, reject) => {
    const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
    const path = `${prefix}/${userId}/${Date.now()}.${ext}`;
    const storageRef = ref(storage, path);

    const task = uploadBytesResumable(storageRef, file, {
      contentType,
      customMetadata: { userId },
    });

    task.on(
      'state_changed',
      (snapshot) => {
        const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        onPercent(pct);
      },
      (error) => reject(error),
      async () => {
        // 영구 공개 다운로드 토큰(getDownloadURL)을 Firestore에 저장하지 않고,
        // 재생 시 /api/video/play-url에서 권한·결제 검증 후 15분 단기 Signed URL 발급
        resolve({
          provider: 'firebase',
          videoUrl: `firebase://${path}`,
          storageKey: path,
        });
      }
    );
  });
}

/**
 * R2가 구성되어 있으면 R2로 직접 업로드하고, 미설정이면 Firebase Storage로 안전 폴백합니다.
 */
export async function uploadVideoToBestStorage(params: {
  file: File;
  userId: string;
  allowExtended30m?: boolean;
  idToken?: string;
  prefix?: 'videos' | 'drafts';
  onPercent: (pct: number) => void;
}): Promise<VideoUploadResult> {
  const {
    file,
    userId,
    allowExtended30m = false,
    idToken,
    prefix = 'videos',
    onPercent,
  } = params;
  const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
  let contentType = file.type || 'video/mp4';
  if (ext === 'mov' || contentType === 'video/quicktime') {
    contentType = 'video/mp4';
  }

  // 1. 서버에 R2 Presigned URL 요청 시도
  if (idToken) {
    try {
      const res = await fetch('/api/video/upload-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fileSize: file.size,
          contentType,
          fileExt: ext,
          allowExtended30m,
          prefix,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.provider === 'r2' && data.uploadUrl && data.storageKey) {
          await uploadFileViaXhr(data.uploadUrl, file, contentType, onPercent);
          return {
            provider: 'r2',
            // R2 비공개 버킷은 재생 시 단기 Signed URL로 해석하므로 storageKey를 식별자로 보관
            videoUrl: `r2://${data.storageKey}`,
            storageKey: data.storageKey,
          };
        }
      } else if (res.status === 400 || res.status === 403) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || '업로드 권한 또는 용량 제한을 확인해 주세요.');
      }
    } catch (err: any) {
      // 명시적인 정책 거부(400/403)는 그대로 throw, 그 외 R2 미설정/일시 장애는 Firebase 폴백
      if (
        err?.message &&
        (err.message.includes('상한') || err.message.includes('승인') || err.message.includes('영상 파일'))
      ) {
        throw err;
      }
      console.warn('[VideoStorage] R2 upload unavailable, falling back to Firebase Storage:', err);
    }
  }

  // 2. Firebase Storage 안전 폴백
  return uploadFileViaFirebase(file, userId, contentType, onPercent, prefix);
}

/**
 * 초안(VideoDraft)의 실제 다운로드/재생 URL을 해석합니다.
 */
export async function resolveDraftVideoUrl(
  draftId: string,
  fallbackUrl: string,
  storageProvider: VideoStorageProvider,
  idToken?: string
): Promise<string> {
  if (storageProvider !== 'r2' && !fallbackUrl.startsWith('firebase://')) {
    return fallbackUrl;
  }
  const res = await fetch('/api/video/play-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({ draftId }),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || '초안 영상 URL을 불러오지 못했습니다.');
  }
  const data = await res.json();
  return data.playUrl || fallbackUrl;
}

/**
 * 케이스 영상의 실제 재생 URL을 해석합니다.
 * - R2 및 Firebase Storage 모두 /api/video/play-url에서 인증·결제 검증 후 15분 단기 Signed URL 발급
 */
export async function resolvePlayableVideoUrl(
  video: CaseVideo,
  idToken?: string
): Promise<string> {
  const res = await fetch('/api/video/play-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({ caseId: video.id }),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || '재생 URL을 불러오지 못했습니다.');
  }

  const data = await res.json();
  return data.playUrl || video.videoUrl;
}

