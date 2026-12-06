"""
RabTube 프로모션 영상 v2 (현실 직격 · 선점 에디션) Qwen3-TTS 일괄 생성 스크립트
- 모델: Qwen/Qwen3-TTS-12Hz-0.6B-Base (로컬 HuggingFace 캐시 우선)
- 참조 음성: D:\c-바탕화면\fromthenewworld_jarvis\aiasent.wav
- 출력 경로: d:\App-개발완료\rabtube-master\rabtube\public\audio\promo-v2\v2_1.wav ~ v2_8.wav
"""
import os
import sys
import time
import json
import torch
import soundfile as sf
from huggingface_hub import snapshot_download
from qwen_tts import Qwen3TTSModel

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

MODEL_NAME = "Qwen/Qwen3-TTS-12Hz-0.6B-Base"
REF_AUDIO = r"D:\c-바탕화면\fromthenewworld_jarvis\aiasent.wav"
OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "audio", "promo-v2"))

# (파일명, 발음 최적화 낭독 문장)
CLIPS = [
    ("v2_1.wav", "아직도 환자가 저절로 내원하기만을 기다리시나요? 답답합니다."),
    ("v2_2.wav", "치과의사도 이제 병원만 해서는 예전 같지 않습니다. 체어에 서 있을 때만 돈 버는 구조, 언제까지 버티실 건가요?"),
    ("v2_3.wav", "좋은 영상 하나가 만드는 수익이 얼마나 되는 줄 아시나요? 매일 수술하는 게 일인데, 그 돈 되는 노하우를 왜 매일 허공에 날려버리십니까?"),
    ("v2_4.wav", "치과의사 선생님들! 에이아이 안경 하나 쓰고 평소처럼 진료하면, 일하는 순간 그대로 돈 되는 글로벌 콘텐츠가 만들어집니다."),
    ("v2_5.wav", "그 동안은 좋은 영상이 있어도, 안전하게 유통할 판이 없었을 뿐입니다. 이제 그 영상의 활성화를 랩튜브가 전담하겠습니다."),
    ("v2_6.wav", "대한민국 치과의사들의 실전 노하우를 전 세계에 알립니다. 원장님은 영상으로 수익을 얻고, 그 덕분에 환자들은 더 나은 진료를 받는 선순환!"),
    ("v2_7.wav", "망설이는 사이 남들이 먼저 올라갑니다. 랩튜브, 이제 시작입니다. 좋은 자리 잡으셔야죠."),
    ("v2_8.wav", "진료만 고집하는 시대는 끝났습니다. 지금 에이아이 안경 무료 임대 대상자에 지원하고, 랩튜브에 합류하세요."),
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

    print(f"[TTS-v2] Device={device}, dtype={dtype}", flush=True)

    model_path = MODEL_NAME
    try:
        candidate = snapshot_download(MODEL_NAME, local_files_only=True)
        if os.path.isfile(os.path.join(candidate, "config.json")):
            model_path = candidate
            print(f"[TTS-v2] Using local HF cache: {model_path}", flush=True)
    except Exception:
        pass

    t0 = time.time()
    model = Qwen3TTSModel.from_pretrained(model_path, device_map=device, dtype=dtype)
    print(f"[TTS-v2] Model loaded in {time.time() - t0:.1f}s", flush=True)

    t1 = time.time()
    prompt = model.create_voice_clone_prompt(ref_audio=REF_AUDIO, x_vector_only_mode=True)
    print(f"[TTS-v2] Voice clone prompt cached in {time.time() - t1:.1f}s", flush=True)

    manifest_path = os.path.join(OUT_DIR, "manifest.json")
    manifest = {}
    if os.path.exists(manifest_path):
        try:
            with open(manifest_path, "r", encoding="utf-8") as f:
                manifest = json.load(f)
        except Exception:
            manifest = {}

    only_targets = set(sys.argv[1:]) if len(sys.argv) > 1 else None
    clips_to_run = [(fn, tx) for fn, tx in CLIPS if not only_targets or fn in only_targets]

    for idx, (filename, text) in enumerate(clips_to_run, 1):
        out_path = os.path.join(OUT_DIR, filename)
        st = time.time()
        max_tokens = min(480, max(120, int(len(text) * 8.5)))
        print(f"[{idx}/{len(clips_to_run)}] Generating {filename} ({len(text)} chars, max_tokens={max_tokens})...", flush=True)

        wavs, sr = model.generate_voice_clone(
            text=text,
            language="Korean",
            voice_clone_prompt=prompt,
            x_vector_only_mode=True,
            max_new_tokens=max_tokens,
        )
        sf.write(out_path, wavs[0], sr, format="WAV")
        dur = len(wavs[0]) / float(sr)
        manifest[filename] = {
            "duration": round(dur, 2),
            "sampleRate": int(sr),
            "text": text,
        }
        print(f"  -> Saved {filename}: audio={dur:.2f}s (gen {time.time() - st:.1f}s)", flush=True)

    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"[TTS-v2] ALL DONE! Generated={len(clips_to_run)}, manifest={manifest_path}", flush=True)


if __name__ == "__main__":
    main()

