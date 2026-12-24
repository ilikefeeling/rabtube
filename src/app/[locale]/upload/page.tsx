'use client';

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useDropzone } from 'react-dropzone';
import {
  Upload,
  CheckCircle,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Search,
  Info,
  Coins,
  X,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Film,
  ShieldCheck,
  Lock,
  Globe,
  Users,
  Wand2,
  Clock,
  FileVideo,
  FolderOpen,
  Smartphone,
  Glasses,
} from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/lib/AuthContext';
import { uploadCaseVideo, getCustomMaterials, getMyCases } from '@/lib/firebaseService';
import { calculateKrwSettlement, formatKrw } from '@/lib/settlementService';
import { generateVideoThumbnails, dataURItoBlob, drawTextOnImage } from '@/lib/videoUtils';
import {
  evaluateVideoGate,
  formatBytes,
  sortVideoClipsByTime,
  VIDEO_LIMIT_POLICY,
} from '@/lib/videoGate';
import SimpleSurgeryEditor, { type SimpleEditorOutput } from '@/components/editor/SimpleSurgeryEditor';
import SubtitleEditorCard from '@/components/upload/SubtitleEditorCard';
import {
  groupClipsBySurgerySession,
  type AiGlassesPresetId,
  type SurgeryClipSession,
} from '@/lib/aiGlassesPresets';
import {
  deleteVideoDraft,
  getVideoDraftById,
  markDraftPublished,
} from '@/lib/draftService';
import { resolveDraftVideoUrl } from '@/lib/videoStorageProvider';
import { DIAGNOSIS_OPTIONS, TECHNIQUE_OPTIONS } from '@/lib/clinicalPresets';
import { SYSTEMIC_CONDITIONS, KRW_POLICY } from '@/types';
import type {
  CaseCategory,
  Difficulty,
  Visibility,
  UploadProgress,
  BoneClassification,
  PatientAgeRange,
  SystemicCondition,
  VideoChapter,
  VideoSubtitles,
  VideoDraft,
} from '@/types';

const CATEGORIES: CaseCategory[] = ['임플란트', '보철', '치주', '교정', '보존', '소아', '구강외과'];
const BONE_CLASSES: BoneClassification[] = ['Class I', 'Class II', 'Class III', 'Class IV', '해당없음'];
const PATIENT_AGES: PatientAgeRange[] = ['10대', '20대', '30대', '40대', '50대', '60대', '70대이상'];
const PRESET_TAGS = [
  '즉시식립',
  '골이식',
  'GBR',
  '상악동거상',
  '발치후즉시',
  '전치부',
  '구치부',
  '지르코니아',
  '라미네이트',
  '레진',
  '인레이',
  '의치',
  '근관치료',
  '치은이식',
];

/**
 * 향후 별도 개발될 AI 영상 자동 편집기 연동 계약 (Extension Slot)
 * 외부 편집기 웹앱 / 워커가 편집 완료 영상을 반환할 때 이 인터페이스로 주입됩니다.
 */
interface AiAutoEditorResult {
  editedFile: File;
  suggestedTitle?: string;
  suggestedDescription?: string;
  suggestedTags?: string[];
  suggestedCategory?: CaseCategory;
}

type UploadStep = 0 | 1 | 2 | 3 | 4;

