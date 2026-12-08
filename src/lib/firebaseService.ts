import {
  collection, doc, addDoc, updateDoc, getDoc, getDocs, deleteDoc, setDoc,
  query, where, orderBy, limit, increment, getCountFromServer,
  arrayUnion, arrayRemove, serverTimestamp, Timestamp,
} from 'firebase/firestore';
import {
  ref, uploadBytesResumable, getDownloadURL, deleteObject, uploadBytes
} from 'firebase/storage';
import { db, storage, auth } from './firebase';
import { awardUploadReward, awardLikeReward } from './pointService';
import { uploadVideoToBestStorage } from './videoStorageProvider';
import type { CaseVideo, UserProfile, UploadProgress } from '@/types';

/* ── Firestore collections ── */
export const COLLECTIONS = {
  USERS: 'users',
  CASES: 'cases',
  CREATOR_SUBSCRIPTIONS: 'creator_subscriptions',
} as const;

/* ─────────────── USER ─────────────── */

export async function checkDuplicatePhoneNumber(phoneNumber: string): Promise<boolean> {
  const cleanPhone = phoneNumber.replace(/[^0-9]/g, '');
  if (!cleanPhone) return false;
  const res = await fetch('/api/auth/check-duplicate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phoneNumber: cleanPhone }),
  });
  if (!res.ok) return false;
  const data = await res.json().catch(() => ({ exists: false }));
  return Boolean(data.exists);
}

export async function checkDuplicateCI(ciValue: string): Promise<boolean> {
  if (!ciValue) return false;
  const res = await fetch('/api/auth/check-duplicate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ciValue }),
  });
  if (!res.ok) return false;
  const data = await res.json().catch(() => ({ exists: false }));
  return Boolean(data.exists);
}

export async function createUserProfile(
  uid: string,
  data: Omit<UserProfile, 'uid' | 'createdAt' | 'status' | 'role'> & { ciName?: string }
) {
  // 본인인증 이름과 프로필 표시 이름이 다를 경우 보안 처리
  if (data.ciName && data.name !== data.ciName) {
    throw new Error('본인인증된 실명과 가입 이름이 일치하지 않습니다.');
  }

  const ref = doc(db, COLLECTIONS.USERS, uid);
  const isTargetAdmin = data.email === 'ilikefeeling@gmail.com';
  const role = isTargetAdmin ? 'admin' : 'user';
  const status = isTargetAdmin ? 'approved' : 'associate'; // 선 가입 후 승인 전략: 기본 '준회원(associate)'

  // ciName은 저장 시 제거해도 되지만 일단 삭제
  const { ciName, ...profileDataToSave } = data;

  const profileData = {
    ...profileDataToSave,
    uid,
    status,
    role,
    createdAt: serverTimestamp(),
  };

  await updateDoc(ref, profileData).catch(async () => {
    await setDoc(ref, profileData);
  });

  // 휴대폰 번호 중복 가입 방지 컬렉션 등록
  if (data.phoneNumber) {
    const cleanPhone = data.phoneNumber.replace(/[^0-9]/g, '');
    if (cleanPhone) {
      await setDoc(doc(db, 'phone_numbers', cleanPhone), { uid });
    }
  }

  // CI 값 중복 가입 방지 컬렉션 등록
  if (data.ciValue) {
    await setDoc(doc(db, 'ci_values', data.ciValue), { uid });
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.USERS, uid));
  if (!snap.exists()) return null;
  const d = snap.data();

  return {
    ...d,
    createdAt: (d.createdAt as Timestamp)?.toDate() ?? new Date(),
  } as UserProfile;
}

export async function getAllUsers(): Promise<UserProfile[]> {
  const q = query(
    collection(db, COLLECTIONS.USERS),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => {
    const data = d.data();
    return {
      ...data,
      uid: d.id,
      createdAt: (data.createdAt as Timestamp)?.toDate() ?? new Date(),
    } as UserProfile;
  });
}

