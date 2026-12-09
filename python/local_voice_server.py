"""
100% Local-Only Voice Cloning, TTS & STT Sidecar for Echoself-AI.
Runs strictly on localhost (127.0.0.1:8787) with zero external/DGX uploads:
- Voice Cloning & TTS: Chatterbox ONNX (Q4 quantized via onnxruntime, no PyTorch needed)
- Transcription (STT): faster-whisper (Systran/faster-whisper-base via CTranslate2)
"""

import os
import shutil
import subprocess
import tempfile
import threading
import time
from typing import Optional

import numpy as np
import soundfile as sf
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

# Ensure local ffmpeg is on PATH for .webm / .m4a / .ogg conversion
FFMPEG_DIR = os.path.join(os.path.expanduser("~"), "tools", "ffmpeg")
if os.path.isdir(FFMPEG_DIR) and FFMPEG_DIR not in os.environ.get("PATH", ""):
    os.environ["PATH"] = FFMPEG_DIR + os.pathsep + os.environ.get("PATH", "")

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

app = FastAPI(title="EchoSelf Local Voice Engine", version="1.0.0")

_tts_lock = threading.Lock()
_stt_lock = threading.Lock()
_chatterbox = None
_whisper = None


def get_chatterbox():
    global _chatterbox
    if _chatterbox is None:
        from chatterbox_onnx import ChatterboxOnnx

        _chatterbox = ChatterboxOnnx(quantized=True)
    return _chatterbox


def get_whisper():
    global _whisper
    if _whisper is None:
        from faster_whisper import WhisperModel

        try:
            _whisper = WhisperModel("base", device="cpu", compute_type="int8", local_files_only=True)
        except Exception:
            _whisper = WhisperModel("base", device="cpu", compute_type="int8")
    return _whisper


def ensure_wav_24k(audio_path: str) -> tuple[str, bool]:
    """Convert non-WAV audio (webm/mp3/m4a/ogg) to 24kHz mono WAV via ffmpeg if needed."""
    ext = os.path.splitext(audio_path)[1].lower()
    if ext == ".wav":
        return audio_path, False

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return audio_path, False

    fd, tmp_wav = tempfile.mkstemp(suffix=".wav", prefix="local_conv_")
    os.close(fd)
    proc = subprocess.run(
        [ffmpeg, "-y", "-i", audio_path, "-ac", "1", "-ar", "24000", tmp_wav],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        timeout=30,
    )
    if proc.returncode != 0:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)
        raise RuntimeError(f"ffmpeg conversion failed: {proc.stderr.decode(errors='ignore')[:200]}")
    return tmp_wav, True


def get_audio_duration(path: str) -> float:
    wav_path, is_tmp = ensure_wav_24k(path)
    try:
        info = sf.info(wav_path)
        return round(float(info.duration), 2)
    finally:
        if is_tmp and os.path.exists(wav_path):
            os.remove(wav_path)


class EmbedRequest(BaseModel):
    audio_path: str
    embed_path: str


class TtsRequest(BaseModel):
    text: str
    voice_audio_path: str
    embed_path: Optional[str] = None
    output_path: str
    exaggeration: float = 0.5
    max_new_tokens: int = 380


class SttRequest(BaseModel):
    audio_path: str
    language: Optional[str] = None


@app.get("/health")
def health():
    return {
        "ok": True,
        "engine": "chatterbox-onnx-q4 + faster-whisper-base",
        "chatterbox_loaded": _chatterbox is not None,
        "whisper_loaded": _whisper is not None,
        "local_only": True,
    }