function formatDuration(sec: number | null): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '--:--';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function UploadPage() {
  const t = useTranslations('Upload');
  const tCat = useTranslations('HomePage');
  const { user, profile, loading: authLoading } = useAuth();
  const router = useRouter();
  void router;

  const getCatLabel = (key: string) => {
    switch (key) {
      case '임플란트': return tCat('cat_implant');
      case '보철': return tCat('cat_prosthetics');
      case '치주': return tCat('cat_perio');
      case '교정': return tCat('cat_ortho');
      case '보존': return tCat('cat_cons');
      case '소아': return tCat('cat_pedo');
      case '구강외과': return tCat('cat_surgery');
      default: return key;
    }
  };

  // Wizard Step: 0=파일 선택(유튜브형) -> 1=영상 확인 & AI 편집 선택 -> 2=세부정보 -> 3=가격·공개·동의
  const [step, setStep] = useState<UploadStep>(0);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [allowExtended30m, setAllowExtended30m] = useState(false);
  const [selectedClips, setSelectedClips] = useState<File[]>([]);
  const [chapters, setChapters] = useState<VideoChapter[]>([]);
  const [subtitles, setSubtitles] = useState<VideoSubtitles>({});
  const [glassesPreset, setGlassesPreset] = useState<AiGlassesPresetId>('meta_rayban');
  const [folderSessions, setFolderSessions] = useState<SurgeryClipSession[]>([]);
  const [activeDraft, setActiveDraft] = useState<VideoDraft | null>(null);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [completedStats, setCompletedStats] = useState<{ count: number; paidCount: number; minutes: number } | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [videoDurationSec, setVideoDurationSec] = useState<number | null>(null);
  const [progress, setProgress] = useState<UploadProgress>({ phase: 'idle', percent: 0 });

  const [thumbnails, setThumbnails] = useState<string[]>([]);
  const [selectedThumbnailIndex, setSelectedThumbnailIndex] = useState<number>(0);
  const [customThumbnail, setCustomThumbnail] = useState<File | null>(null);
  const [customThumbUrl, setCustomThumbUrl] = useState<string | null>(null);
  const [isGeneratingThumbnails, setIsGeneratingThumbnails] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [title, setTitle] = useState('');
  const [thumbnailText, setThumbnailText] = useState('');
  const [thumbnailTextSize, setThumbnailTextSize] = useState<'medium' | 'large' | 'xlarge'>('large');
  const [thumbnailTextColor, setThumbnailTextColor] = useState<string>('#FFFFFF');
  const [thumbnailBgColor, setThumbnailBgColor] = useState<string>('rgba(15, 23, 42, 0.85)');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CaseCategory | ''>('');
  const [toothNumber, setToothNumber] = useState('');
  const [tags, setTags] = useState('');
  const handleTagClick = (tag: string) => {
    const currentTags = tags.split(',').map((item) => item.trim()).filter(Boolean);
    const newTags = currentTags.includes(tag)
      ? currentTags.filter((item) => item !== tag)
      : [...currentTags, tag];
    setTags(newTags.join(', '));
  };
  const [difficulty, setDifficulty] = useState<Difficulty>('중급');
  const [visibility, setVisibility] = useState<Visibility>('회원전용');
  const [allowStudentAccess, setAllowStudentAccess] = useState<boolean>(false);
  const [priceKrw, setPriceKrw] = useState<number>(KRW_POLICY.DEFAULT_CASE_PRICE_KRW);
  const [consentAgreed, setConsentAgreed] = useState(false);

  // 치아 번호 선택형 관련 State
  const [isToothModalOpen, setIsToothModalOpen] = useState(false);
  const [selectedTeeth, setSelectedTeeth] = useState<string[]>([]);
  const [toothTab, setToothTab] = useState<'permanent' | 'deciduous'>('permanent');

  // Clinical State
  const [isClinicalOpen, setIsClinicalOpen] = useState(false);
  const [diagnosis, setDiagnosis] = useState<string[]>([]);
  const [technique, setTechnique] = useState<string[]>([]);

  // 사용 재료 선택형 관련 State
  const [customMaterialsList, setCustomMaterialsList] = useState<string[]>([]);
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>([]);
  const [materialSearch, setMaterialSearch] = useState('');

  const filteredMaterials = customMaterialsList.filter((m) =>
    m.toLowerCase().includes(materialSearch.toLowerCase())
  );

  const [boneClassification, setBoneClassification] = useState<BoneClassification | ''>('');
  const [patientAge, setPatientAge] = useState<PatientAgeRange | ''>('');
  const [patientGender, setPatientGender] = useState<'남' | '여' | ''>('');
  const [systemicConditions, setSystemicConditions] = useState<SystemicCondition[]>([]);

  // 팝업 면책동의 State
  const [isPolicyModalOpen, setIsPolicyModalOpen] = useState(false);

  // 재료 목록 불러오기 (로그인 사용자만 Firestore settings/materials 조회)
  useEffect(() => {
    if (!user) return;
    getCustomMaterials()
      .then((list) => setCustomMaterialsList(list))
      .catch(console.error);
  }, [user]);

  // Phase 3: ?draftId=... 로 진입 시 모바일·AI 안경 초안 자동 복원
  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const draftId = params.get('draftId');
    if (!draftId) return;

    let cancelled = false;
    setLoadingDraft(true);
    setDraftError(null);

    (async () => {
      try {
        const draft = await getVideoDraftById(draftId);
        if (!draft) {
          throw new Error('해당 초안을 찾을 수 없거나 48시간이 지나 만료되었습니다.');
        }
        if (cancelled) return;
        setActiveDraft(draft);
        setGlassesPreset(draft.glassesPreset);
        if (draft.title) setTitle(draft.title);
        if (draft.category) setCategory(draft.category);
        if (draft.toothNumber) setToothNumber(draft.toothNumber);
        if (draft.memo) setDescription(draft.memo);

        const idToken = await user.getIdToken().catch(() => undefined);
        const playableUrl = await resolveDraftVideoUrl(
          draft.id,
          draft.videoUrl,
          draft.storageProvider,
          idToken
        );
        const res = await fetch(playableUrl);
        if (!res.ok) throw new Error('초안 영상 파일을 불러오지 못했습니다.');
        const blob = await res.blob();
        const restoredFile = new File([blob], draft.fileName || 'draft.mp4', {
          type: blob.type || 'video/mp4',
          lastModified: draft.createdAt.getTime(),
        });
        if (cancelled) return;
        setSelectedClips([restoredFile]);
        setFile(restoredFile);
        if (draft.durationSec > 0) setVideoDurationSec(draft.durationSec);
        setStep(1);
        setIsEditorOpen(true);
      } catch (err: any) {
        if (!cancelled) {
          setDraftError(err?.message || '초안 복원 중 오류가 발생했습니다.');
        }
      } finally {
        if (!cancelled) setLoadingDraft(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleFolderPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0) return;
    const grouped = groupClipsBySurgerySession(fileList, 20);
    if (grouped.length === 0) {
      alert('선택한 폴더에서 지원되는 영상 파일(MP4, MOV, WEBM, AVI)을 찾지 못했습니다.');
      return;
    }
    if (grouped.length === 1) {
      setFolderSessions([]);
      handleSelectVideoFiles(grouped[0].clips);
      return;
    }
    setFolderSessions(grouped);
  };

  // 영상 ObjectURL 생성 & 재생 시간(duration) 추출
  useEffect(() => {
    if (!file) {
      setVideoPreviewUrl(null);
      setVideoDurationSec(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setVideoPreviewUrl(url);

    let cancelled = false;
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      if (!cancelled && Number.isFinite(probe.duration) && probe.duration > 0) {
        setVideoDurationSec(probe.duration);
      }
    };
    probe.src = url;

    return () => {
      cancelled = true;
      probe.removeAttribute('src');
      probe.load();
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // 커스텀 썸네일 ObjectURL 생성 & 정리
  useEffect(() => {
    if (!customThumbnail) {
      setCustomThumbUrl(null);
      return;
    }
    const url = URL.createObjectURL(customThumbnail);
    setCustomThumbUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [customThumbnail]);

  // 영상 파일 변경 시 썸네일 추출
  useEffect(() => {
    if (file) {
      setIsGeneratingThumbnails(true);
      generateVideoThumbnails(file).then((urls) => {
        setThumbnails(urls);
        setIsGeneratingThumbnails(false);
        setSelectedThumbnailIndex(0);
        setCustomThumbnail(null);
      });
    } else {
      setThumbnails([]);
      setCustomThumbnail(null);
    }
  }, [file]);

  const toggleTooth = (tooth: string) => {
    if (selectedTeeth.includes(tooth)) {
      setSelectedTeeth(selectedTeeth.filter((item) => item !== tooth));
    } else {
      setSelectedTeeth([...selectedTeeth, tooth]);
    }
  };

  const toggleMaterial = (m: string) => {
    if (selectedMaterials.includes(m)) {
      setSelectedMaterials(selectedMaterials.filter((item) => item !== m));
    } else {
      setSelectedMaterials([...selectedMaterials, m]);
    }
  };

  const handleCategoryChange = (cat: CaseCategory | '') => {
    setCategory(cat);
    setDiagnosis([]);
    setTechnique([]);
  };

  const toggleMultiSelect = <T extends string>(val: T, list: T[], setList: (l: T[]) => void) => {
    if (list.includes(val)) setList(list.filter((item) => item !== val));
    else setList([...list, val]);
  };

  const handleSelectVideoFiles = useCallback((selectedFiles: File[]) => {
    const sorted = sortVideoClipsByTime(selectedFiles);
    const primary = sorted[0];
    if (!primary) return;
    setSelectedClips(sorted);
    setFile(primary);
    setChapters([]);
    setSubtitles({});
    setIsEditorOpen(sorted.length > 1);
    setTitle((prev) => {
      if (prev.trim()) return prev;
      return primary.name.replace(/\.[^/.]+$/, '').slice(0, 80);
    });
    setStep(1);
  }, []);

  /**
   * 초간단 AI 수술 영상 편집기 완료 핸들러
   */
  const handleApplySimpleEditorResult = useCallback((result: SimpleEditorOutput) => {
    setFile(result.editedFile);
    setSelectedClips([result.editedFile]);
    setVideoDurationSec(result.durationSec);
    setChapters(result.chapters);
    setIsEditorOpen(false);
    setStep(2);
  }, []);

  const handleApplyAutoEditedVideo = useCallback((result: AiAutoEditorResult) => {
    setFile(result.editedFile);
    setSelectedClips([result.editedFile]);
    if (result.suggestedTitle) setTitle(result.suggestedTitle);
    if (result.suggestedDescription) setDescription(result.suggestedDescription);
    if (result.suggestedTags?.length) setTags(result.suggestedTags.join(', '));
    if (result.suggestedCategory) setCategory(result.suggestedCategory);
    setIsEditorOpen(false);
    setStep(2);
  }, []);

  void handleApplyAutoEditedVideo;

  const onDrop = useCallback(
    (accepted: File[]) => {
      if (accepted.length > 0) handleSelectVideoFiles(accepted);
    },
    [handleSelectVideoFiles]
  );

  const { getRootProps, getInputProps, isDragActive, open: openFilePicker } = useDropzone({
    onDrop,
    accept: {
      'video/mp4': ['.mp4'],
      'video/quicktime': ['.mov'],
      'video/webm': ['.webm'],
      'video/x-msvideo': ['.avi'],
    },
    maxSize: VIDEO_LIMIT_POLICY.RAW_INPUT_MAX_SIZE_BYTES, // 로컬 편집 입력 원본 최대 2GB
    maxFiles: 10, // AI 안경 다중 분할 클립 일괄 드롭 지원
    noClick: false,
  });

  const handleResetFile = () => {
    if (isUploading || isDone) return;
    setFile(null);
    setSelectedClips([]);
    setChapters([]);
    setSubtitles({});
    setStep(0);
    setIsEditorOpen(false);
  };

  const gateResult = useMemo(() => {
    if (!file) return null;
    return evaluateVideoGate(file, videoDurationSec, allowExtended30m);
  }, [file, videoDurationSec, allowExtended30m]);

  const canDirectUpload = Boolean(
    file && selectedClips.length <= 1 && gateResult?.pass
  );

  const handleSubmit = async () => {
    if (!file) {
      alert('동영상 파일을 선택해 주세요.');
      return;
    }
    if (!user) {
      alert('로그인이 필요합니다.');
      return;
    }
    if (!profile) {
      alert('원장님의 프로필 정보를 불러오는 중입니다. 잠시만 기다려 주세요.');
      return;
    }
    if (!title.trim()) {
      alert('케이스 제목을 입력해 주세요.');
      setStep(2);
      return;
    }
    if (!category) {
      alert('케이스 카테고리를 선택해 주세요.');
      setStep(2);
      return;
    }
    if (!consentAgreed) {
      alert(`${t('policy_modal_title')}에 동의해 주세요.`);
      return;
    }
    if (priceKrw < KRW_POLICY.MIN_CASE_PRICE_KRW || priceKrw > KRW_POLICY.MAX_CASE_PRICE_KRW) {
      alert(`열람 가격은 최소 ${formatKrw(KRW_POLICY.MIN_CASE_PRICE_KRW)}에서 ${formatKrw(KRW_POLICY.MAX_CASE_PRICE_KRW)} 사이여야 합니다.`);
      return;
    }

    const submitGate = evaluateVideoGate(file, videoDurationSec, allowExtended30m);
    if (!submitGate.pass) {
      alert(
        `${submitGate.reasons.join('\n')}\n\n1단계 초간단 AI 수술 영상 편집기에서 구간 컷·배속·압축 후 업로드해 주세요.`
      );
      setStep(1);
      return;
    }

    setIsSubmitting(true);
    setProgress({ phase: 'uploading', percent: 0 });

    let thumbnailFile: Blob | File | null = null;

    try {
      const overlayOptions = {
        textSize: thumbnailTextSize,
        textColor: thumbnailTextColor,
        bgColor: thumbnailBgColor,
      };

      if (selectedThumbnailIndex === 3 && customThumbnail) {
        if (thumbnailText.trim()) {
          const customUrl = URL.createObjectURL(customThumbnail);
          const mergedDataUri = await drawTextOnImage(customUrl, thumbnailText, overlayOptions);
          URL.revokeObjectURL(customUrl);
          thumbnailFile = dataURItoBlob(mergedDataUri);
        } else {
          thumbnailFile = customThumbnail;
        }
      } else if (thumbnails[selectedThumbnailIndex]) {
        let sourceImage = thumbnails[selectedThumbnailIndex];
        if (thumbnailText.trim()) {
          sourceImage = await drawTextOnImage(sourceImage, thumbnailText, overlayOptions);
        }
        thumbnailFile = dataURItoBlob(sourceImage);
      }
    } catch (err) {
      console.warn('Failed to overlay subtitle on thumbnail, fallback to original', err);
      if (selectedThumbnailIndex === 3 && customThumbnail) {
        thumbnailFile = customThumbnail;
      } else if (thumbnails[selectedThumbnailIndex]) {
        thumbnailFile = dataURItoBlob(thumbnails[selectedThumbnailIndex]);
      }
    }

    try {
      const clinical: any = {
        diagnosis,
        technique,
        materials: selectedMaterials,
        systemicConditions,
      };
      if (boneClassification) clinical.boneClassification = boneClassification;
      if (patientAge) clinical.patientAge = patientAge;
      if (patientGender) clinical.patientGender = patientGender;

      const hasClinicalData =
        diagnosis.length > 0 ||
        technique.length > 0 ||
        selectedMaterials.length > 0 ||
        boneClassification ||
        patientAge ||
        patientGender ||
        systemicConditions.length > 0;

      const idToken = await user.getIdToken().catch(() => undefined);

      const cleanSubtitles: VideoSubtitles | undefined =
        subtitles.ko?.trim() || subtitles.en?.trim()
          ? {
              ...(subtitles.ko?.trim() ? { ko: subtitles.ko.trim() } : {}),
              ...(subtitles.en?.trim() ? { en: subtitles.en.trim() } : {}),
            }
          : undefined;

      await uploadCaseVideo(
        file,
        user.uid,
        {
          title,
          description,
          category: category as CaseCategory,
          toothNumber,
          tags: tags.split(',').map((item) => item.trim()).filter(Boolean),
          difficulty: difficulty as Difficulty,
          visibility: visibility as Visibility,
          allowStudentAccess,
          price: priceKrw,
          priceKrw,
          duration: Math.max(0, Math.round(videoDurationSec || 0)),
          chapters: chapters.length > 0 ? chapters : undefined,
          subtitles: cleanSubtitles,
          clinical: hasClinicalData ? clinical : undefined,
          consentAgreed,
        },
        profile,
        thumbnailFile,
        (p) => setProgress(p),
        { allowExtended30m, idToken }
      );

      // 초안함에서 이어서 게시한 경우 임시 초안 정리 (스토리지 비용 절감)
      if (activeDraft) {
        markDraftPublished(activeDraft.id).catch(() => {});
        deleteVideoDraft(activeDraft).catch(() => {});
        setActiveDraft(null);
      }

      setIsSubmitting(false);
      setStep(4);
      getMyCases(user.uid)
        .then((list) => {
          const totalSec = list.reduce((sum, item) => sum + (Number(item.duration) || 0), 0);
          const paidCount = list.filter((item) => Number(item.price || 0) > 0).length;
          setCompletedStats({ count: list.length, paidCount, minutes: Math.floor(totalSec / 60) });
        })
        .catch(() => {});
    } catch (e: any) {
      setProgress({ phase: 'error', percent: 0, error: e.message });
      setIsSubmitting(false);
    }
  };

  const handleStartAnotherUpload = () => {
    setFile(null);
    setSelectedClips([]);
    setChapters([]);
    setSubtitles({});
    setIsEditorOpen(false);
    setAllowExtended30m(false);
    setTitle('');
    setDescription('');
    setToothNumber('');
    setSelectedTeeth([]);
    setTags('');
    setThumbnailText('');
    setThumbnails([]);
    setCustomThumbnail(null);
    setSelectedThumbnailIndex(0);
    setDiagnosis([]);
    setTechnique([]);
    setSelectedMaterials([]);
    setBoneClassification('');
    setPatientAge('');
    setPatientGender('');
    setSystemicConditions([]);
    setProgress({ phase: 'idle', percent: 0 });
    setCompletedStats(null);
    setStep(0);
  };

  const isUploading = progress.phase === 'uploading' || progress.phase === 'processing' || isSubmitting;
  const isDone = progress.phase === 'done';
  const isError = progress.phase === 'error';
  const settlementPreview = useMemo(() => calculateKrwSettlement(priceKrw), [priceKrw]);

  // 대용량 영상 업로드 중 실수 이탈 방지 (P2-1)
  useEffect(() => {
    if (!isUploading) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isUploading]);

  const activeThumbPreview = useMemo(() => {
    if (selectedThumbnailIndex === 3 && customThumbUrl) return customThumbUrl;
    return thumbnails[selectedThumbnailIndex] || null;
  }, [selectedThumbnailIndex, customThumbUrl, thumbnails]);

  const canGoStep3 = Boolean(file && title.trim() && category);

  const STEPS: { id: UploadStep; label: string }[] = [
    { id: 1, label: '영상 확인 · AI 편집' },
    { id: 2, label: '세부정보' },
    { id: 3, label: '가격 · 공개 설정' },
  ];

  // 비로그인 상태 진입 시 즉시 카카오 간편 로그인 게이트 안내 (P0-2)
  if (!authLoading && !user) {
    return (
      <div className="min-h-[calc(100vh-56px)] bg-[#EDF2F7] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border-2 border-[#94A3B8] shadow-xl p-7 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-[#EEF3F8] text-[#0B1F3A] flex items-center justify-center mx-auto">
            <Upload size={26} aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-extrabold text-[#0B1F3A]">
              로그인 후 영상을 업로드하세요
            </h1>
            <p className="text-xs sm:text-sm text-[#516178] leading-relaxed">
              카카오 계정으로 3초 만에 시작할 수 있으며, 업로드 수수료는 ₩0 무료입니다.
            </p>
          </div>
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                window.location.href = '/api/auth/kakao/login';
              }}
              className="w-full py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-opacity hover:opacity-95"
              style={{ backgroundColor: '#FEE500', color: '#000000' }}
            >
              <span>카카오로 3초 만에 시작하기</span>
            </button>
            <Link
              href="/"
              className="block w-full py-2.5 rounded-xl bg-white hover:bg-[#F7F9FB] border border-[#CBD5E1] text-[#516178] text-xs font-semibold transition-colors"
            >
              피드로 돌아가기
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-56px)] bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6">
      <style
        dangerouslySetInnerHTML={{
          __html: `
            input::-webkit-outer-spin-button,
            input::-webkit-inner-spin-button {
              -webkit-appearance: none;
              margin: 0;
            }
            input[type=number] {
              -moz-appearance: textfield;
            }
          `,
        }}
      />

      {/* YouTube Studio Style Centered Upload Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="동영상 업로드"
        className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border-2 border-[#94A3B8] overflow-hidden flex flex-col max-h-[calc(100vh-92px)] overscroll-contain"
      >
        {/* Top Modal Header */}
        <div className="px-5 sm:px-6 h-14 sm:h-16 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
              {step === 0 ? '동영상 업로드' : title.trim() || file?.name || '동영상 업로드'}
            </h1>
            {file && (
              <span
                className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                  isDone
                    ? 'bg-teal-50 text-teal-700 border border-teal-200'
                    : isUploading
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {isDone
                  ? '게시 완료'
                  : isUploading
                  ? `업로드 중 ${progress.percent}%`
                  : '초안 작성 중'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowIosGuide((v) => !v)}
              title={t('iphone_notice_title')}
              className="p-2 rounded-full text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            >
              <Info size={18} />
            </button>
            <Link
              href={isUploading ? '#' : '/my'}
              onClick={(e) => {
                if (isUploading) e.preventDefault();
              }}
              aria-label="닫기"
              className={`p-2 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors ${
                isUploading ? 'opacity-40 pointer-events-none' : ''
              }`}
            >
              <X size={20} />
            </Link>
          </div>
        </div>

        {/* Optional Collapsible iPhone High-Compatibility Tip Banner */}
        {showIosGuide && (
          <div className="px-5 sm:px-6 py-3 bg-blue-50 border-b border-blue-100 flex items-start justify-between gap-3 shrink-0">
            <div className="text-xs text-blue-800 leading-relaxed">
              <strong className="font-bold flex items-center gap-1.5 mb-0.5">
                <AlertCircle size={14} /> {t('iphone_notice_title')}
              </strong>
              아이폰 카메라 기본 설정(고효율) 영상은 윈도우 PC에서 재생되지 않을 수 있습니다.{' '}
              <strong>[설정] ➔ [카메라] ➔ [포맷] ➔ &apos;높은 호환성&apos;</strong> 설정을 권장합니다.
            </div>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="text-blue-500 hover:text-blue-700 p-1 shrink-0"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Stepper Bar (Steps 1 ~ 3) */}
        {step > 0 && step < 4 && (
          <div className="px-5 sm:px-8 py-3.5 border-b border-slate-100 bg-slate-50/70 shrink-0">
            <div className="flex items-center justify-between max-w-2xl mx-auto">
              {STEPS.map((s, idx) => {
                const isActive = step === s.id;
                const isCompleted = step > s.id;
                const isClickable =
                  !isUploading &&
                  !isDone &&
                  (s.id === 1 || s.id === 2 || (s.id === 3 && canGoStep3));

                return (
                  <div key={s.id} className="flex items-center flex-1 last:flex-none">
                    <button
                      type="button"
                      disabled={!isClickable}
                      onClick={() => {
                        if (isClickable) setStep(s.id);
                      }}
                      className={`flex items-center gap-2 group transition-colors ${
                        isClickable ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center transition-colors ${
                          isActive
                            ? 'bg-slate-900 text-white shadow-sm'
                            : isCompleted
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        {isCompleted ? '✓' : idx + 1}
                      </span>
                      <span
                        className={`text-xs sm:text-sm font-semibold whitespace-nowrap ${
                          isActive
                            ? 'text-slate-900'
                            : isCompleted
                            ? 'text-teal-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {s.label}
                      </span>
                    </button>
                    {idx < STEPS.length - 1 && (
                      <div
                        className={`flex-1 h-0.5 mx-3 rounded-full ${
                          step > s.id ? 'bg-teal-500' : 'bg-slate-200'
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================
            BODY CONTENT (Scrollable)
        ================================================================ */}
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {/* --------------------------------------------------------------
              STEP 0: YouTube Studio Clean Drag & Drop Screen
          -------------------------------------------------------------- */}
          {step === 0 && (
            <div className="min-h-[480px] sm:min-h-[540px] flex flex-col justify-between px-6 py-8 sm:py-10">
              <div
                {...getRootProps()}
                className={`flex-1 flex flex-col items-center justify-center text-center rounded-2xl transition-colors cursor-pointer py-8 px-4 ${
                  isDragActive
                    ? 'bg-teal-50/70 ring-2 ring-dashed ring-teal-600'
                    : 'hover:bg-[#F7F9FB]'
                }`}
              >
                <input {...getInputProps()} />

                {/* Signature YouTube-style circular icon */}
                <div
                  className={`w-32 h-32 sm:w-36 sm:h-36 rounded-full flex items-center justify-center mb-7 transition-colors duration-200 ${
                    isDragActive
                      ? 'bg-teal-100 text-teal-700'
                      : 'bg-[#EEF3F8] text-[#516178] hover:bg-slate-200/80'
                  }`}
                >
                  <Upload size={50} strokeWidth={2} aria-hidden="true" />
                </div>

                <p className="text-base sm:text-lg font-bold text-[#0B1F3A] mb-1.5">
                  {isDragActive
                    ? '여기에 동영상 파일을 놓아주세요'
                    : '동영상 파일을 드래그 앤 드롭하여 업로드'}
                </p>
                <p className="text-xs sm:text-sm text-[#516178] mb-7">
                  MP4, MOV, WEBM, AVI 지원 (최종 게시 기본 15분·450MB / 고난도 예외 30분·900MB) · AI 안경 분할 클립 다중 선택 가능
                </p>

                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openFilePicker();
                    }}
                    className="px-7 py-2.5 rounded-full bg-[#0B1F3A] hover:bg-[#132E52] text-white text-sm font-bold transition-colors cursor-pointer"
                  >
                    파일 선택 (다중 클립 가능)
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      folderInputRef.current?.click();
                    }}
                    className="px-5 py-2.5 rounded-full bg-white hover:bg-teal-50 border-2 border-[#0B1F3A] text-[#0B1F3A] text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <FolderOpen size={15} className="text-teal-700" />
                    AI 안경 폴더 불러오기
                  </button>

                  <Link
                    href="/upload/quick"
                    onClick={(e) => e.stopPropagation()}
                    className="px-4 py-2.5 rounded-full bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Smartphone size={14} className="text-teal-700" />
                    모바일 빠른 전송
                  </Link>
                </div>

                {/* Hidden folder directory picker for AI glasses DCIM / USB import */}
                <input
                  ref={folderInputRef}
                  type="file"
                  multiple
                  {...({ webkitdirectory: '', directory: '' } as any)}
                  onChange={handleFolderPicked}
                  className="hidden"
                />

                {loadingDraft && (
                  <div className="mt-5 px-4 py-2.5 rounded-xl bg-teal-50 border border-teal-200 text-xs font-bold text-teal-900">
                    모바일·AI 안경 초안을 편집기로 불러오는 중입니다…
                  </div>
                )}

                {draftError && (
                  <div className="mt-5 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                    {draftError}
                  </div>
                )}

                {/* AI Glasses Folder Auto-Grouped Surgery Sessions */}
                {folderSessions.length > 0 && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-6 w-full max-w-2xl text-left rounded-2xl border-2 border-teal-600 bg-white p-4 space-y-3 shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-extrabold text-[#0B1F3A] flex items-center gap-1.5">
                        <Glasses size={15} className="text-teal-700" />
                        폴더에서 {folderSessions.length}개의 수술 세션을 자동 분류했습니다
                      </p>
                      <button
                        type="button"
                        onClick={() => setFolderSessions([])}
                        className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        닫기
                      </button>
                    </div>
                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {folderSessions.map((sess) => (
                        <button
                          key={sess.id}
                          type="button"
                          onClick={() => {
                            setFolderSessions([]);
                            handleSelectVideoFiles(sess.clips);
                          }}
                          className="w-full text-left p-3 rounded-xl bg-[#F8FAFC] hover:bg-teal-50 border border-slate-200 hover:border-teal-400 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-[#0B1F3A]">
                              {sess.dateLabel} · {sess.timeRangeLabel}
                            </p>
                            <p className="text-[11px] text-[#516178] mt-0.5 tabular-nums">
                              분할 클립 {sess.clips.length}개 · 총 {formatBytes(sess.totalSizeBytes)}
                            </p>
                          </div>
                          <span className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-[11px] font-bold shrink-0">
                            편집기 열기 →
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Active badge for integrated Simple Surgery Editor */}
                <div className="mt-7 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-teal-50 border border-teal-200 text-[11px] sm:text-xs font-semibold text-teal-900">
                  <Sparkles size={13} className="text-teal-600" aria-hidden="true" />
                  <span>온디바이스 AI 얼굴 블러 · 초간단 수술 편집기 내장</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-teal-600 text-white text-[10px] font-bold">
                    사용 가능
                  </span>
                </div>
              </div>

              {/* YouTube-style quiet legal notice footer */}
              <div className="pt-6 text-center text-[11px] sm:text-xs text-slate-400 leading-relaxed space-y-1">
                <p>
                  RabTube에 동영상을 제출하면{' '}
                  <button
                    type="button"
                    onClick={() => setIsPolicyModalOpen(true)}
                    className="text-teal-600 hover:underline font-medium"
                  >
                    서비스 약관 및 환자 개인정보 보호 가이드
                  </button>
                  에 동의하게 됩니다.
                </p>
                <p>
                  환자 안면·성명 등 개인정보가 노출되거나 타인의 저작권을 침해하는 영상은 게시가 제한될 수 있습니다.
                </p>
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------
              STEP 1: 15분/30분 사전 게이트 + 초간단 AI 수술 영상 편집기
          -------------------------------------------------------------- */}
          {step === 1 && file && isEditorOpen && (
            <SimpleSurgeryEditor
              clips={selectedClips.length > 0 ? selectedClips : [file]}
              allowExtended30m={allowExtended30m}
              initialPreset={glassesPreset}
              onCancel={() => setIsEditorOpen(false)}
              onComplete={handleApplySimpleEditorResult}
            />
          )}

          {step === 1 && file && !isEditorOpen && (
            <div className="p-5 sm:p-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left: Video Preview Card + Gate Status */}
                <div className="lg:col-span-6 space-y-3">
                  <div className="rounded-xl overflow-hidden bg-slate-950 aspect-video border border-slate-200 shadow-sm relative">
                    {videoPreviewUrl ? (
                      <video
                        src={videoPreviewUrl}
                        controls
                        playsInline
                        onLoadedMetadata={(e) => {
                          const dur = e.currentTarget.duration;
                          if (Number.isFinite(dur)) setVideoDurationSec(dur);
                        }}
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <Film size={32} />
                      </div>
                    )}
                  </div>

                  <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 truncate flex items-center gap-1.5">
                        <FileVideo size={14} className="text-teal-600 shrink-0" />
                        <span className="truncate">
                          {selectedClips.length > 1
                            ? `${file.name} 외 ${selectedClips.length - 1}개 클립`
                            : file.name}
                        </span>
                      </p>
                      <div className="flex items-center gap-2.5 text-[11px] text-slate-500 mt-1 tabular-nums">
                        <span>{formatBytes(file.size)}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock size={11} />
                          {formatDuration(videoDurationSec)}
                        </span>
                        {gateResult?.estimatedBitrateMbps && (
                          <>
                            <span>·</span>
                            <span>약 {gateResult.estimatedBitrateMbps} Mbps</span>
                          </>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetFile}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 shrink-0 transition-colors cursor-pointer"
                    >
                      파일 변경
                    </button>
                  </div>

                  {/* Duration & Size Gate Inspection Box */}
                  {gateResult && (
                    <div
                      className={`rounded-xl border p-3.5 space-y-2 text-xs ${
                        canDirectUpload
                          ? 'bg-teal-50/70 border-teal-200 text-teal-900'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold flex items-center gap-1.5">
                          {canDirectUpload ? (
                            <>
                              <CheckCircle size={14} className="text-teal-700" />
                              업로드 정책 통과 ({allowExtended30m ? '예외 30분·900MB' : '기본 15분·450MB'})
                            </>
                          ) : (
                            <>
                              <AlertCircle size={14} className="text-amber-700" />
                              {selectedClips.length > 1
                                ? '다중 클립 병합 필요'
                                : '길이·용량 제한 초과 — 초간단 편집 필요'}
                            </>
                          )}
                        </span>
                      </div>

                      {gateResult.reasons.length > 0 && (
                        <ul className="text-[11px] space-y-0.5 list-disc list-inside">
                          {gateResult.reasons.map((r) => (
                            <li key={r}>{r}</li>
                          ))}
                        </ul>
                      )}

                      <label className="flex items-center gap-2 pt-1.5 border-t border-black/10 text-[11px] font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowExtended30m}
                          onChange={(e) => setAllowExtended30m(e.target.checked)}
                          className="rounded accent-teal-600"
                        />
                        고난도 복합 케이스 예외 적용 (최대 30분 / 900MB 허용)
                      </label>
                    </div>
                  )}
                </div>

                {/* Right: 2-Path Selection (Simple Surgery Editor vs Direct Upload) */}
                <div className="lg:col-span-6 space-y-4">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900">
                      업로드 방식을 선택하세요
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      AI 안경 원본은 브라우저 내 <strong>초간단 편집기</strong>로 3분 안에 컷·블러·1080p 압축 후 올릴 수 있습니다.
                    </p>
                  </div>

                  {/* Option A: Integrated Client-First Simple Surgery Editor */}
                  <div className="rounded-2xl border-2 border-teal-600 bg-teal-50/40 p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
                          <Wand2 size={19} aria-hidden="true" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm sm:text-base font-extrabold text-[#0B1F3A]">
                              초간단 AI 수술 영상 편집기
                            </p>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-600 text-white text-[10px] font-bold">
                              <Sparkles size={10} aria-hidden="true" /> 권장 · 서버비 0원
                            </span>
                          </div>
                          <p className="text-xs text-[#516178] mt-0.5">
                            원본을 브라우저에서 바로 1080p 학습본으로 가공 (환자 비식별화 포함)
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'AI 얼굴 자동 블러(MediaPipe)',
                        '대기 구간 컷 · 4x/8x 배속',
                        '구강 영역 1.5x/2x 확대',
                        '술식 챕터 마킹',
                        '1080p 3.5Mbps 표준 압축',
                      ].map((feat) => (
                        <span
                          key={feat}
                          className="px-2.5 py-1 rounded-lg bg-white border border-teal-200 text-[11px] font-semibold text-[#0B1F3A]"
                        >
                          {feat}
                        </span>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsEditorOpen(true)}
                      className="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                    >
                      <Sparkles size={14} aria-hidden="true" />
                      <span>초간단 수술 영상 편집기 열기</span>
                    </button>
                  </div>

                  {/* Option B: Proceed directly to Step 2 (Only when gate passes) */}
                  <button
                    type="button"
                    disabled={!canDirectUpload}
                    onClick={() => setStep(2)}
                    className={`w-full text-left p-5 rounded-2xl border transition-colors group ${
                      canDirectUpload
                        ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white hover:bg-[#132E52] cursor-pointer'
                        : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                            canDirectUpload
                              ? 'bg-white/10 border-white/15 text-teal-300'
                              : 'bg-white border-slate-200 text-slate-400'
                          }`}
                        >
                          <Upload size={19} aria-hidden="true" />
                        </div>
                        <div>
                          <p className="text-sm sm:text-base font-bold">바로 업로드 계속하기</p>
                          <p
                            className={`text-xs mt-0.5 ${
                              canDirectUpload ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {canDirectUpload
                              ? '이미 편집·비식별화된 영상으로 세부정보 입력으로 이동합니다.'
                              : '길이·용량 제한 초과 또는 다중 클립 상태에서는 위 편집기를 먼저 이용해 주세요.'}
                          </p>
                        </div>
                      </div>
                      <ArrowRight
                        size={18}
                        aria-hidden="true"
                        className={
                          canDirectUpload
                            ? 'text-teal-300 shrink-0 group-hover:translate-x-0.5 transition-transform'
                            : 'text-slate-300 shrink-0'
                        }
                      />
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------
              STEP 2: YouTube Studio 2-Column Details + Sticky Preview
          -------------------------------------------------------------- */}
          {step === 2 && file && (
            <div className="p-5 sm:p-7">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Column: Main Metadata Form */}
                <div className="lg:col-span-7 space-y-5">
                  <div>
                    <h2 className="text-base font-bold text-[#0B1F3A]">세부정보</h2>
                    <p className="text-xs text-[#516178] mt-0.5">
                      필수 2개(제목·과목)만 입력해도 바로 다음 단계로 넘어갈 수 있습니다.
                    </p>
                  </div>

                  {/* Essential 2-Field Box (P2-2) */}
                  <div className="rounded-xl border-2 border-[#0B1F3A]/20 bg-[#F8FAFC] p-4 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#0B1F3A]">필수 입력 (2항목)</span>
                      <span className="text-[11px] font-semibold text-teal-700">30초 빠른 등록</span>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-[#334155] block mb-1.5">
                        {t('title_label')} <span className="text-red-500">*</span>
                      </label>
                      <input
                        className="input-field"
                        placeholder={t('title_ph')}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        disabled={isUploading || isDone}
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-[#334155] block mb-1.5">
                        {t('cat_label')} <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={category}
                        onChange={(e) => handleCategoryChange(e.target.value as CaseCategory | '')}
                        className="select-field"
                        disabled={isUploading || isDone}
                      >
                        <option value="">선택하세요</option>
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {getCatLabel(c)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Optional Fields Header */}
                  <div className="pt-1 flex items-center justify-between border-t border-[#CBD5E1]">
                    <span className="text-xs font-bold text-[#516178] pt-3">
                      선택 입력 (입력할수록 동료 검색 노출이 높아집니다)
                    </span>
                  </div>

                  {/* Tooth Number */}
                  <div>
                    <label className="text-xs font-semibold text-[#334155] block mb-1.5">
                      {t('tooth_label')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        className="input-field flex-1"
                        placeholder="선택 버튼을 클릭하세요"
                        value={toothNumber}
                        onChange={(e) => setToothNumber(e.target.value)}
                        disabled={isUploading || isDone}
                      />
                      <button
                        type="button"
                        onClick={() => setIsToothModalOpen(true)}
                        disabled={isUploading || isDone}
                        className="px-3.5 py-2 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-xl hover:bg-teal-100 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
                      >
                        {t('tooth_btn')}
                      </button>
                    </div>
                  </div>

                  {/* Description */}
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide block mb-1.5">
                      {t('desc_label')}
                    </label>
                    <textarea
                      className="input-field resize-none"
                      rows={4}
                      placeholder={t('desc_ph')}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      disabled={isUploading || isDone}
                    />
                  </div>

                  {/* Bilingual Subtitles (KO/EN WebVTT) */}
                  <SubtitleEditorCard
                    file={file}
                    clinicalHint={[category, toothNumber, title].filter(Boolean).join(' · ')}
                    idTokenGetter={async () => user?.getIdToken().catch(() => undefined)}
                    subtitles={subtitles}
                    onChange={setSubtitles}
                    disabled={isUploading || isDone}
                  />

                  {/* Thumbnail Picker + Text Overlay */}
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
                    <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide block mb-2.5">
                      {t('thumbnail_sel')}
                    </label>
                    {isGeneratingThumbnails ? (
                      <div className="flex items-center gap-2 text-xs text-slate-500 py-3">
                        <div className="w-4 h-4 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
                        {t('thumbnail_extracting')}
                      </div>
                    ) : (
                      <>
                        <div className="flex gap-2.5 overflow-x-auto pb-2 scrollbar-hide">
                          {thumbnails.map((url, i) => (
                            <div
                              key={i}
                              className={`relative w-28 h-[68px] shrink-0 rounded-lg overflow-hidden cursor-pointer border-2 transition-all ${
                                selectedThumbnailIndex === i
                                  ? 'border-teal-500 shadow-md'
                                  : 'border-transparent hover:border-slate-300'
                              }`}
                              onClick={() => setSelectedThumbnailIndex(i)}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={url}
                                alt={`Thumbnail ${i + 1}`}
                                className="w-full h-full object-cover"
                              />
                              {selectedThumbnailIndex === i && (
                                <div className="absolute top-1 right-1 bg-teal-500 rounded-full p-0.5">
                                  <CheckCircle size={13} className="text-white" />
                                </div>
                              )}
                              {thumbnailText.trim() && (
                                <div
                                  className="absolute bottom-1 inset-x-1 rounded px-1 py-0.5 text-center truncate pointer-events-none z-20"
                                  style={
                                    thumbnailBgColor === 'none'
                                      ? {
                                          background: 'none',
                                          filter: 'drop-shadow(0 1.5px 1.5px rgba(0,0,0,0.9))',
                                        }
                                      : { background: thumbnailBgColor }
                                  }
                                >
                                  <span
                                    style={{ color: thumbnailTextColor }}
                                    className={`font-bold leading-none ${
                                      thumbnailTextSize === 'medium'
                                        ? 'text-[8px]'
                                        : thumbnailTextSize === 'large'
                                        ? 'text-[10px]'
                                        : 'text-[11px]'
                                    }`}
                                  >
                                    {thumbnailText}
                                  </span>
                                </div>
                              )}
                            </div>
                          ))}

                          <label
                            className={`relative w-28 h-[68px] shrink-0 rounded-lg overflow-hidden cursor-pointer border-2 border-dashed flex flex-col items-center justify-center transition-all ${
                              selectedThumbnailIndex === 3
                                ? 'border-teal-500 bg-teal-50 shadow-md ring-2 ring-teal-200'
                                : 'border-teal-300 bg-white hover:border-teal-400 hover:bg-teal-50/40'
                            }`}
                          >
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                if (e.target.files && e.target.files[0]) {
                                  setCustomThumbnail(e.target.files[0]);
                                  setSelectedThumbnailIndex(3);
                                }
                              }}
                              disabled={isUploading || isDone}
                            />
                            {customThumbUrl ? (
                              <>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={customThumbUrl}
                                  alt="Custom"
                                  className="absolute inset-0 w-full h-full object-cover opacity-70"
                                />
                                <div className="relative z-10 flex flex-col items-center">
                                  <CheckCircle size={15} className="text-teal-600 mb-0.5" fill="white" />
                                  <span className="text-[10px] font-semibold text-slate-800 bg-white/85 px-1.5 rounded">
                                    직접 업로드
                                  </span>
                                </div>
                              </>
                            ) : (
                              <div className="flex flex-col items-center gap-1">
                                <Upload size={14} className="text-teal-600" />
                                <span className="text-[10px] font-bold text-teal-700 whitespace-nowrap">
                                  {t('custom_upload')}
                                </span>
                              </div>
                            )}
                          </label>
                        </div>

                        <div className="mt-2.5 space-y-2">
                          <label className="text-[10px] font-medium text-slate-500 block">
                            {t('thumb_text_label')}
                          </label>
                          <input
                            type="text"
                            maxLength={18}
                            className="input-field py-1.5 text-xs bg-white"
                            placeholder={t('thumb_text_ph')}
                            value={thumbnailText}
                            onChange={(e) => setThumbnailText(e.target.value)}
                            disabled={isUploading || isDone}
                          />

                          {thumbnailText.trim() && (
                            <div className="grid grid-cols-3 gap-2.5 bg-white p-2.5 rounded-xl border border-slate-200/70">
                              <div>
                                <label className="text-[9px] font-medium text-slate-400 block mb-1">
                                  {t('text_size')}
                                </label>
                                <select
                                  value={thumbnailTextSize}
                                  onChange={(e) => setThumbnailTextSize(e.target.value as any)}
                                  className="select-field py-0.5 px-1.5 text-[10px] h-7 bg-white border border-slate-200 rounded-lg w-full"
                                  disabled={isUploading || isDone}
                                >
                                  <option value="medium">{t('size_med')}</option>
                                  <option value="large">{t('size_lrg')}</option>
                                  <option value="xlarge">매우 {t('size_lrg')}</option>
                                </select>
                              </div>

                              <div>
                                <label className="text-[9px] font-medium text-slate-400 block mb-1">
                                  {t('text_color')}
                                </label>
                                <div className="flex gap-1.5 h-7 items-center justify-center bg-slate-50 px-2 rounded-lg border border-slate-200 w-full">
                                  {[
                                    { name: '흰색', value: '#FFFFFF', bg: 'bg-white border border-slate-300' },
                                    { name: '노랑', value: '#FFEB3B', bg: 'bg-yellow-300' },
                                    { name: '검정', value: '#000000', bg: 'bg-black' },
                                  ].map((c) => (
                                    <button
                                      key={c.value}
                                      type="button"
                                      onClick={() => setThumbnailTextColor(c.value)}
                                      className={`w-4 h-4 rounded-full transition-transform ${c.bg} ${
                                        thumbnailTextColor === c.value
                                          ? 'scale-125 ring-2 ring-teal-500'
                                          : 'hover:scale-110'
                                      }`}
                                      title={c.name}
                                    />
                                  ))}
                                </div>
                              </div>

                              <div>
                                <label className="text-[9px] font-medium text-slate-400 block mb-1">
                                  {t('bg_box')}
                                </label>
                                <select
                                  value={thumbnailBgColor}
                                  onChange={(e) => setThumbnailBgColor(e.target.value)}
                                  className="select-field py-0.5 px-1.5 text-[10px] h-7 bg-white border border-slate-200 rounded-lg w-full"
                                  disabled={isUploading || isDone}
                                >
                                  <option value="rgba(15, 23, 42, 0.85)">{t('bg_dark')}</option>
                                  <option value="rgba(220, 38, 38, 0.85)">{t('bg_red')}</option>
                                  <option value="rgba(30, 64, 175, 0.85)">{t('bg_blue')}</option>
                                  <option value="none">{t('bg_none')}</option>
                                </select>
                              </div>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Tags & Difficulty */}
                  <div className="space-y-4">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide block mb-1.5">
                        {t('tag_label')}
                      </label>
                      <input
                        className="input-field mb-2"
                        placeholder={t('tag_ph')}
                        value={tags}
                        onChange={(e) => setTags(e.target.value)}
                        disabled={isUploading || isDone}
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {PRESET_TAGS.map((tag) => {
                          const isSelected = tags.split(',').map((item) => item.trim()).includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => handleTagClick(tag)}
                              disabled={isUploading || isDone}
                              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                                isSelected
                                  ? 'bg-teal-500 border-teal-500 text-white shadow-sm'
                                  : 'bg-white border-slate-200 text-slate-600 hover:border-teal-300 hover:bg-slate-50'
                              }`}
                            >
                              {tag}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="max-w-xs">
                      <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide block mb-1.5">
                        {t('diff_label')}
                      </label>
                      <select
                        value={difficulty}
                        onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                        className="select-field w-full"
                        disabled={isUploading || isDone}
                      >
                        <option value="초급">{t('diff_beg')}</option>
                        <option value="중급">{t('diff_int')}</option>
                        <option value="고급">{t('diff_adv')}</option>
                      </select>
                    </div>
                  </div>

                  {/* Clinical Metadata Accordion */}
                  <div className="border-t border-slate-200/80 pt-4">
                    <button
                      type="button"
                      className="w-full flex items-center justify-between text-sm font-bold text-slate-800 focus:outline-none"
                      onClick={() => setIsClinicalOpen(!isClinicalOpen)}
                      disabled={isUploading || isDone}
                    >
                      <span>{t('clinical_btn')}</span>
                      {isClinicalOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>
                    <p className="text-[11px] text-slate-400 mt-1">{t('clinical_desc')}</p>

                    {isClinicalOpen && (
                      <div className="mt-4 space-y-4 bg-slate-50 border border-slate-200/70 p-4 rounded-xl">
                        <div>
                          <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                            {t('diag_label')}
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {category ? (
                              DIAGNOSIS_OPTIONS[category as CaseCategory].map((d) => (
                                <button
                                  key={d}
                                  type="button"
                                  onClick={() => toggleMultiSelect(d, diagnosis, setDiagnosis)}
                                  disabled={isUploading || isDone}
                                  className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                                    diagnosis.includes(d)
                                      ? 'bg-teal-50 border-teal-500 text-teal-700'
                                      : 'bg-white border-slate-200 text-slate-600 hover:border-teal-300'
                                  }`}
                                >
                                  {d}
                                </button>
                              ))
                            ) : (
                              <p className="text-xs text-slate-400 py-1.5">카테고리를 먼저 선택해주세요.</p>
                            )}
                          </div>
                        </div>

                        <div>
                          <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                            {t('tech_label')}
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {category ? (
                              TECHNIQUE_OPTIONS[category as CaseCategory].map((tech) => (
                                <button
                                  key={tech}
                                  type="button"
                                  onClick={() => toggleMultiSelect(tech, technique, setTechnique)}
                                  disabled={isUploading || isDone}
                                  className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                                    technique.includes(tech)
                                      ? 'bg-blue-50 border-blue-500 text-blue-700'
                                      : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'
                                  }`}
                                >
                                  {tech}
                                </button>
                              ))
                            ) : (
                              <p className="text-xs text-slate-400 py-1.5">카테고리를 먼저 선택해주세요.</p>
                            )}
                          </div>
                        </div>

                        <div>
                          <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                            {t('mat_label')}
                          </label>
                          <div className="relative mb-2">
                            <Search
                              size={12}
                              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                            />
                            <input
                              type="text"
                              className="input-field pl-7 py-1 text-xs bg-white"
                              placeholder={t('mat_ph')}
                              value={materialSearch}
                              onChange={(e) => setMaterialSearch(e.target.value)}
                              disabled={isUploading || isDone}
                            />
                          </div>
                          <div className="max-h-36 overflow-y-auto border border-slate-200 p-2.5 rounded-lg bg-white">
                            {filteredMaterials.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {filteredMaterials.map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => toggleMaterial(m)}
                                    disabled={isUploading || isDone}
                                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                                      selectedMaterials.includes(m)
                                        ? 'bg-teal-50 border-teal-500 text-teal-700 font-semibold'
                                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-teal-300'
                                    }`}
                                  >
                                    {m}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <p className="text-[11px] text-slate-400 text-center py-2">
                                {t('mat_empty')}
                              </p>
                            )}
                          </div>
                          {selectedMaterials.length > 0 && (
                            <div className="mt-2 text-[11px] text-slate-500">
                              {t('mat_selected')}
                              <span className="font-semibold text-teal-600">
                                {selectedMaterials.join(', ')}
                              </span>
                            </div>
                          )}
                        </div>

                        {(category === '임플란트' || category === '치주') && (
                          <div>
                            <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                              {t('bone_label')}
                            </label>
                            <select
                              className="select-field bg-white"
                              value={boneClassification}
                              onChange={(e) =>
                                setBoneClassification(e.target.value as BoneClassification)
                              }
                              disabled={isUploading || isDone}
                            >
                              <option value="">{t('no_select')}</option>
                              {BONE_CLASSES.map((b) => (
                                <option key={b} value={b}>
                                  {b}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                              {t('age_label')}
                            </label>
                            <select
                              className="select-field bg-white"
                              value={patientAge}
                              onChange={(e) => setPatientAge(e.target.value as PatientAgeRange)}
                              disabled={isUploading || isDone}
                            >
                              <option value="">{t('no_select')}</option>
                              {PATIENT_AGES.map((a) => (
                                <option key={a} value={a}>
                                  {a}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                              {t('gender_label')}
                            </label>
                            <select
                              className="select-field bg-white"
                              value={patientGender}
                              onChange={(e) => setPatientGender(e.target.value as '남' | '여')}
                              disabled={isUploading || isDone}
                            >
                              <option value="">{t('no_select')}</option>
                              <option value="남">{t('gender_m')}</option>
                              <option value="여">{t('gender_f')}</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block mb-1.5">
                            {t('sys_label')}
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {SYSTEMIC_CONDITIONS.map((sc) => (
                              <button
                                key={sc}
                                type="button"
                                onClick={() =>
                                  toggleMultiSelect(sc, systemicConditions, setSystemicConditions)
                                }
                                disabled={isUploading || isDone}
                                className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                                  systemicConditions.includes(sc)
                                    ? 'bg-amber-50 border-amber-500 text-amber-700'
                                    : 'bg-white border-slate-200 text-slate-600 hover:border-amber-300'
                                }`}
                              >
                                {sc}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Column: YouTube Studio Sticky Preview Card */}
                <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-4">
                  <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shadow-sm">
                    <div className="aspect-video bg-black relative">
                      {videoPreviewUrl && (
                        <video
                          src={videoPreviewUrl}
                          controls
                          playsInline
                          onLoadedMetadata={(e) => {
                            const dur = e.currentTarget.duration;
                            if (Number.isFinite(dur)) setVideoDurationSec(dur);
                          }}
                          className="w-full h-full object-contain"
                        />
                      )}
                    </div>
                    <div className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between text-slate-500">
                        <span>파일 이름</span>
                        <button
                          type="button"
                          onClick={handleResetFile}
                          className="text-teal-600 hover:underline font-semibold"
                        >
                          변경
                        </button>
                      </div>
                      <p className="font-semibold text-slate-800 truncate">{file.name}</p>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 text-[11px] text-slate-500">
                        <span>용량 {(file.size / 1024 / 1024).toFixed(1)} MB</span>
                        <span>길이 {formatDuration(videoDurationSec)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Live Thumbnail Card Preview */}
                  {activeThumbPreview && (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                      <p className="text-[11px] font-semibold text-slate-500">피드 썸네일 미리보기</p>
                      <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-900">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={activeThumbPreview}
                          alt="Selected thumbnail preview"
                          className="w-full h-full object-cover"
                        />
                        {thumbnailText.trim() && (
                          <div
                            className="absolute bottom-2 inset-x-2 rounded-md px-2 py-1 text-center truncate"
                            style={
                              thumbnailBgColor === 'none'
                                ? {
                                    background: 'none',
                                    filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.9))',
                                  }
                                : { background: thumbnailBgColor }
                            }
                          >
                            <span
                              style={{ color: thumbnailTextColor }}
                              className={`font-extrabold ${
                                thumbnailTextSize === 'medium'
                                  ? 'text-xs'
                                  : thumbnailTextSize === 'large'
                                  ? 'text-sm'
                                  : 'text-base'
                              }`}
                            >
                              {thumbnailText}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------
              STEP 3: Pricing (KRW) · Visibility · Legal Consent · Publish
          -------------------------------------------------------------- */}
          {step === 3 && file && (
            <div className="p-5 sm:p-8 max-w-3xl mx-auto space-y-6">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  원화(KRW) 시청 가격 및 공개 설정
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  건당 시청 단가(VAT 포함)와 공개 대상을 선택한 뒤 게시하세요.
                </p>
              </div>

              {/* Visibility Radio Cards (YouTube Studio style) */}
              <div className="space-y-2.5">
                <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide block">
                  {t('vis_label')}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      value: '회원전용' as Visibility,
                      label: t('vis_mem'),
                      desc: '면허 인증 치과의사 전용',
                      icon: Users,
                    },
                    {
                      value: '전체공개' as Visibility,
                      label: t('vis_pub'),
                      desc: '모든 방문자에게 노출',
                      icon: Globe,
                    },
                    {
                      value: '비공개' as Visibility,
                      label: t('vis_priv'),
                      desc: '나만 볼 수 있는 보관함',
                      icon: Lock,
                    },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = visibility === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={isUploading || isDone}
                        onClick={() => setVisibility(opt.value)}
                        className={`text-left p-3.5 rounded-xl border-2 transition-all cursor-pointer ${
                          active
                            ? 'border-teal-600 bg-teal-50/60 shadow-sm'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <Icon size={16} className={active ? 'text-teal-700' : 'text-slate-400'} />
                          <span className={`text-sm font-bold ${active ? 'text-teal-900' : 'text-slate-800'}`}>
                            {opt.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 치대·치전원 학생 공개 허용 옵션 (기본값 해제) */}
              <label className="flex items-start gap-3 p-4 rounded-xl border-2 border-slate-200 bg-slate-50/80 hover:border-teal-400 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowStudentAccess}
                  disabled={isUploading || isDone}
                  onChange={(e) => setAllowStudentAccess(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-800">
                    치대·치전원 학생 공개 허용 (교육용·기초 임상 영상)
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    체크 시 학교 이메일(.ac.kr) 등으로 인증된 치대·치전원 재학생에게도 이 영상이 노출됩니다. 학생도 동일한 원화(KRW) 건당 결제 후 시청하며, 화면에 동적 <code className="font-mono text-[11px] bg-slate-200/70 px-1 rounded">STUDENT</code> 워터마크가 표시됩니다. (기본값: 해제 — 면허 치과의사 전용)
                  </p>
                </div>
              </label>

              {/* Price (KRW) Setting with Quick Presets & 70:30 Net-Sales Preview */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#334155]">
                    {t('price_label')} (₩1,000 ~ ₩200,000 · VAT 포함)
                  </label>
                  <span className="text-xs font-semibold text-teal-700">
                    순매출의 70% 원화 정산
                  </span>
                </div>

                {/* 1-Click Price Presets */}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '₩1,000', val: 1000 },
                    { label: '₩5,000', val: 5000 },
                    { label: '₩10,000', val: 10000 },
                    { label: '₩22,000', val: 22000 },
                    { label: '₩50,000', val: 50000 },
                  ].map((preset) => (
                    <button
                      key={preset.val}
                      type="button"
                      disabled={isUploading || isDone}
                      onClick={() => setPriceKrw(preset.val)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer tabular-nums ${
                        priceKrw === preset.val
                          ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                          : 'bg-white border-[#CBD5E1] text-[#334155] hover:border-[#0B1F3A]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center max-w-md">
                  <button
                    type="button"
                    onClick={() => setPriceKrw((p) => Math.max(KRW_POLICY.MIN_CASE_PRICE_KRW, p - 1000))}
                    disabled={isUploading || isDone || priceKrw <= KRW_POLICY.MIN_CASE_PRICE_KRW}
                    className="px-4 py-2.5 border border-[#CBD5E1] rounded-l-xl bg-[#F8FAFC] text-[#334155] font-semibold hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    -1,000
                  </button>
                  <div className="relative flex-1">
                    <input
                      type="number"
                      min={KRW_POLICY.MIN_CASE_PRICE_KRW}
                      max={KRW_POLICY.MAX_CASE_PRICE_KRW}
                      step={1000}
                      value={priceKrw}
                      onChange={(e) => {
                        let v = Number(e.target.value);
                        if (v < KRW_POLICY.MIN_CASE_PRICE_KRW) v = KRW_POLICY.MIN_CASE_PRICE_KRW;
                        if (v > KRW_POLICY.MAX_CASE_PRICE_KRW) v = KRW_POLICY.MAX_CASE_PRICE_KRW;
                        setPriceKrw(v);
                      }}
                      className="input-field text-center rounded-none border-x-0 w-full pr-14 font-bold text-base tabular-nums"
                      disabled={isUploading || isDone}
                    />
                    <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-full pointer-events-none">
                      <span className="text-[10px] font-extrabold text-teal-800 tracking-wider">
                        KRW
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPriceKrw((p) => Math.min(KRW_POLICY.MAX_CASE_PRICE_KRW, p + 1000))}
                    disabled={isUploading || isDone || priceKrw >= KRW_POLICY.MAX_CASE_PRICE_KRW}
                    className="px-4 py-2.5 border border-[#CBD5E1] rounded-r-xl bg-[#F8FAFC] text-[#334155] font-semibold hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    +1,000
                  </button>
                </div>

                <div className="bg-[#F8FAFC] border-2 border-[#CBD5E1] rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#516178] font-medium">1건 결제 시 순매출 (VAT·PG 3.3% 제외)</span>
                    <span className="font-bold text-[#0B1F3A] tabular-nums">
                      {formatKrw(settlementPreview.netSalesKrw)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#516178] font-medium">1건당 크리에이터 정산액 (순매출 70%)</span>
                    <span className="font-bold text-teal-700 tabular-nums">
                      +{formatKrw(settlementPreview.creatorGrossKrw)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#516178] font-medium">동료 10명 결제 시 예상 정산액</span>
                    <span className="font-bold text-teal-700 tabular-nums">
                      +{formatKrw(settlementPreview.creatorGrossKrw * 10)}
                    </span>
                  </div>
                  <div className="h-px bg-[#CBD5E1] my-1.5 w-full" />
                  <div className="flex justify-between items-center">
                    <span className="text-[#0B1F3A] font-extrabold text-sm">
                      {t('upload_fee')}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 font-extrabold text-sm tabular-nums">
                      ₩0 (무료)
                    </span>
                  </div>
                </div>
              </div>

              {/* Legal Liability Consent Box */}
              <div className="border-t border-slate-200/80 pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <ShieldCheck size={15} className="text-teal-600" />
                    {t('policy_title').replace('*', '')} <span className="text-red-500">*</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsPolicyModalOpen(true)}
                    className="text-[11px] font-semibold text-teal-600 hover:text-teal-700 underline flex items-center gap-1"
                  >
                    <Info size={12} /> 전문 보기
                  </button>
                </div>

                <div
                  onClick={() => setIsPolicyModalOpen(true)}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-[11px] leading-relaxed text-slate-600 cursor-pointer hover:bg-slate-100/80 transition-colors"
                >
                  <p className="font-semibold text-slate-800 mb-1">제1조 (환자 개인정보 보호의 의무)</p>
                  <p>
                    업로더(Uploader)는 임상 영상 내에 환자의 성명, 생년월일, 연락처, 환자 안면 등 식별 가능한 모든 개인정보가 노출되지 않도록 완전히 비식별화해야 합니다. [클릭하여 전문 보기]
                  </p>
                </div>

                <div
                  onClick={() => {
                    if (!isUploading && !isDone) setConsentAgreed(!consentAgreed);
                  }}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    consentAgreed
                      ? 'bg-teal-50/70 border-teal-300'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  } ${isUploading || isDone ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <div
                    className={`mt-0.5 shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                      consentAgreed
                        ? 'bg-teal-600 border-teal-600 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {consentAgreed && (
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <p className="text-xs text-slate-700 font-semibold select-none">
                    <span
                      dangerouslySetInnerHTML={{
                        __html: t('policy_agree_text').replace(
                          '(필수)',
                          '<span class="text-red-500">(필수)</span>'
                        ),
                      }}
                    />
                  </p>
                </div>
              </div>

              {/* Upload Progress Panel */}
              {(isUploading || isDone || isError) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className={isError ? 'text-red-600' : 'text-slate-700'}>
                      {isDone
                        ? t('done')
                        : isError
                        ? progress.error
                        : t('uploading', { percent: progress.percent })}
                    </span>
                    {isDone && <CheckCircle size={16} className="text-teal-600" />}
                    {isError && <AlertCircle size={16} className="text-red-500" />}
                  </div>
                  <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isError ? 'bg-red-500' : 'bg-teal-500'
                      }`}
                      style={{ width: `${progress.percent}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* --------------------------------------------------------------
              STEP 4: Post-Upload Completion & Next-Upload Prompt (P1-1)
          -------------------------------------------------------------- */}
          {step === 4 && (
            <div className="p-8 sm:p-12 max-w-xl mx-auto text-center space-y-6">
              <div className="w-16 h-16 rounded-2xl bg-teal-50 border-2 border-teal-200 text-teal-700 flex items-center justify-center mx-auto">
                <CheckCircle size={34} aria-hidden="true" />
              </div>

              <div className="space-y-1.5">
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A]">
                  임상 영상이 게시되었습니다
                </h2>
                <p className="text-sm text-[#516178]">
                  <strong className="text-[#0B1F3A]">{title}</strong> ({formatDuration(videoDurationSec)})
                </p>
              </div>

              {completedStats && (
                <div className="rounded-xl border-2 border-[#94A3B8] bg-[#F8FAFC] p-4 text-left space-y-2.5">
                  <p className="text-xs font-bold text-[#0B1F3A]">
                    AI 안경 무료 임대 자격 진행 현황
                  </p>
                  <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
                    <div className="bg-white border border-[#CBD5E1] rounded-lg p-3">
                      <p className="text-[#516178]">업로드 영상</p>
                      <p className="text-base font-extrabold text-[#0B1F3A] mt-0.5">
                        {completedStats.count} <span className="text-xs text-[#64748B]">/ 10건</span>
                      </p>
                    </div>
                    <div className="bg-white border border-[#CBD5E1] rounded-lg p-3">
                      <p className="text-[#516178]">유료 영상</p>
                      <p className="text-base font-extrabold text-[#0B1F3A] mt-0.5">
                        {completedStats.paidCount} <span className="text-xs text-[#64748B]">/ 5건</span>
                      </p>
                    </div>
                    <div className="bg-white border border-[#CBD5E1] rounded-lg p-3">
                      <p className="text-[#516178]">누적 영상 시간</p>
                      <p className="text-base font-extrabold text-[#0B1F3A] mt-0.5">
                        {completedStats.minutes}분 <span className="text-xs text-[#64748B]">/ 30분</span>
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleStartAnotherUpload}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#0B1F3A] hover:bg-[#132E52] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Upload size={16} aria-hidden="true" />
                  <span>영상 하나 더 올리기</span>
                </button>
                <Link
                  href="/my"
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-white hover:bg-[#F7F9FB] border-2 border-[#94A3B8] text-[#0B1F3A] text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>크리에이터 스튜디오에서 보기</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* ================================================================
            BOTTOM STICKY ACTION BAR (Steps 1 ~ 3)
        ================================================================ */}
        {step > 0 && step < 4 && (
          <div className="px-5 sm:px-6 h-16 border-t border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
              {isUploading ? (
                <span className="font-semibold text-teal-700 truncate tabular-nums">
                  업로드 중… {progress.percent}%
                </span>
              ) : isDone ? (
                <span className="font-semibold text-teal-700 flex items-center gap-1">
                  <CheckCircle size={14} aria-hidden="true" /> 게시 완료. 크리에이터 스튜디오로 이동합니다…
                </span>
              ) : step === 2 && !canGoStep3 ? (
                <span className="text-amber-700 font-medium truncate">
                  제목과 카테고리를 입력하면 다음 단계로 이동할 수 있습니다.
                </span>
              ) : (
                <span className="hidden sm:inline truncate">
                  {file?.name} ({((file?.size || 0) / 1024 / 1024).toFixed(1)} MB)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={isUploading || isDone}
                onClick={() => {
                  if (step === 1) handleResetFile();
                  else setStep((prev) => (prev - 1) as UploadStep);
                }}
                className="px-4 py-2 rounded-full border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span>{step === 1 ? '파일 다시 선택' : '이전'}</span>
              </button>

              {step === 1 && !isEditorOpen && (
                <button
                  type="button"
                  disabled={!canDirectUpload}
                  onClick={() => setStep(2)}
                  className="px-5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                >
                  <span>다음</span>
                  <ArrowRight size={14} />
                </button>
              )}

              {step === 2 && (
                <button
                  type="button"
                  onClick={() => {
                    if (!title.trim()) {
                      alert('케이스 제목을 입력해 주세요.');
                      return;
                    }
                    if (!category) {
                      alert('케이스 카테고리를 선택해 주세요.');
                      return;
                    }
                    setStep(3);
                  }}
                  className={`px-5 py-2 rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer ${
                    canGoStep3
                      ? 'bg-slate-900 hover:bg-slate-800 text-white'
                      : 'bg-slate-200 text-slate-500 hover:bg-slate-300'
                  }`}
                >
                  <span>다음</span>
                  <ArrowRight size={14} />
                </button>
              )}

              {step === 3 && (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!file || !title || !category || !consentAgreed || isUploading || isDone}
                  className="px-6 py-2 rounded-full bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold shadow-md transition-colors cursor-pointer"
                >
                  {isDone
                    ? `✓ ${t('btn_done')}`
                    : isUploading
                    ? progress.percent > 0
                      ? t('uploading', { percent: progress.percent })
                      : t('btn_submitting')
                    : t('btn_submit')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 치아 선택 모달 */}
      {isToothModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('tooth_modal_title')}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-sm p-4 overscroll-contain"
        >
          <div className="bg-white w-full max-w-lg rounded-2xl p-6 shadow-2xl animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
              <h3 className="text-sm font-semibold text-slate-800">{t('tooth_modal_title')}</h3>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setToothTab('permanent')}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors ${
                    toothTab === 'permanent'
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {t('tooth_perm')}
                </button>
                <button
                  type="button"
                  onClick={() => setToothTab('deciduous')}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors ${
                    toothTab === 'deciduous'
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {t('tooth_dec')}
                </button>
              </div>
            </div>

            <div className="text-center text-[10px] text-slate-400 mb-4 bg-slate-50 py-1.5 rounded-lg">
              {t('tooth_note')}
            </div>

            <div className="space-y-6">
              {toothTab === 'permanent' ? (
                <div className="grid grid-rows-2 gap-4">
                  <div className="border-b border-dashed border-slate-200 pb-4">
                    <p className="text-[10px] font-semibold text-slate-400 mb-2 text-center uppercase tracking-wide">
                      {t('tooth_max')}
                    </p>
                    <div className="flex justify-center gap-1">
                      <div className="flex gap-0.5">
                        {['18', '17', '16', '15', '14', '13', '12', '11'].map((tooth) => (
                          <button
                            key={tooth}
                            type="button"
                            onClick={() => toggleTooth(tooth)}
                            className={`w-7 h-9 text-[11px] font-semibold rounded-md border flex items-center justify-center transition-colors ${
                              selectedTeeth.includes(tooth)
                                ? 'bg-teal-600 border-teal-600 text-white shadow-sm'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-teal-300'
                            }`}
                          >
                            {tooth}
                          </button>
                        ))}
                      </div>
                      <div className="w-px bg-slate-300 mx-1" />
                      <div className="flex gap-0.5">
                        {['21', '22', '23', '24', '25', '26', '27', '28'].map((tooth) => (
                          <button
                            key={tooth}
                            type="button"
                            onClick={() => toggleTooth(tooth)}
                            className={`w-7 h-9 text-[11px] font-semibold rounded-md border flex items-center justify-center transition-colors ${
                              selectedTeeth.includes(tooth)
                                ? 'bg-teal-600 border-teal-600 text-white shadow-sm'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-teal-300'
                            }`}
                          >
                            {tooth}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="text-[10px] font-semibold text-slate-400 mb-2 text-center uppercase tracking-wide">
                      {t('tooth_man')}
                    </p>
                    <div className="flex justify-center gap-1">
                      <div className="flex gap-0.5">
                        {['48', '47', '46', '45', '44', '43', '42', '41'].map((tooth) => (
                          <button
                            key={tooth}
                            type="button"
                            onClick={() => toggleTooth(tooth)}
                            className={`w-7 h-9 text-[11px] font-semibold rounded-md border flex items-center justify-center transition-colors ${
                              selectedTeeth.includes(tooth)
                                ? 'bg-teal-600 border-teal-600 text-white shadow-sm'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-teal-300'
                            }`}
                          >
                            {tooth}
                          </button>
                        ))}
                      </div>
                      <div className="w-px bg-slate-300 mx-1" />
                      <div className="flex gap-0.5">
                        {['31', '32', '33', '34', '35', '36', '37', '38'].map((tooth) => (
                          <button
                            key={tooth}
                            type="button"
                            onClick={() => toggleTooth(tooth)}
                            className={`w-7 h-9 text-[11px] font-semibold rounded-md border flex items-center justify-center transition-colors ${
                              selectedTeeth.includes(tooth)
                                ? 'bg-teal-600 border-teal-600 text-white shadow-sm'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-teal-300'
                            }`}
                          >
                            {tooth}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-rows-2 gap-4">
                  <div className="border-b border-dashed border-slate-200 pb-4">
                    <p className="text-[10px] font-semibold text-slate-400 mb-2 text-center uppercase tracking-wide">
                      {t('tooth_max')}
                    </p>
                    <div className="flex justify-center gap-1">
                      <div className="flex gap-0.5">
                        {['55', '54', '53', '52', '51'].map((tooth) => (
                          <button
                            key={tooth}
                            type="button"
                            onClick={() => toggleTooth(tooth)}
                            className={`w-9 h-9 text-[11px] font-semibold rounded-md border flex items-center justify-center transition-colors ${
                              selectedTeeth.includes(tooth)
                                ? 'bg-teal-600 border-teal-600 text-white shadow-sm'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-teal-300'
                            }`}
                          >
                            {tooth}
                          </button>
                        ))}
                      </div>
                      <div className="w-px bg-slate-300 mx-1" />
                      <div className="flex gap-0.5">
                        {['61', '62', '63', '64', '65'].map((tooth) => (
                          <button
                            key={tooth}
                            type="button"
                            onClick={() => toggleTooth(tooth)}
                            className={`w-9 h-9 text-[11px] font-semibold rounded-md border flex items-center justify-center transition-colors ${
                              selectedTeeth.includes(tooth)
                                ? 'bg-teal-600 border-teal-600 text-white shadow-sm'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-teal-300'
                            }`}
                          >
                            {tooth}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="text-[10px] font-semibold text-slate-400 mb-2 text-center uppercase tracking-wide">
                      {t('tooth_man')}
                    </p>
                    <div className="flex justify-center gap-1">
                      <div className="flex gap-0.5">
                        {['85', '84', '83', '82', '81'].map((tooth) => (
                          <button
                            key={tooth}
                            type="button"
                            onClick={() => toggleTooth(tooth)}
                            className={`w-9 h-9 text-[11px] font-semibold rounded-md border flex items-center justify-center transition-colors ${
                              selectedTeeth.includes(tooth)
                                ? 'bg-teal-600 border-teal-600 text-white shadow-sm'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-teal-300'
                            }`}
                          >
                            {tooth}
                          </button>
                        ))}
                      </div>
                      <div className="w-px bg-slate-300 mx-1" />
                      <div className="flex gap-0.5">
                        {['71', '72', '73', '74', '75'].map((tooth) => (
                          <button
                            key={tooth}
                            type="button"
                            onClick={() => toggleTooth(tooth)}
                            className={`w-9 h-9 text-[11px] font-semibold rounded-md border flex items-center justify-center transition-colors ${
                              selectedTeeth.includes(tooth)
                                ? 'bg-teal-600 border-teal-600 text-white shadow-sm'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-teal-300'
                            }`}
                          >
                            {tooth}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 text-xs text-slate-500">
              선택된 치아:{' '}
              <span className="font-semibold text-teal-600">
                {selectedTeeth.length > 0 ? selectedTeeth.map((tooth) => `#${tooth}`).join(', ') : '없음'}
              </span>
            </div>

            <div className="flex gap-3 mt-6 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setToothNumber(selectedTeeth.map((tooth) => `#${tooth}`).join(', '));
                  setIsToothModalOpen(false);
                }}
                className="btn-primary flex-1 py-2 text-sm"
              >
                {t('tooth_sel_done')}
              </button>
              <button
                type="button"
                onClick={() => setIsToothModalOpen(false)}
                className="btn-secondary flex-1 py-2 text-sm"
              >
                {t('btn_cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 면책 동의 및 약관 팝업 모달 */}
      {isPolicyModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('policy_modal_title')}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-sm p-4 overscroll-contain"
        >
          <div className="bg-white w-full max-w-lg rounded-2xl p-6 shadow-2xl animate-in fade-in zoom-in duration-200">
            <h3 className="text-base font-semibold text-slate-800 mb-4 border-b border-slate-100 pb-3 flex items-center gap-2">
              {t('policy_modal_title')}
            </h3>
            <div className="max-h-[60vh] overflow-y-auto pr-2 space-y-4 text-xs leading-relaxed text-slate-600">
              <div>
                <p className="font-semibold text-slate-800 text-sm mb-1">
                  제1조 (환자 개인정보 보호의 의무)
                </p>
                <p>
                  업로더(Uploader)는 업로드하는 임상 영상/이미지 내에 환자의 성명, 생년월일, 연락처, 특정 병원명, 환자 안면 등 식별이 가능한 모든 개인정보가 노출되지 않도록 완전히 비식별화(모자이크 또는 블러 처리)해야 합니다. 이를 해태하여 발생하는 모든 개인정보 관련 민형사상 법적 분쟁 및 행정 책임은 업로더에게 전적으로 귀책됩니다.
                </p>
              </div>

              <div>
                <p className="font-semibold text-slate-800 text-sm mb-1">
                  제2조 (저작권 및 적법성 인증)
                </p>
                <p>
                  업로더는 업로드하는 모든 임상 데이터의 정당한 소유권자이거나, 제3자 배포 및 유료 조회 서비스 제공(원화 정산)에 대한 적법한 권한이 있음을 보증합니다. 타인의 지식재산권을 무단으로 침해하는 등의 행위로 발생하는 저작권 분쟁 및 민원은 업로더의 책임 하에 면책 없이 해결해야 합니다.
                </p>
              </div>

              <div>
                <p className="font-semibold text-slate-800 text-sm mb-1">
                  제3조 (서비스 운영자 면책)
                </p>
                <p>
                  RabTube(서비스 운영자)는 업로더가 제공한 임상 자료의 정확성, 안전성, 의학적 적합성 및 소유권 여부에 대해 보증을 제공하지 않습니다. 본 서비스에 게시된 케이스 자료 활용 및 실제 임상 적용으로 인해 발생하는 결과 및 손해에 대해 운영자는 일체의 책임을 부담하지 않고 면책됩니다.
                </p>
              </div>

              <div>
                <p className="font-semibold text-slate-800 text-sm mb-1">
                  제4조 (운영 권한 및 위반 제재)
                </p>
                <p>
                  환자 개인정보 침해, 타인의 권리 침해, 또는 기타 불법적인 게시물임이 신고되거나 인지될 경우, 운영자는 사전 고지 없이 즉시 해당 게시물을 {t('vis_priv')} 또는 삭제 조치할 수 있으며, 이와 관련해 지급 예정이었던 모든 원화 정산은 전면 {t('btn_cancel')} 및 보류될 수 있습니다.
                </p>
              </div>
            </div>
            <div className="flex gap-3 mt-6 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setConsentAgreed(true);
                  setIsPolicyModalOpen(false);
                }}
                className="btn-primary flex-1 py-2 text-sm"
              >
                {t('policy_btn_agree')}
              </button>
              <button
                type="button"
                onClick={() => setIsPolicyModalOpen(false)}
                className="btn-secondary flex-1 py-2 text-sm"
              >
                {t('policy_btn_close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
