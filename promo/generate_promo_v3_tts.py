"""
RabTube 프로모션 영상 V3 (Stop laboring. Start arting, Doc.) Qwen3-TTS 내 목소리 복제 생성 스크립트
- 모델: Qwen/Qwen3-TTS-12Hz-0.6B-Base (V1·V2와 동일 모델 & 동일 참조 음성)
- 참조 음성: D:\c-바탕화면\fromthenewworld_jarvis\aiasent.wav
- 출력 경로: d:\App-개발완료\rabtube-master\rabtube\public\audio\promo-v3\v3_1.m4a ~ v3_8.m4a
"""
import os
import sys
import time
import json
import subprocess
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

# (파일명, Qwen3-TTS 한국어 발음 최적화 문장)
CLIPS = [
    ("v3_1", "스톱 레이버링. 스타트 아팅, 닥터. 체어 옆 고임금 일용직, 언제까지 하실 겁니까?"),
    ("v3_2", "손이 멈추면 돈도 멈추는 노동. 매일 허공에 날리는 수술 노하우, 이제 작품으로 박제하세요."),
    ("v3_3", "유튜버는 천 뷰에 삼천 원 법니다. 치과 수술 영상은 노란딱지로 영 원이죠."),
    ("v3_4", "랩튜브에선 전 세계 치과의사 천 명만 봐도, 이백만 원에서 오백팔십만 원입니다."),
    ("v3_5", "에이아이 안경 쓰고 평소처럼 진료하세요. 브라우저에서 삼 분이면 얼굴 블러까지 끝납니다."),
    ("v3_6", "백 퍼센트 면허 인증 폐쇄망. 알에이비 보유 치과의사만 결제하고 칠십 퍼센트 수익을 현금 출금합니다."),
    ("v3_7", "유튜브 일 세대를 놓치셨습니까? 이번엔 관객 말고 아티스트로 로열티를 받으세요."),
    ("v3_8", "지금 에이아이 안경 무료 임대 지원하고, 랩튜브 일 세대 자리를 선점하세요."),
]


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

    print(f"[TTS-v3] Device={device}, dtype={dtype}", flush=True)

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
        print(f"[{idx}/{len(clips_to_run)}] Generating {stem}.m4a ({len(text)} chars)...", flush=True)

        wavs, sr = model.generate_voice_clone(
            text=text,
            language="Korean",
            voice_clone_prompt=prompt,
            x_vector_only_mode=True,
            max_new_tokens=max_tokens,
        )
        sf.write(wav_path, wavs[0], sr, format="WAV")
        dur = len(wavs[0]) / float(sr)

        if os.path.exists(FFMPEG):
            subprocess.run(
                [FFMPEG, "-y", "-v", "error", "-i", wav_path, "-ac", "1", "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart", m4a_path],
                check=True,
            )
            os.remove(wav_path)
            out_name = f"{stem}.m4a"
        else:
            out_name = f"{stem}.wav"

        manifest[out_name] = {
            "duration": round(dur, 2),
            "sampleRate": int(sr),
            "text": text,
        }
        print(f"  -> Saved {out_name}: audio={dur:.2f}s (gen {time.time() - st:.1f}s)", flush=True)

    manifest_path = os.path.join(OUT_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    total = round(sum(v["duration"] for v in manifest.values()), 2)
    print(f"[TTS-v3] ALL DONE! Total={total}s, manifest={manifest_path}", flush=True)


if __name__ == "__main__":
    main()

