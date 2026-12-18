"""
RabTube 프로모션 영상 V3 (Stop laboring. Start arting, Doc.) Qwen3-TTS 일괄 생성 & 단일 패스 클린 마스터링 스크립트
- 모델: Qwen/Qwen3-TTS-12Hz-0.6B-Base (V1·V2와 동일 모델 & 동일 참조 음성)
- 참조 음성: D:\\c-바탕화면\\fromthenewworld_jarvis\\aiasent.wav
- 출력 경로: d:\\App-개발완료\\rabtube-master\\rabtube\\public\\audio\\promo-v3\\v3_1.m4a ~ v3_8.m4a
- 특징: 전 컷 동일 고정 시드(seed=2026) + 원본 WAV 단일 패스 마스터링(이중 압축/과도한 노이즈필터 금지)
"""
import os
import sys
import time
import json
import random
import subprocess
import tempfile
import numpy as np
import torch
import soundfile as sf
from huggingface_hub import snapshot_download
from qwen_tts import Qwen3TTSModel

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

MODEL_NAME = "Qwen/Qwen3-TTS-12Hz-0.6B-Base"
REF_AUDIO = r"D:\c-바탕화면\fromthenewworld_jarvis\aiasent.wav"
FFMPEG = r"C:\Users\PC2301.HOME-OFFICE\AppData\Local\CapCut\Apps\9.4.0.4015\ffmpeg.exe"
OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "audio", "promo-v3"))
DEFAULT_SEED = int(os.environ.get("TTS_SEED", "2026"))

# (파일명, Qwen3-TTS 한국어 발음 최적화 문장)
CLIPS = [
    ("v3_1", "원장님, 체어 옆 고임금 일용직, 언제까지 하실 겁니까?"),
    ("v3_2", "손이 멈추면 돈도 멈추는 노동. 매일 허공에 날리는 수술 노하우, 이제 작품으로 박제하세요."),
    ("v3_3", "유튜버는 천 뷰에 삼천 원 법니다. 칫꽈 수술 영상은 노란딱지로 영 원이죠."),
    ("v3_4", "랩튜브에선 전 세계 칫꽈의사 천 명만 봐도, 이백만 원에서 오백팔십만 원입니다."),
    ("v3_5", "에이아이 안경 쓰고 평소처럼 진료하세요. 브라우저에서 삼 분이면 얼굴 블러까지 끝납니다."),
    ("v3_6", "백 퍼센트 면허인증 폐쇄망. 알에이비 보유 칫꽈의사만 결제하고 시청할 수 있습니다."),
    ("v3_7", "유튜브 일 세대를 놓치셨습니까? 이번엔 관객 말고 아티스트로 저작권 수익료를 받으세요."),
    ("v3_8", "지금 에이아이 안경 무료 임대 지원하고, 랩튜브 창립 아티스트 자리를 선점하세요."),
]


def set_seed(seed: int):
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def measure_cliff_ratio(wav: np.ndarray, sr: int) -> tuple[float, float]:
    """끝소리 절벽 감지: 마지막 유효 0.1초 구간의 RMS / 전체 RMS 비율을 반환 (낮을수록 자연스러운 감쇠)."""
    bin_sz = max(1, int(sr * 0.10))
    bins = [float(np.sqrt(np.mean(wav[k : k + bin_sz] ** 2))) for k in range(0, len(wav), bin_sz)]
    overall_rms = float(np.sqrt(np.mean(wav ** 2))) + 1e-6
    last_active = 0.0
    for b in reversed(bins):
        if b > overall_rms * 0.06:
            last_active = b
            break
    return round(last_active / overall_rms, 3), round(last_active, 4)


def decode_pcm(path: str) -> np.ndarray:
    raw = subprocess.check_output(
        [FFMPEG, "-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", "24000", "-"]
    )
    return np.frombuffer(raw, dtype=np.float32)


def master_wav_to_m4a(wav_path: str, m4a_path: str, is_closing: bool = False) -> tuple[float, float, float]:
    """원본 무손실 WAV에서 뒷부분 끝소리를 1ms도 자르지 않고 보존 + 여백 추가 + 균일 음량 96k AAC 생성."""
    pad_dur = 0.45 if is_closing else 0.25
    fade_out_d = 0.05

    with tempfile.TemporaryDirectory() as tmp:
        trimmed_wav = os.path.join(tmp, "trimmed.wav")
        af1 = (
            "highpass=f=75,"
            "silenceremove=start_periods=1:start_duration=0:start_threshold=-50dB:detection=peak,"
            f"apad=pad_dur={pad_dur}"
        )
        subprocess.run(
            [FFMPEG, "-y", "-v", "error", "-i", wav_path, "-af", af1, "-ac", "1", "-ar", "24000", trimmed_wav],
            check=True,
        )
        pcm = decode_pcm(trimmed_wav)
        d = len(pcm) / 24000.0
        fade_out_st = max(0.0, d - fade_out_d)

        af2 = (
            "loudnorm=I=-16:TP=-1.5:LRA=11,"
            "afade=t=in:st=0:d=0.02,"
            f"afade=t=out:st={fade_out_st:.3f}:d={fade_out_d}"
        )
        subprocess.run(
            [
                FFMPEG, "-y", "-v", "error",
                "-i", trimmed_wav,
                "-af", af2,
                "-ac", "1", "-ar", "24000",
                "-c:a", "aac", "-b:a", "96k",
                "-movflags", "+faststart",
                m4a_path,
            ],
            check=True,
        )

    final_pcm = decode_pcm(m4a_path)
    dur = len(final_pcm) / 24000.0
    rms = float(np.sqrt(np.mean(final_pcm ** 2))) if len(final_pcm) else 0.0
    peak = float(np.max(np.abs(final_pcm))) if len(final_pcm) else 0.0
    return round(dur, 2), round(rms, 3), round(peak, 3)