@app.post("/embed")
def embed_voice(req: EmbedRequest):
    if not os.path.exists(req.audio_path):
        raise HTTPException(status_code=404, detail="Reference audio file not found")

    started = time.time()
    wav_path, is_tmp = ensure_wav_24k(req.audio_path)
    try:
        info = sf.info(wav_path)
        duration_secs = round(float(info.duration), 2)
        with _tts_lock:
            cb = get_chatterbox()
            cond_emb, prompt_token, ref_x_vector, prompt_feat = cb.embed_speaker(wav_path)
            os.makedirs(os.path.dirname(req.embed_path), exist_ok=True)
            np.savez(
                req.embed_path,
                cond_emb=cond_emb,
                prompt_token=prompt_token,
                ref_x_vector=ref_x_vector,
                prompt_feat=prompt_feat,
            )
        return {
            "ok": True,
            "duration_secs": duration_secs,
            "latency_ms": int((time.time() - started) * 1000),
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if is_tmp and os.path.exists(wav_path):
            os.remove(wav_path)


@app.post("/tts")
def synthesize_tts(req: TtsRequest):
    clean_text = (req.text or "").strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Text is required")
    if not os.path.exists(req.voice_audio_path):
        raise HTTPException(status_code=404, detail="Voice reference file not found")

    started = time.time()
    wav_path = None
    is_tmp = False
    try:
        from chatterbox_onnx import S3GEN_SR

        with _tts_lock:
            cb = get_chatterbox()
            if req.embed_path and os.path.exists(req.embed_path):
                data = np.load(req.embed_path)
                cond_emb = data["cond_emb"]
                prompt_token = data["prompt_token"]
                ref_x_vector = data["ref_x_vector"]
                prompt_feat = data["prompt_feat"]
            else:
                wav_path, is_tmp = ensure_wav_24k(req.voice_audio_path)
                cond_emb, prompt_token, ref_x_vector, prompt_feat = cb.embed_speaker(wav_path)
                if req.embed_path:
                    os.makedirs(os.path.dirname(req.embed_path), exist_ok=True)
                    np.savez(
                        req.embed_path,
                        cond_emb=cond_emb,
                        prompt_token=prompt_token,
                        ref_x_vector=ref_x_vector,
                        prompt_feat=prompt_feat,
                    )

            # Limit token budget cleanly (~25 speech tokens per second) for snappy CPU turns
            est_tokens = max(140, min(int(req.max_new_tokens), max(160, len(clean_text) * 4)))
            wav = cb._generate_waveform(
                clean_text,
                cond_emb,
                prompt_token,
                ref_x_vector,
                prompt_feat,
                est_tokens,
                float(req.exaggeration),
            )
            os.makedirs(os.path.dirname(req.output_path), exist_ok=True)
            sf.write(req.output_path, wav, S3GEN_SR)

        return {
            "ok": True,
            "output_path": req.output_path,
            "sample_rate": int(S3GEN_SR),
            "duration_secs": round(float(len(wav)) / float(S3GEN_SR), 2),
            "bytes": os.path.getsize(req.output_path),
            "latency_ms": int((time.time() - started) * 1000),
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if is_tmp and wav_path and os.path.exists(wav_path):
            os.remove(wav_path)


@app.post("/stt")
def transcribe_stt(req: SttRequest):
    if not os.path.exists(req.audio_path):
        raise HTTPException(status_code=404, detail="Audio file not found")

    started = time.time()
    wav_path, is_tmp = ensure_wav_24k(req.audio_path)
    try:
        audio_np, sr = sf.read(wav_path, dtype="float32")
        if audio_np.ndim > 1:
            audio_np = np.mean(audio_np, axis=1)
        if sr != 16000:
            from scipy.signal import resample_poly
            import math

            g = math.gcd(int(sr), 16000)
            audio_np = resample_poly(audio_np, 16000 // g, int(sr) // g).astype(np.float32)

        with _stt_lock:
            model = get_whisper()
            lang = req.language if req.language and req.language != "auto" else None
            segments, info = model.transcribe(audio_np, language=lang, beam_size=1)
            text = " ".join(seg.text.strip() for seg in segments).strip()
        return {
            "ok": True,
            "text": text,
            "language": info.language,
            "duration_secs": round(float(info.duration), 2),
            "latency_ms": int((time.time() - started) * 1000),
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if is_tmp and os.path.exists(wav_path):
            os.remove(wav_path)


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("LOCAL_VOICE_PORT", "8787"))
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")