export async function updateUserStatus(userId: string, newStatus: string, rejectionReason?: string) {
  const userRef = doc(db, COLLECTIONS.USERS, userId);
  const dataToUpdate: any = { status: newStatus };
  if (newStatus === 'rejected') {
    dataToUpdate.rejectionReason = rejectionReason || '면허증 정보가 일치하지 않거나 식별이 어렵습니다.';
  } else if (newStatus === 'approved') {
    dataToUpdate.rejectionReason = '';
  }
  await updateDoc(userRef, dataToUpdate);

  // 정회원 승인 완료 시 개인정보 최소 보관 원칙에 따라 면허증 사본 파일 자동 파기
  if (newStatus === 'approved') {
    const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
    if (idToken) {
      await fetch('/api/admin/purge-license', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ userId }),
      }).catch(() => {});
    }
  }
}

/* ─────────────── CASES ─────────────── */

export async function getCases(category?: string): Promise<CaseVideo[]> {
  let q = query(
    collection(db, COLLECTIONS.CASES),
    where('visibility', '!=', '비공개'),
    orderBy('visibility'),
    orderBy('createdAt', 'desc'),
    limit(30)
  );
  if (category && category !== '전체') {
    q = query(
      collection(db, COLLECTIONS.CASES),
      where('category', '==', category),
      where('visibility', '!=', '비공개'),
      orderBy('visibility'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
  }
  const snap = await getDocs(q);
  return snap.docs.map(d => docToCase(d));
}

export async function getCaseById(id: string): Promise<CaseVideo | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.CASES, id));
  if (!snap.exists()) return null;
  return docToCase(snap);
}

export async function getMyCases(userId: string): Promise<CaseVideo[]> {
  const q = query(
    collection(db, COLLECTIONS.CASES),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => docToCase(d));
}