def main():
    if not os.path.exists(REF_AUDIO):
        raise FileNotFoundError(f"참조 음성 파일을 찾을 수 없습니다: {REF_AUDIO}")

    os.makedirs(OUT_DIR, exist_ok=True)

    if torch.backends.mps.is_available():
        device, dtype = "mps", torch.bfloat16
    elif torch.cuda.is_available():
        device, dtype = "cuda:0", torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    else:
        device, dtype = "cpu", torch.float32

    print(f"[TTS-v3] Device={device}, dtype={dtype}, seed={DEFAULT_SEED}", flush=True)

    model_path = MODEL_NAME
    try:
        candidate = snapshot_download(MODEL_NAME, local_files_only=True)
        if os.path.isfile(os.path.join(candidate, "config.json")):
            model_path = candidate
            print(f"[TTS-v3] Using local HF cache: {model_path}", flush=True)
    except Exception:
        pass

    t0 = time.time()
    model = Qwen3TTSModel.from_pretrained(model_path, device_map=device, dtype=dtype)
    print(f"[TTS-v3] Model loaded in {time.time() - t0:.1f}s", flush=True)

    t1 = time.time()
    set_seed(DEFAULT_SEED)
    prompt = model.create_voice_clone_prompt(ref_audio=REF_AUDIO, x_vector_only_mode=True)
    print(f"[TTS-v3] Voice clone prompt cached in {time.time() - t1:.1f}s", flush=True)

    manifest_path = os.path.join(OUT_DIR, "manifest.json")
    manifest = {}
    if os.path.exists(manifest_path):
        try:
            with open(manifest_path, "r", encoding="utf-8") as f:
                manifest = json.load(f)
        except Exception:
            manifest = {}

    only_targets = set(sys.argv[1:]) if len(sys.argv) > 1 else None
    clips_to_run = [(st, tx) for st, tx in CLIPS if not only_targets or st in only_targets]

    for idx, (stem, text) in enumerate(clips_to_run, 1):
        wav_path = os.path.join(OUT_DIR, f"{stem}.wav")
        m4a_path = os.path.join(OUT_DIR, f"{stem}.m4a")
        st = time.time()
        max_tokens = min(420, max(120, int(len(text) * 8.0)))
        print(f"[{idx}/{len(clips_to_run)}] Generating {stem}.m4a ({len(text)} chars, seed={DEFAULT_SEED})...", flush=True)

        # 매 컷 동일 고정 시드 우선 + 끝소리 절벽(cliff_ratio > 0.35) 감지 시 자동으로 다음 시드 재시도
        best_wav, best_sr, best_seed, best_cliff = None, 24000, DEFAULT_SEED, 999.0
        for attempt in range(4):
            cand_seed = DEFAULT_SEED + attempt
            set_seed(cand_seed)
            wavs, sr = model.generate_voice_clone(
                text=text,
                language="Korean",
                voice_clone_prompt=prompt,
                x_vector_only_mode=True,
                max_new_tokens=max_tokens,
            )
            cliff_ratio, last_rms = measure_cliff_ratio(wavs[0], sr)
            print(f"    try {attempt + 1} (seed={cand_seed}): cliff_ratio={cliff_ratio} last_rms={last_rms}", flush=True)
            if cliff_ratio < best_cliff:
                best_wav, best_sr, best_seed, best_cliff = wavs[0], sr, cand_seed, cliff_ratio
            if cliff_ratio <= 0.35:
                break
        sf.write(wav_path, best_wav, best_sr, format="WAV")

        if os.path.exists(FFMPEG):
            dur, rms, peak = master_wav_to_m4a(wav_path, m4a_path, is_closing=(stem == "v3_8"))
            os.remove(wav_path)
            out_name = f"{stem}.m4a"
        else:
            dur = round(len(wavs[0]) / float(sr), 2)
            rms, peak = 0.0, 0.0
            out_name = f"{stem}.wav"

        manifest[out_name] = {
            "duration": dur,
            "sampleRate": 24000,
            "text": text,
            "seed": DEFAULT_SEED,
        }
        print(f"  -> Saved {out_name}: dur={dur:.2f}s rms={rms} peak={peak} (gen {time.time() - st:.1f}s)", flush=True)

    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    total = round(sum(v["duration"] for v in manifest.values()), 2)
    print(f"[TTS-v3] ALL DONE! Total={total}s, manifest={manifest_path}", flush=True)


if __name__ == "__main__":
    main()
