"""
RabTube 프로모션 영상 전용 Qwen3-TTS 내 목소리 복제 일괄 생성 스크립트
- 모델: Qwen/Qwen3-TTS-12Hz-0.6B-Base (로컬 HuggingFace 캐시 우선)
- 참조 음성: D:\c-바탕화면\fromthenewworld_jarvis\aiasent.wav
- 출력 경로: d:\App-개발완료\rabtube-master\rabtube\public\audio\promo\*.wav

실행:
  python promo/generate_promo_tts.py
"""
import os
import sys
import time
import json
import torch
import soundfile as sf
from huggingface_hub import snapshot_download
from qwen_tts import Qwen3TTSModel

# Windows 콘솔 UTF-8 출력 보장
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

MODEL_NAME = "Qwen/Qwen3-TTS-12Hz-0.6B-Base"
REF_AUDIO = r"D:\c-바탕화면\fromthenewworld_jarvis\aiasent.wav"
OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "audio", "promo"))

# (파일명, TTS 발음 최적화 문장)
CLIPS = [
    ("m1.wav", "원장님 컴퓨터에 잠든 진료 영상, 그냥 묵혀두실 건가요?"),
    ("m2.wav", "새로 찍을 때도 장비 걱정 끝! 에이아이 안경 쓰고 평소처럼 진료하면, 집도의 일인칭 시야가 그대로 영상이 됩니다."),
    ("m3.wav", "유튜브엔 올릴 수 없던 리얼 임상 케이스, 백 퍼센트 치과의사 폐쇄망과 에이아이 얼굴 차단으로 안전하게 공유하세요."),
    ("m4.wav", "시청 금액은 원장님이 직접 설정! 동료가 볼 때마다 수익과 전국적 평판, 세미나 기회까지 쌓입니다."),
    ("m5.wav", "그렇다면 동료 원장님들은 왜 기꺼이 이 영상을 찾을까요?"),
    ("m6.wav", "환자 케이스가 희한할 때, 누구한테 물어보긴 싫고 그럴 경우가 있지요. 진료 직전 일 분, 랩튜브에서 수술실 일열로 예습하세요."),
    ("m7.wav", "세미나는 돈도 시간도 그렇고, 여기서 희한한 케이스 대처와 실제 사용 재료까지 모두 확인하세요."),
    ("m8.wav", "치과 임상의 모든 노하우가 수익과 성장이 되는 공간, 랩튜브. 지금 삼십 초 사전 등록하세요."),
    # 숏폼 전용 추가 클립 (m1, m6, m7은 재사용)
    ("u2.wav", "새로 찍을 때도 에이아이 안경 쓰고 평소처럼 진료하면, 집도의 일인칭 시야가 그대로 영상이 됩니다."),
    ("u3.wav", "유튜브 노란딱지, 악플 걱정 없는 백 퍼센트 면허 인증 치과의사 폐쇄망과 에이아이 얼굴 자동 차단."),
    ("u4.wav", "시청 금액은 원장님이 직접 설정! 동료가 볼 때마다 수익과 세미나 모객이 자동으로 쌓입니다."),
    ("u5.wav", "치과 진료 영상으로 수익내기, 랩튜브. 지금 삼십 초 사전 등록하세요."),
    ("c3.wav", "치과의사 전용 임상 플랫폼 랩튜브. 지금 삼십 초 사전 등록하세요."),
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

    print(f"[TTS] Device={device}, dtype={dtype}", flush=True)

    model_path = MODEL_NAME
    try:
        candidate = snapshot_download(MODEL_NAME, local_files_only=True)
        if os.path.isfile(os.path.join(candidate, "config.json")):
            model_path = candidate
            print(f"[TTS] Using local HF cache: {model_path}", flush=True)
    except Exception:
        print(f"[TTS] Downloading/loading {MODEL_NAME}...", flush=True)

    t0 = time.time()
    model = Qwen3TTSModel.from_pretrained(model_path, device_map=device, dtype=dtype)
    print(f"[TTS] Model loaded in {time.time() - t0:.1f}s", flush=True)

    t1 = time.time()
    prompt = model.create_voice_clone_prompt(ref_audio=REF_AUDIO, x_vector_only_mode=True)
    print(f"[TTS] Voice clone prompt cached in {time.time() - t1:.1f}s", flush=True)

    manifest = {}
    for idx, (filename, text) in enumerate(CLIPS, 1):
        out_path = os.path.join(OUT_DIR, filename)
        st = time.time()
        max_tokens = min(480, max(120, int(len(text) * 8.5)))
        print(f"[{idx}/{len(CLIPS)}] Generating {filename} ({len(text)} chars, max_tokens={max_tokens})...", flush=True)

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

    manifest_path = os.path.join(OUT_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"[TTS] ALL DONE! Total clips={len(CLIPS)}, manifest={manifest_path}", flush=True)


if __name__ == "__main__":
    main()