// 검색 엔진용: 카테고리 1차 필터링 후 최대 100건 가져오기
export async function getAllCasesForSearch(category?: string): Promise<CaseVideo[]> {
  let q = query(
    collection(db, COLLECTIONS.CASES),
    where('visibility', '!=', '비공개'),
    orderBy('visibility'),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  if (category && category !== '전체') {
    q = query(
      collection(db, COLLECTIONS.CASES),
      where('category', '==', category),
      where('visibility', '!=', '비공개'),
      orderBy('visibility'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
  }
  const snap = await getDocs(q);
  return snap.docs.map(d => docToCase(d));
}

export async function incrementViews(caseId: string) {
  await updateDoc(doc(db, COLLECTIONS.CASES, caseId), {
    views: increment(1),
  });
}

export async function incrementCompletions(caseId: string) {
  await updateDoc(doc(db, COLLECTIONS.CASES, caseId), {
    completions: increment(1),
  });
}

export async function toggleLike(
  caseId: string,
  userId: string,
  isLiked: boolean,
  uploaderUserId?: string
) {
  await updateDoc(doc(db, COLLECTIONS.CASES, caseId), {
    likes: isLiked ? arrayRemove(userId) : arrayUnion(userId),
  });
  // 좋아요 추가 시 업로더에게 보상 (본인 케이스 제외)
  if (!isLiked && uploaderUserId && uploaderUserId !== userId) {
    awardLikeReward(uploaderUserId, userId, caseId).catch(console.error);
  }
}

/* ─────────────── CREATOR SUBSCRIPTIONS (무료 채널 구독) ─────────────── */

export async function getCreatorSubscriptionState(
  followerId: string | null,
  creatorId: string
): Promise<{ isSubscribed: boolean; subscriberCount: number }> {
  if (!creatorId) return { isSubscribed: false, subscriberCount: 0 };
  const countQ = query(
    collection(db, COLLECTIONS.CREATOR_SUBSCRIPTIONS),
    where('creatorId', '==', creatorId)
  );
  const [countSnap, subSnap] = await Promise.all([
    getCountFromServer(countQ).catch(() => null),
    followerId && followerId !== creatorId
      ? getDoc(doc(db, COLLECTIONS.CREATOR_SUBSCRIPTIONS, `${followerId}_${creatorId}`)).catch(() => null)
      : Promise.resolve(null),
  ]);
  return {
    isSubscribed: Boolean(subSnap && subSnap.exists()),
    subscriberCount: countSnap ? countSnap.data().count : 0,
  };
}

export async function toggleCreatorSubscription(
  followerId: string,
  creatorId: string,
  isSubscribed: boolean,
  creatorName?: string,
  creatorHospital?: string
): Promise<boolean> {
  if (!followerId || !creatorId || followerId === creatorId) return isSubscribed;
  const subRef = doc(db, COLLECTIONS.CREATOR_SUBSCRIPTIONS, `${followerId}_${creatorId}`);
  if (isSubscribed) {
    await deleteDoc(subRef);
    return false;
  }
  await setDoc(subRef, {
    followerId,
    creatorId,
    creatorName: creatorName || '',
    creatorHospital: creatorHospital || '',
    createdAt: serverTimestamp(),
  });
  return true;
}

export async function getSubscribedCreatorIds(followerId: string): Promise<string[]> {
  if (!followerId) return [];
  const q = query(
    collection(db, COLLECTIONS.CREATOR_SUBSCRIPTIONS),
    where('followerId', '==', followerId),
    limit(200)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => String(d.data().creatorId || ''))
    .filter(Boolean);
}

/* ─────────────── UPLOAD ─────────────── */

export async function uploadCaseVideo(
  file: File,
  userId: string,
  metadata: Omit<
    CaseVideo,
    | 'id'
    | 'userId'
    | 'userProfile'
    | 'videoUrl'
    | 'storageProvider'
    | 'storageKey'
    | 'thumbnailUrl'
    | 'duration'
    | 'views'
    | 'likes'
    | 'createdAt'
    | 'updatedAt'
  > & { duration?: number },
  userProfile: UserProfile,
  thumbnailFile: File | Blob | null,
  onProgress: (p: UploadProgress) => void,
  options?: { allowExtended30m?: boolean; idToken?: string }
): Promise<string> {
  try {
    onProgress({ phase: 'uploading', percent: 0 });
    const idToken =
      options?.idToken ?? (await auth.currentUser?.getIdToken().catch(() => undefined));

    const uploaded = await uploadVideoToBestStorage({
      file,
      userId,
      allowExtended30m: options?.allowExtended30m ?? false,
      idToken,
      onPercent: (pct) => onProgress({ phase: 'uploading', percent: pct }),
    });

    onProgress({ phase: 'processing', percent: 100 });

    let thumbnailUrl = '';
    if (thumbnailFile) {
      const thumbExt =
        thumbnailFile instanceof File
          ? thumbnailFile.name.split('.').pop()?.toLowerCase() || 'jpg'
          : 'jpg';
      const thumbRef = ref(storage, `thumbnails/${userId}/${Date.now()}_thumb.${thumbExt}`);
      await uploadBytes(thumbRef, thumbnailFile, {
        contentType: thumbnailFile.type || 'image/jpeg',
      });
      thumbnailUrl = await getDownloadURL(thumbRef);
    }

    const docData: any = {
      userId,
      userProfile: {
        name: userProfile.name,
        hospital: userProfile.hospital,
        region: userProfile.region,
      },
      ...metadata,
      videoUrl: uploaded.videoUrl,
      storageProvider: uploaded.provider,
      storageKey: uploaded.storageKey,
      thumbnailUrl,
      duration: Math.max(0, Math.round(metadata.duration ?? 0)),
      views: 0,
      likes: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (docData.clinical === undefined) {
      delete docData.clinical;
    }
    if (docData.chapters === undefined) {
      delete docData.chapters;
    }
    if (docData.subtitles === undefined) {
      delete docData.subtitles;
    }

    const docRef = await addDoc(collection(db, COLLECTIONS.CASES), docData);

    // 업로드 보상 지급 (48h pending — 현재 앱 단일 지급 주체)
    const userCreatedAt =
      userProfile.createdAt instanceof Date ? userProfile.createdAt : new Date();
    awardUploadReward(userId, docRef.id, userCreatedAt).catch(console.error);

    // 업로드 일회성 수수료 과금 (현재 전 구간 0 RAB 무료)
    import('./billingService').then(({ calculateUploadFeeRab }) => {
      const uploadFee = calculateUploadFeeRab(metadata.price || 0);
      if (uploadFee > 0) {
        import('./pointService').then(({ processUploadFee }) => {
          processUploadFee(userId, docRef.id, metadata.title, uploadFee).catch(console.error);
        });
      }
    });

    onProgress({ phase: 'done', percent: 100 });
    return docRef.id;
  } catch (error: any) {
    onProgress({ phase: 'error', percent: 0, error: error?.message || '업로드 실패' });
    throw error;
  }
}

export function updateCaseVideo(
  caseId: string,
  userId: string,
  metadata: Partial<Omit<CaseVideo, 'id' | 'userId' | 'userProfile' | 'videoUrl' | 'thumbnailUrl' | 'duration' | 'views' | 'likes' | 'createdAt' | 'updatedAt'>> & { duration?: number },
  file: File | null,
  oldVideoUrl: string | null,
  thumbnailFile: File | Blob | null,
  onProgress: (p: UploadProgress) => void
): Promise<void> {
  return new Promise(async (resolve, reject) => {
    try {
      if (file) {
        const ext = file.name.split('.').pop()?.toLowerCase();
        const path = `videos/${userId}/${Date.now()}.${ext}`;
        const storageRef = ref(storage, path);
        let contentType = file.type || 'video/mp4';
        if (ext === 'mov' || contentType === 'video/quicktime') {
          contentType = 'video/mp4';
        }
        
        const task = uploadBytesResumable(storageRef, file, { contentType });
        
        task.on(
          'state_changed',
          snapshot => {
            const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
            onProgress({ phase: 'uploading', percent: pct });
          },
          error => {
            onProgress({ phase: 'error', percent: 0, error: error.message });
            reject(error);
          },
          async () => {
            onProgress({ phase: 'processing', percent: 100 });
            const videoUrl = await getDownloadURL(task.snapshot.ref);
            
            if (oldVideoUrl) {
              try { await deleteObject(ref(storage, oldVideoUrl)); } catch(e) {}
            }
            
            const docData: any = { ...metadata, videoUrl, updatedAt: serverTimestamp() };
            if (thumbnailFile) {
              const thumbExt = thumbnailFile instanceof File ? thumbnailFile.name.split('.').pop()?.toLowerCase() || 'jpg' : 'jpg';
              const thumbRef = ref(storage, `thumbnails/${userId}/${Date.now()}_thumb.${thumbExt}`);
              await uploadBytes(thumbRef, thumbnailFile, { contentType: thumbnailFile.type || 'image/jpeg' });
              docData.thumbnailUrl = await getDownloadURL(thumbRef);
            }
            if (docData.clinical === undefined) delete docData.clinical;
            
            await updateDoc(doc(db, COLLECTIONS.CASES, caseId), docData);
            onProgress({ phase: 'done', percent: 100 });
            resolve();
          }
        );
      } else {
        onProgress({ phase: 'processing', percent: 50 });
        const docData: any = { ...metadata, updatedAt: serverTimestamp() };
        if (thumbnailFile) {
          const thumbExt = thumbnailFile instanceof File ? thumbnailFile.name.split('.').pop()?.toLowerCase() || 'jpg' : 'jpg';
          const thumbRef = ref(storage, `thumbnails/${userId}/${Date.now()}_thumb.${thumbExt}`);
          await uploadBytes(thumbRef, thumbnailFile, { contentType: thumbnailFile.type || 'image/jpeg' });
          docData.thumbnailUrl = await getDownloadURL(thumbRef);
        }
        if (docData.clinical === undefined) delete docData.clinical;
        await updateDoc(doc(db, COLLECTIONS.CASES, caseId), docData);
        onProgress({ phase: 'done', percent: 100 });
        resolve();
      }
    } catch (e: any) {
      onProgress({ phase: 'error', percent: 0, error: e.message });
      reject(e);
    }
  });
}

export async function quickUpdateCase(
  caseId: string,
  patch: { visibility?: CaseVideo['visibility']; price?: number }
) {
  await updateDoc(doc(db, COLLECTIONS.CASES, caseId), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCaseVideo(caseId: string, videoUrl: string) {
  try {
    if (videoUrl.startsWith('r2://')) {
      const storageKey = videoUrl.slice('r2://'.length);
      const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
      if (idToken && storageKey) {
        await fetch('/api/video/delete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ caseId, storageKey }),
        });
      }
    } else if (videoUrl) {
      const storageRef = ref(storage, videoUrl);
      await deleteObject(storageRef);
    }
  } catch (_) {}
  await deleteDoc(doc(db, COLLECTIONS.CASES, caseId));
}

/* ───────────────── LICENSE ───────────────── */

export function uploadLicenseFile(
  file: File,
  userId: string,
  onProgress: (p: UploadProgress) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const ext = file.name.split('.').pop();
    const path = `licenses/${userId}/${Date.now()}.${ext}`;
    const storageRef = ref(storage, path);
    const task = uploadBytesResumable(storageRef, file, { contentType: file.type });

    task.on(
      'state_changed',
      snapshot => {
        const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        onProgress({ phase: 'uploading', percent: pct });
      },
      error => {
        onProgress({ phase: 'error', percent: 0, error: error.message });
        reject(error);
      },
      async () => {
        onProgress({ phase: 'processing', percent: 100 });
        const url = await getDownloadURL(task.snapshot.ref);
        onProgress({ phase: 'done', percent: 100 });
        resolve(url);
      }
    );
  });
}

export async function submitLicenseForReview(
  userId: string, 
  licenseUrl: string, 
  additionalInfo?: {
    name?: string;
    phoneNumber?: string;
    hospital?: string;
    region?: string;
    licenseNumber?: string;
  }
) {
  const { serverTimestamp: st } = await import('firebase/firestore');
  const userRef = doc(db, COLLECTIONS.USERS, userId);
  
  const updateData: any = {
    licenseUrl,
    status: 'pending',
    licenseSubmittedAt: st(),
    rejectionReason: '',
  };

  if (additionalInfo) {
    if (additionalInfo.name) updateData.name = additionalInfo.name;
    if (additionalInfo.phoneNumber) updateData.phoneNumber = additionalInfo.phoneNumber;
    if (additionalInfo.hospital) updateData.hospital = additionalInfo.hospital;
    if (additionalInfo.region) updateData.region = additionalInfo.region;
    if (additionalInfo.licenseNumber) updateData.licenseNumber = additionalInfo.licenseNumber;
  }

  await updateDoc(userRef, updateData);
}

export function uploadGenericImage(file: File, folder: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const ext = file.name.split('.').pop() || 'jpg';
    const path = `${folder}/${Date.now()}_${Math.random().toString(36).substr(2, 5)}.${ext}`;
    const storageRef = ref(storage, path);
    const task = uploadBytesResumable(storageRef, file, { contentType: file.type || 'image/jpeg' });

    task.on(
      'state_changed',
      null,
      (error) => reject(error),
      async () => {
        const url = await getDownloadURL(task.snapshot.ref);
        resolve(url);
      }
    );
  });
}

/* ── CUSTOM MATERIALS ── */

const DEFAULT_MATERIALS = [
  'Osstem TS III', 'Dentium SuperLine', 'Straumann BLX', 'NeoBiotech', 'MegaGen AnyRidge',
  'Bio-Oss', 'OCS-B', 'Jason membrane', '3M Lava', 'Katana Zirconia', 'E.max', 'Cerec',
  'Fuji IX', 'RelyX U200', 'Emdogain', 'Geistlich Mucograft', 'OssBuilder', 'CollaTape',
  'Damon Clear', 'Invisalign', 'Incognito', 'Tomy', 'Dentaurum', 'Filtek Z350',
  'Tetric N-Ceram', 'Charisma', 'MTA', 'Cavit', 'Gutta Percha', 'SS Crown', 'NuSmile',
  'Fuji II LC', 'Ketac Molar', 'Formocresol', 'Surgicel', 'CollaPlug', 'Bone wax',
  'Vicryl 4-0', 'Nylon 5-0'
];

export async function getCustomMaterials(): Promise<string[]> {
  const ref = doc(db, 'settings', 'materials');
  const snap = await getDoc(ref);
  if (snap.exists()) {
    return snap.data().items ?? [];
  }
  // 기본 재료로 초기화
  const { setDoc } = await import('firebase/firestore');
  await setDoc(ref, { items: DEFAULT_MATERIALS });
  return DEFAULT_MATERIALS;
}

export async function addCustomMaterial(name: string): Promise<void> {
  const ref = doc(db, 'settings', 'materials');
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    const { setDoc } = await import('firebase/firestore');
    await setDoc(ref, { items: [...DEFAULT_MATERIALS, name] });
  } else {
    await updateDoc(ref, {
      items: arrayUnion(name)
    });
  }
}

export async function deleteCustomMaterial(name: string): Promise<void> {
  const ref = doc(db, 'settings', 'materials');
  await updateDoc(ref, {
    items: arrayRemove(name)
  });
}

/* ── helper ── */
function docToCase(snap: any): CaseVideo {
  const d = snap.data();
  return {
    ...d,
    id: snap.id,
    createdAt: (d.createdAt as Timestamp)?.toDate() ?? new Date(),
    updatedAt: (d.updatedAt as Timestamp)?.toDate() ?? new Date(),
  } as CaseVideo;
}
