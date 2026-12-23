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
from typing import Literal, Optional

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
_avatar_lock = threading.Lock()
_yolo_lock = threading.Lock()
_chatterbox = None
_whisper = None
_wav2lip_sess = None
_gfpgan_sess = None
_modnet_sess = None
_yolo_sess = None
_mel_basis = None
_face_cache: dict = {}

AVATAR_CACHE_DIR = os.path.join(os.path.expanduser("~"), ".cache", "echoself_avatar")
WAV2LIP_URL = "https://huggingface.co/bluefoxcreation/Wav2lip-Onnx/resolve/main/wav2lip_gan.onnx"
YUNET_URL = "https://huggingface.co/opencv/face_detection_yunet/resolve/main/face_detection_yunet_2023mar.onnx"
GFPGAN_URL = "https://huggingface.co/Neus/GFPGANv1.4/resolve/main/GFPGANv1.4.onnx"
MODNET_URL = "https://huggingface.co/onnx-community/modnet-webnn/resolve/main/onnx/model.onnx"
YOLOV8_URL = "https://huggingface.co/Kalray/yolov8/resolve/main/yolov8s.onnx"

COCO_CLASSES = [
    "person", "bicycle", "car", "motorcycle", "airplane", "bus", "train", "truck", "boat",
    "traffic light", "fire hydrant", "stop sign", "parking meter", "bench", "bird", "cat", "dog",
    "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe", "backpack", "umbrella",
    "handbag", "tie", "suitcase", "frisbee", "skis", "snowboard", "sports ball", "kite",
    "baseball bat", "baseball glove", "skateboard", "surfboard", "tennis racket", "bottle",
    "wine glass", "cup", "fork", "knife", "spoon", "bowl", "banana", "apple", "sandwich", "orange",
    "broccoli", "carrot", "hot dog", "pizza", "donut", "cake", "chair", "couch", "potted plant",
    "bed", "dining table", "toilet", "tv", "laptop", "mouse", "remote", "keyboard", "cell phone",
    "microwave", "oven", "toaster", "sink", "refrigerator", "book", "clock", "vase", "scissors",
    "teddy bear", "hair drier", "toothbrush",
]
_BG_FURNITURE_CLASSES = {
    "chair", "couch", "bed", "dining table", "toilet", "tv", "refrigerator", "oven", "sink", "microwave"
}


def get_chatterbox():
    global _chatterbox
    if _chatterbox is None:
        from chatterbox_onnx import ChatterboxOnnx

        # Reuse complete local assets without Hub metadata writes or network checks.
        # Keep the package's normal download path for first-time installations.
        class LazySession:
            def __init__(self, load):
                self.load = load
                self.session = None

            def run(self, *args, **kwargs):
                if self.session is None:
                    self.session = self.load()
                return self.session.run(*args, **kwargs)

        class CachedChatterbox(ChatterboxOnnx):
            def embed_speaker(self, source_audio_path):
                # Match the model's mono float32 input without librosa's JIT cache.
                from chatterbox_onnx import S3GEN_SR
                import soxr
                frames, rate = sf.read(source_audio_path, dtype="float32", always_2d=True)
                mono = frames.mean(axis=1)
                if not mono.size or not np.isfinite(mono).all() or np.max(np.abs(mono)) < .001:
                    raise ValueError("Choose a recording with audible speech.")
                if rate != S3GEN_SR:
                    mono = soxr.resample(mono, rate, S3GEN_SR, quality="HQ")
                return self.speech_encoder_session.run(None, {"audio_values": mono[None, :]})

            def _load_tokenizer(self):
                from tokenizers import Tokenizer
                path = os.path.join(self.output_dir, "tokenizer.json")
                if os.path.isfile(path):
                    return Tokenizer.from_file(path)
                return super()._load_tokenizer()

            def _download_and_get_session(self, filename):
                # Enrolment only needs the speech encoder. Saved profiles skip it.
                return LazySession(lambda: self._open_model(filename))

            def _open_model(self, filename, force_cpu=False):
                import onnxruntime as ort
                path = os.path.join(self.output_dir, "onnx", filename)
                if os.path.isfile(path) and os.path.isfile(path + "_data"):
                    options = ort.SessionOptions()
                    options.intra_op_num_threads = min(6, os.cpu_count() or 4)
                    if filename == "conditional_decoder.onnx":
                        # Skip expensive memory reuse planning on the large decoder
                        # graph, and offload flow matching to DirectML GPU when present.
                        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
                        options.enable_mem_reuse = False
                        providers = (
                            ["DmlExecutionProvider", "CPUExecutionProvider"]
                            if not force_cpu and "DmlExecutionProvider" in ort.get_available_providers()
                            else ["CPUExecutionProvider"]
                        )
                        return ort.InferenceSession(path, options, providers=providers)
                    options.add_session_config_entry("session.intra_op.allow_spinning", "1")
                    return ort.InferenceSession(path, options, providers=["CPUExecutionProvider"])
                return super()._download_and_get_session(filename)

            def get_cpu_decoder(self):
                sess = getattr(self, "_cpu_decoder_session", None)
                if sess is None:
                    sess = self._open_model("conditional_decoder.onnx", force_cpu=True)
                    self._cpu_decoder_session = sess
                return sess

            def generate_chunk(
                self,
                text: str,
                cond_emb,
                prompt_token,
                ref_x_vector,
                prompt_feat,
                max_new_tokens: int,
                exaggeration: float,
            ):
                from chatterbox_onnx import START_SPEECH_TOKEN, STOP_SPEECH_TOKEN

                encoding = self.tokenizer.encode(text)
                input_ids = np.array([encoding.ids], dtype=np.int64)
                position_ids = np.where(
                    input_ids >= START_SPEECH_TOKEN,
                    0,
                    np.arange(input_ids.shape[1])[np.newaxis, :] - 1,
                )
                ort_embed_tokens_inputs = {
                    "input_ids": input_ids,
                    "position_ids": position_ids,
                    "exaggeration": np.array([exaggeration], dtype=np.float32),
                }
                generate_tokens = np.array([[START_SPEECH_TOKEN]], dtype=np.int64)
                past_key_values = None
                attention_mask = None

                for i in range(max_new_tokens):
                    inputs_embeds = self.embed_tokens_session.run(None, ort_embed_tokens_inputs)[0]
                    if i == 0:
                        inputs_embeds = np.concatenate((cond_emb, inputs_embeds), axis=1)
                        batch_size, seq_len, _ = inputs_embeds.shape
                        past_key_values = {
                            f"past_key_values.{layer}.{kv}": np.zeros(
                                [batch_size, self.num_key_value_heads, 0, self.head_dim], dtype=np.float32
                            )
                            for layer in range(self.num_hidden_layers)
                            for kv in ("key", "value")
                        }
                        attention_mask = np.ones((batch_size, seq_len), dtype=np.int64)

                    logits, *present_key_values = self.llama_with_past_session.run(
                        None,
                        dict(inputs_embeds=inputs_embeds, attention_mask=attention_mask, **past_key_values),
                    )
                    logits = logits[:, -1, :]
                    next_token_logits = self.repetition_processor(generate_tokens[:, -1:], logits)
                    next_token = np.argmax(next_token_logits, axis=-1, keepdims=True).astype(np.int64)
                    generate_tokens = np.concatenate((generate_tokens, next_token), axis=-1)
                    if (next_token.flatten() == STOP_SPEECH_TOKEN).all():
                        break
                    position_ids = np.full((input_ids.shape[0], 1), i + 1, dtype=np.int64)
                    ort_embed_tokens_inputs["input_ids"] = next_token
                    ort_embed_tokens_inputs["position_ids"] = position_ids
                    attention_mask = np.concatenate(
                        [attention_mask, np.ones((batch_size, 1), dtype=np.int64)], axis=1
                    )
                    for j, key in enumerate(past_key_values):
                        past_key_values[key] = present_key_values[j]

                # Keep conditioning compact (~2.6s acoustic prompt) so single 160-char turns fit fast in 4GB DirectML VRAM.
                pt = prompt_token[:, :64]
                pf = prompt_feat[:, : int(pt.shape[1] * 2), :]
                speech_tokens = generate_tokens[:, 1:-1]
                if speech_tokens.shape[1] < 4:
                    speech_tokens = generate_tokens[:, 1:]
                full_tokens = np.concatenate([pt, speech_tokens], axis=1)
                dec_input = {
                    "speech_tokens": full_tokens,
                    "speaker_embeddings": ref_x_vector,
                    "speaker_features": pf,
                }
                try:
                    wav = self.cond_decoder_session.run(None, dec_input)[0]
                except Exception:
                    wav = self.get_cpu_decoder().run(None, dec_input)[0]
                return np.squeeze(wav, axis=0)

        _chatterbox = CachedChatterbox(quantized=True)
    return _chatterbox


def _split_tts_chunks(text: str, max_chars: int = 160) -> list[str]:
    import re
    cleaned = re.sub(r"\s+", " ", (text or "").strip())
    if not cleaned:
        return []
    if len(cleaned) <= max_chars:
        return [cleaned]
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", cleaned) if s.strip()]
    chunks: list[str] = []
    current = ""
    for sent in sentences:
        if len(sent) > max_chars:
            if current:
                chunks.append(current)
                current = ""
            parts = [p.strip() for p in re.split(r"(?<=[,;:])\s+", sent) if p.strip()]
            buf = ""
            for part in parts:
                if len(part) > max_chars:
                    if buf:
                        chunks.append(buf)
                        buf = ""
                    words = part.split(" ")
                    cur_w = ""
                    for w in words:
                        nxt = f"{cur_w} {w}".strip()
                        if len(nxt) <= max_chars:
                            cur_w = nxt
                        else:
                            if cur_w:
                                chunks.append(cur_w)
                            cur_w = w
                    if cur_w:
                        buf = cur_w
                else:
                    nxt = f"{buf} {part}".strip()
                    if len(nxt) <= max_chars:
                        buf = nxt
                    else:
                        if buf:
                            chunks.append(buf)
                        buf = part
            if buf:
                chunks.append(buf)
        else:
            nxt = f"{current} {sent}".strip()
            if len(nxt) <= max_chars:
                current = nxt
            else:
                if current:
                    chunks.append(current)
                current = sent
    if current:
        chunks.append(current)
    return chunks or [cleaned[:max_chars]]


def warmup_chatterbox():
    try:
        cache_onnx = os.path.expanduser(os.path.join("~", ".cache", "chatterbox_onnx", "onnx"))
        if not os.path.isfile(os.path.join(cache_onnx, "conditional_decoder.onnx")):
            return
        with _tts_lock:
            cb = get_chatterbox()
            # Force-load LM + DirectML decoder and compile GPU shaders before the first user reply.
            dummy_ids = np.array([[1]], dtype=np.int64)
            _ = cb.embed_tokens_session.run(
                None,
                {
                    "input_ids": dummy_ids,
                    "position_ids": np.array([[0]], dtype=np.int64),
                    "exaggeration": np.array([0.5], dtype=np.float32),
                },
            )
            _ = cb.llama_with_past_session.run(
                None,
                dict(
                    inputs_embeds=np.zeros((1, 2, 1024), dtype=np.float32),
                    attention_mask=np.ones((1, 2), dtype=np.int64),
                    **{
                        f"past_key_values.{l}.{kv}": np.zeros([1, 16, 0, 64], dtype=np.float32)
                        for l in range(30)
                        for kv in ("key", "value")
                    },
                ),
            )
            _ = cb.cond_decoder_session.run(
                None,
                {
                    "speech_tokens": np.full((1, 48), 500, dtype=np.int64),
                    "speaker_embeddings": np.zeros((1, 192), dtype=np.float32),
                    "speaker_features": np.zeros((1, 64, 80), dtype=np.float32),
                },
            )
    except Exception:
        pass


def get_whisper():
    global _whisper
    if _whisper is None:
        from faster_whisper import WhisperModel

        try:
            _whisper = WhisperModel(
                "base",
                device="cpu",
                compute_type="int8",
                cpu_threads=4,
                local_files_only=True,
            )
        except Exception:
            _whisper = WhisperModel("base", device="cpu", compute_type="int8", cpu_threads=4)
    return _whisper


def ensure_wav_rate(audio_path: str, sample_rate: int = 24000) -> tuple[str, bool]:
    """Convert non-WAV audio (webm/mp3/m4a/ogg) to target mono WAV via ffmpeg if needed."""
    ext = os.path.splitext(audio_path)[1].lower()
    if ext == ".wav":
        return audio_path, False

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return audio_path, False

    fd, tmp_wav = tempfile.mkstemp(suffix=".wav", prefix="local_conv_")
    os.close(fd)
    proc = subprocess.run(
        [ffmpeg, "-y", "-i", audio_path, "-ac", "1", "-ar", str(sample_rate), tmp_wav],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        timeout=30,
    )
    if proc.returncode != 0:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)
        raise RuntimeError(f"ffmpeg conversion failed: {proc.stderr.decode(errors='ignore')[:200]}")
    return tmp_wav, True


def ensure_wav_24k(audio_path: str) -> tuple[str, bool]:
    return ensure_wav_rate(audio_path, 24000)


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

            chunks = _split_tts_chunks(clean_text, 160)
            wav_parts: list[np.ndarray] = []
            gap = np.zeros(int(S3GEN_SR * 0.02), dtype=np.float32)
            for idx, chunk in enumerate(chunks):
                est_tokens = max(48, min(200, int(len(chunk) * 2.0) + 28))
                part = cb.generate_chunk(
                    chunk,
                    cond_emb,
                    prompt_token,
                    ref_x_vector,
                    prompt_feat,
                    est_tokens,
                    float(req.exaggeration),
                )
                wav_parts.append(part.astype(np.float32, copy=False))
                if idx + 1 < len(chunks):
                    wav_parts.append(gap)
            wav = np.concatenate(wav_parts) if len(wav_parts) > 1 else wav_parts[0]
            out_dir = os.path.dirname(os.path.abspath(req.output_path))
            if out_dir:
                os.makedirs(out_dir, exist_ok=True)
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
    wav_path, is_tmp = ensure_wav_rate(req.audio_path, 16000)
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
            segments, info = model.transcribe(
                audio_np,
                language=lang,
                beam_size=1,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 250},
                without_timestamps=True,
                condition_on_previous_text=False,
            )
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


# =============================================================================
# Photorealistic Lip-Sync Avatar Engine (Wav2Lip-GAN ONNX + YuNet + FFmpeg)
# =============================================================================

def _ensure_avatar_models() -> tuple[str, str]:
    import urllib.request

    os.makedirs(AVATAR_CACHE_DIR, exist_ok=True)
    w2l_path = os.path.join(AVATAR_CACHE_DIR, "wav2lip_gan.onnx")
    yunet_path = os.path.join(AVATAR_CACHE_DIR, "face_detection_yunet_2023mar.onnx")
    if not os.path.exists(w2l_path) or os.path.getsize(w2l_path) < 1_000_000:
        urllib.request.urlretrieve(WAV2LIP_URL, w2l_path)
    if not os.path.exists(yunet_path) or os.path.getsize(yunet_path) < 100_000:
        urllib.request.urlretrieve(YUNET_URL, yunet_path)
    return w2l_path, yunet_path


def _create_ort_session(model_path: str, prefer_gpu: bool = True):
    import onnxruntime as ort

    available = ort.get_available_providers()
    opts = ort.SessionOptions()
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    if prefer_gpu and "DmlExecutionProvider" in available:
        opts.enable_mem_pattern = False
        try:
            return ort.InferenceSession(
                model_path,
                sess_options=opts,
                providers=["DmlExecutionProvider", "CPUExecutionProvider"],
            )
        except Exception:
            pass
    opts.intra_op_num_threads = min(8, max(4, (os.cpu_count() or 8) - 2))
    opts.inter_op_num_threads = 2
    return ort.InferenceSession(model_path, sess_options=opts, providers=["CPUExecutionProvider"])


def get_wav2lip(force_cpu: bool = False):
    global _wav2lip_sess
    if force_cpu or _wav2lip_sess is None:
        w2l_path, _ = _ensure_avatar_models()
        sess = _create_ort_session(w2l_path, prefer_gpu=not force_cpu)
        try:
            sess.run(
                None,
                {
                    "mel": np.zeros((32, 1, 80, 16), dtype=np.float32),
                    "vid": np.zeros((32, 6, 96, 96), dtype=np.float32),
                },
            )
            _wav2lip_sess = sess
        except Exception:
            if not force_cpu:
                sess = _create_ort_session(w2l_path, prefer_gpu=False)
                _wav2lip_sess = sess
            else:
                raise
    return _wav2lip_sess


def get_gfpgan():
    global _gfpgan_sess
    if _gfpgan_sess is None:
        import urllib.request

        os.makedirs(AVATAR_CACHE_DIR, exist_ok=True)
        gfp_path = os.path.join(AVATAR_CACHE_DIR, "GFPGANv1.4.onnx")
        if not os.path.exists(gfp_path) or os.path.getsize(gfp_path) < 10_000_000:
            urllib.request.urlretrieve(GFPGAN_URL, gfp_path)
        _gfpgan_sess = _create_ort_session(gfp_path, prefer_gpu=True)
    return _gfpgan_sess


def get_modnet():
    global _modnet_sess
    if _modnet_sess is None:
        import urllib.request

        os.makedirs(AVATAR_CACHE_DIR, exist_ok=True)
        mp = os.path.join(AVATAR_CACHE_DIR, "modnet.onnx")
        if not os.path.exists(mp) or os.path.getsize(mp) < 5_000_000:
            urllib.request.urlretrieve(MODNET_URL, mp)
        _modnet_sess = _create_ort_session(mp, prefer_gpu=True)
    return _modnet_sess


def _detect_primary_face(img: np.ndarray, yunet_path: str):
    """Detect face bounding box + 5 YuNet landmarks (right_eye, left_eye, nose, mouth_r, mouth_l)."""
    import cv2

    h, w = img.shape[:2]
    try:
        detector = cv2.FaceDetectorYN.create(yunet_path, "", (w, h), 0.48, 0.3, 5000)
        _, faces = detector.detect(img)
        if faces is not None and len(faces) > 0:
            best = max(faces, key=lambda f: float(f[2] * f[3]))
            bx, by, bw, bh = int(best[0]), int(best[1]), int(best[2]), int(best[3])
            return {
                "detected": True,
                "face_box": [bx, by, bw, bh],
                "right_eye": [float(best[4]), float(best[5])],
                "left_eye": [float(best[6]), float(best[7])],
                "nose": [float(best[8]), float(best[9])],
                "mouth_right": [float(best[10]), float(best[11])],
                "mouth_left": [float(best[12]), float(best[13])],
            }
    except Exception:
        pass

    try:
        cascade = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        )
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        rects = cascade.detectMultiScale(gray, 1.1, 4, minSize=(48, 48))
        if len(rects) > 0:
            best = max(rects, key=lambda r: int(r[2] * r[3]))
            bx, by, bw, bh = int(best[0]), int(best[1]), int(best[2]), int(best[3])
            return {
                "detected": True,
                "face_box": [bx, by, bw, bh],
                "right_eye": [bx + bw * 0.32, by + bh * 0.38],
                "left_eye": [bx + bw * 0.68, by + bh * 0.38],
                "nose": [bx + bw * 0.50, by + bh * 0.57],
                "mouth_right": [bx + bw * 0.36, by + bh * 0.76],
                "mouth_left": [bx + bw * 0.64, by + bh * 0.76],
            }
    except Exception:
        pass

    bx, by, bw, bh = int(w * 0.25), int(h * 0.14), int(w * 0.50), int(h * 0.52)
    return {
        "detected": False,
        "face_box": [bx, by, bw, bh],
        "right_eye": [bx + bw * 0.32, by + bh * 0.38],
        "left_eye": [bx + bw * 0.68, by + bh * 0.38],
        "nose": [bx + bw * 0.50, by + bh * 0.57],
        "mouth_right": [bx + bw * 0.36, by + bh * 0.76],
        "mouth_left": [bx + bw * 0.64, by + bh * 0.76],
    }


def _prepare_portrait_and_face(photo_path: str) -> dict:
    import cv2

    mtime = os.path.getmtime(photo_path)
    cached = _face_cache.get(photo_path)
    if cached and cached.get("mtime") == mtime:
        return cached

    raw = cv2.imread(photo_path)
    if raw is None:
        raise ValueError(f"Unable to read portrait image: {photo_path}")

    _, yunet_path = _ensure_avatar_models()

    # Work at high resolution first so wide/waist-up photos can auto-frame tightly on head & shoulders
    rh, rw = raw.shape[:2]
    det_scale = min(1.0, 1440.0 / float(max(rw, rh)))
    det_img = (
        cv2.resize(raw, (max(64, int(rw * det_scale)), max(64, int(rh * det_scale))), interpolation=cv2.INTER_AREA)
        if det_scale < 1.0
        else raw
    )
    first_det = _detect_primary_face(det_img, yunet_path)
    if first_det["detected"]:
        bx0, by0, bw0, bh0 = first_det["face_box"]
        dw, dh = det_img.shape[1], det_img.shape[0]
        # Auto head-and-shoulders framing whenever the face covers < 34% of photo width (e.g. waist-up/full-body)
        if bw0 / float(max(1, dw)) < 0.34:
            cx = bx0 + bw0 * 0.5
            cy = by0 + bh0 * 0.55
            crop_w = max(bw0 * 2.75, 280.0)
            crop_h = max(crop_w * 1.08, bh0 * 2.9)
            cx1 = max(0, int(round(cx - crop_w * 0.5)))
            cx2 = min(dw, int(round(cx + crop_w * 0.5)))
            cy1 = max(0, int(round(cy - crop_h * 0.44)))
            cy2 = min(dh, int(round(cy + crop_h * 0.56)))
            if (cx2 - cx1) >= bw0 * 1.6 and (cy2 - cy1) >= bh0 * 1.6:
                det_img = det_img[cy1:cy2, cx1:cx2]

    # Resize framed portrait cleanly to target studio size (up to 720px longest edge)
    fh0, fw0 = det_img.shape[:2]
    if max(fw0, fh0) > 720:
        scale = 720.0 / float(max(fw0, fh0))
        w = int(fw0 * scale)
        h = int(fh0 * scale)
        interp = cv2.INTER_AREA
    elif max(fw0, fh0) < 512:
        scale = min(1.8, 576.0 / float(max(fw0, fh0)))
        w = int(fw0 * scale)
        h = int(fh0 * scale)
        interp = cv2.INTER_LANCZOS4
    else:
        w, h = fw0, fh0
        interp = cv2.INTER_LANCZOS4

    w = max(64, w - (w % 2))
    h = max(64, h - (h % 2))
    img = cv2.resize(det_img, (w, h), interpolation=interp)

    det = _detect_primary_face(img, yunet_path)
    bx, by, bw, bh = det["face_box"]
    eyes = (tuple(det["right_eye"]), tuple(det["left_eye"]))
    nose = tuple(det["nose"])
    mouth_right = tuple(det["mouth_right"])
    mouth_left = tuple(det["mouth_left"])

    # Canonical Wav2Lip s3fd-aligned square crop: forehead/eyebrows down to chin (+5% chin margin)
    # so nose sits around y=0.54 and mouth sits cleanly around y=0.70 inside the 96x96 input.
    y1 = max(0, int(round(by + bh * 0.06)))
    y2 = min(h, int(round(by + bh * 1.05)))
    side = max(96, min(y2 - y1, w, h))
    y2 = min(h, y1 + side)
    y1 = max(0, y2 - side)
    cx = bx + bw * 0.5
    x1 = int(round(cx - side * 0.5))
    x1 = max(0, min(w - side, x1))
    x2 = x1 + side

    # Compute foreground person alpha matte + clean static background ONCE via MODNet
    fg_alpha = None
    bg_clean = None
    try:
        m_sess = get_modnet()
        mw_in = max(256, min(512, int(round(w / 32.0)) * 32))
        mh_in = max(256, min(512, int(round(h / 32.0)) * 32))
        rgb_in = cv2.cvtColor(cv2.resize(img, (mw_in, mh_in), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
        inp_m = ((rgb_in.astype(np.float32) / 255.0) - 0.5) / 0.5
        inp_m = np.transpose(inp_m, (2, 0, 1))[np.newaxis, ...].astype(np.float32)
        alpha_raw = m_sess.run(None, {m_sess.get_inputs()[0].name: inp_m})[0][0, 0]
        alpha_full = cv2.resize(np.clip(alpha_raw, 0.0, 1.0), (w, h), interpolation=cv2.INTER_LINEAR)
        fg_alpha = cv2.GaussianBlur(alpha_full.astype(np.float32), (5, 5), 0)[..., np.newaxis]

        # Dilate person hole slightly & compute clean static background (solid fill for studio cutouts, inpaint for rooms)
        border_mask = np.zeros((h, w), dtype=bool)
        border_mask[: max(8, h // 12), :] = True
        border_mask[:, : max(8, w // 12)] = True
        border_mask[:, -max(8, w // 12) :] = True
        bg_samples = img[border_mask & (alpha_full < 0.15)]
        if len(bg_samples) >= 50 and float(np.std(bg_samples)) < 14.0:
            fill_bgr = np.median(bg_samples, axis=0).astype(np.float32)
            bg_clean = np.empty((h, w, 3), dtype=np.float32)
            bg_clean[:, :] = fill_bgr
        else:
            hole = (alpha_full > 0.25).astype(np.uint8) * 255
            hole = cv2.dilate(hole, np.ones((19, 19), dtype=np.uint8), iterations=1)
            bg_clean = cv2.inpaint(img, hole, 9, cv2.INPAINT_TELEA).astype(np.float32)
    except Exception:
        fg_alpha = None
        bg_clean = None

    info = {
        "mtime": mtime,
        "img": img,
        "w": w,
        "h": h,
        "bbox": [x1, y1, x2, y2],
        "face_box": [bx, by, bw, bh],
        "eyes": eyes,
        "right_eye": det["right_eye"],
        "left_eye": det["left_eye"],
        "nose": det["nose"],
        "mouth_right": det["mouth_right"],
        "mouth_left": det["mouth_left"],
        "face_detected": det["detected"],
        "fg_alpha": fg_alpha,
        "bg_clean": bg_clean,
    }
    _face_cache[photo_path] = info
    return info


def _wav2lip_mel_chunks(audio_path: str, speed: float = 1.0, fps: int = 25) -> tuple[list[np.ndarray], str, bool, float]:
    """Compute exact 80-bin Wav2Lip log-mel spectrogram chunks aligned at 25 FPS."""
    global _mel_basis
    import librosa
    from scipy import signal

    ffmpeg = shutil.which("ffmpeg")
    fd, tmp_wav = tempfile.mkstemp(suffix=".wav", prefix="w2l_audio_")
    os.close(fd)

    cmd = [ffmpeg or "ffmpeg", "-y", "-i", audio_path]
    clamped_speed = max(0.7, min(1.5, float(speed)))
    if abs(clamped_speed - 1.0) > 0.02:
        cmd += ["-filter:a", f"atempo={clamped_speed:.2f}"]
    cmd += ["-ac", "1", "-ar", "16000", tmp_wav]

    proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=45)
    if proc.returncode != 0:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)
        raise RuntimeError(f"Audio prep failed: {proc.stderr.decode(errors='ignore')[:200]}")

    wav, _ = sf.read(tmp_wav, dtype="float32")
    if wav.ndim > 1:
        wav = np.mean(wav, axis=1)
    duration_secs = float(len(wav)) / 16000.0

    # Wav2Lip exact pre-emphasis & STFT parameters
    preemph = signal.lfilter([1.0, -0.97], [1.0], wav)
    D = librosa.stft(y=preemph, n_fft=800, hop_length=200, win_length=800)
    if _mel_basis is None:
        _mel_basis = librosa.filters.mel(sr=16000, n_fft=800, n_mels=80, fmin=55, fmax=7600)
    mel_spec = np.dot(_mel_basis, np.abs(D))
    mel_db = 20.0 * np.log10(np.maximum(1e-5, mel_spec)) - 20.0
    # Normalize symmetrically to [-4, 4] matching Wav2Lip training
    mel_norm = np.clip((2.0 * 4.0) * ((mel_db + 100.0) / 100.0) - 4.0, -4.0, 4.0).astype(np.float32)

    mel_step_size = 16
    mel_idx_multiplier = 80.0 / float(fps)
    chunks: list[np.ndarray] = []
    i = 0
    while True:
        start_idx = int(i * mel_idx_multiplier)
        if start_idx + mel_step_size > mel_norm.shape[1]:
            if len(chunks) == 0:
                padded = np.pad(mel_norm, ((0, 0), (0, max(0, mel_step_size - mel_norm.shape[1]))))
                chunks.append(padded[:, :mel_step_size])
            else:
                chunks.append(mel_norm[:, -mel_step_size:])
            break
        chunks.append(mel_norm[:, start_idx : start_idx + mel_step_size])
        i += 1

    # Trim or align chunk count tightly to audio duration at 25 fps
    target_frames = max(1, int(round(duration_secs * fps)))
    if len(chunks) > target_frames:
        chunks = chunks[:target_frames]
    while len(chunks) < target_frames:
        chunks.append(chunks[-1])

    # Per-frame speech RMS energy for smooth silence gating (eliminates static mouth smudge on pauses)
    samples_per_frame = max(1, int(round(16000.0 / float(fps))))
    raw_energy = np.zeros(target_frames, dtype=np.float32)
    for idx in range(target_frames):
        s0 = idx * samples_per_frame
        s1 = min(len(wav), s0 + samples_per_frame)
        if s1 > s0:
            raw_energy[idx] = float(np.sqrt(np.mean(wav[s0:s1] ** 2)))
    peak = max(1e-4, float(np.percentile(raw_energy, 95))) if target_frames > 0 else 1.0
    norm_e = raw_energy / peak
    # Smooth 3-frame window so transitions in and out of words look organic
    smooth_e = np.convolve(np.pad(norm_e, (1, 1), mode="edge"), [0.25, 0.5, 0.25], mode="valid")
    speech_weights = np.clip((smooth_e - 0.02) / 0.14, 0.25, 1.0).astype(np.float32)

    return chunks, tmp_wav, True, duration_secs, speech_weights


def _apply_natural_blink(frame: np.ndarray, eyes, blink_strength: float) -> None:
    """Apply subtle natural eyelid blink around detected YuNet eye landmarks."""
    if not eyes or blink_strength <= 0.02:
        return
    import cv2

    h, w = frame.shape[:2]
    eye_dist = np.hypot(eyes[0][0] - eyes[1][0], eyes[0][1] - eyes[1][1])
    rx = max(6, int(eye_dist * 0.17))
    ry = max(4, int(rx * 0.58))

    for cx, cy in eyes:
        ix, iy = int(round(cx)), int(round(cy))
        x1, y1 = max(0, ix - rx), max(0, iy - ry)
        x2, y2 = min(w, ix + rx), min(h, iy + ry)
        if x2 - x1 < 6 or y2 - y1 < 4:
            continue
        roi = frame[y1:y2, x1:x2]
        # Compress upper lid region smoothly toward skin tone
        skin_color = np.median(frame[max(0, y1 - 4) : max(1, y1), x1:x2], axis=(0, 1))
        mask = np.zeros((y2 - y1, x2 - x1, 1), dtype=np.float32)
        cv2.ellipse(
            mask,
            ((x2 - x1) // 2, (y2 - y1) // 2),
            (max(2, (x2 - x1) // 2 - 1), max(2, int((y2 - y1) * 0.45 * blink_strength))),
            0,
            0,
            360,
            1.0,
            -1,
        )
        mask = cv2.GaussianBlur(mask, (5, 5), 0)[..., np.newaxis]
        blended = roi.astype(np.float32) * (1.0 - mask * 0.88) + skin_color * (mask * 0.88)
        frame[y1:y2, x1:x2] = np.clip(blended, 0, 255).astype(np.uint8)


class AvatarPrepareRequest(BaseModel):
    photo_path: str


class AvatarRenderRequest(BaseModel):
    photo_path: str
    audio_path: str
    output_path: str
    speed: float = 1.0
    hq_enhance: bool = False


def _enhance_face_gfpgan(frame: np.ndarray, face_box: list[int]) -> np.ndarray:
    """Run GFPGANv1.4 ONNX face restoration on the padded square face region."""
    import cv2

    sess = get_gfpgan()
    h, w = frame.shape[:2]
    bx, by, bw, bh = face_box
    side = int(max(bw, bh) * 1.48)
    cx, cy = bx + bw // 2, by + bh // 2
    x1 = max(0, cx - side // 2)
    y1 = max(0, cy - side // 2)
    x2 = min(w, x1 + side)
    y2 = min(h, y1 + side)
    if (x2 - x1) < 32 or (y2 - y1) < 32:
        return frame

    crop = frame[y1:y2, x1:x2]
    ch, cw = crop.shape[:2]
    rgb = cv2.cvtColor(cv2.resize(crop, (512, 512), interpolation=cv2.INTER_CUBIC), cv2.COLOR_BGR2RGB)
    inp = ((rgb.astype(np.float32) / 255.0) - 0.5) / 0.5
    inp = np.transpose(inp, (2, 0, 1))[np.newaxis, ...].astype(np.float32)

    out = sess.run(None, {sess.get_inputs()[0].name: inp})[0][0]
    out_img = np.clip((np.transpose(out, (1, 2, 0)) * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    bgr_restored = cv2.resize(cv2.cvtColor(out_img, cv2.COLOR_RGB2BGR), (cw, ch), interpolation=cv2.INTER_CUBIC)

    # Soft vignette mask so outer edges melt cleanly into original portrait background
    mask = np.zeros((ch, cw), dtype=np.float32)
    cv2.ellipse(mask, (cw // 2, ch // 2), (int(cw * 0.42), int(ch * 0.44)), 0, 0, 360, 0.78, -1)
    mask = cv2.GaussianBlur(mask, (31, 31), 0)[..., np.newaxis]
    blended = bgr_restored.astype(np.float32) * mask + crop.astype(np.float32) * (1.0 - mask)
    frame[y1:y2, x1:x2] = np.clip(blended, 0, 255).astype(np.uint8)
    return frame


@app.post("/avatar/prepare")
def avatar_prepare(req: AvatarPrepareRequest):
    if not os.path.exists(req.photo_path):
        raise HTTPException(status_code=404, detail="Portrait image not found")
    try:
        with _avatar_lock:
            info = _prepare_portrait_and_face(req.photo_path)
        return {
            "ok": True,
            "face_detected": info["face_detected"],
            "bbox": info["bbox"],
            "face_box": info["face_box"],
            "width": info["w"],
            "height": info["h"],
            "right_eye": info["right_eye"],
            "left_eye": info["left_eye"],
            "nose": info["nose"],
            "mouth_right": info["mouth_right"],
            "mouth_left": info["mouth_left"],
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


def _build_perspective_matrix(
    w: int,
    h: int,
    cx: float,
    cy: float,
    yaw_deg: float,
    pitch_deg: float,
    roll_deg: float,
    zoom: float = 1.03,
) -> np.ndarray:
    """Compute a 3x3 homography for natural 3D EchoMimic-like head pose around face center."""
    focal = float(max(w, h)) * 1.45
    yr = np.deg2rad(yaw_deg)
    pr = np.deg2rad(pitch_deg)
    rr = np.deg2rad(roll_deg)

    ry_m = np.array(
        [[np.cos(yr), 0.0, np.sin(yr)], [0.0, 1.0, 0.0], [-np.sin(yr), 0.0, np.cos(yr)]],
        dtype=np.float64,
    )
    rx_m = np.array(
        [[1.0, 0.0, 0.0], [0.0, np.cos(pr), -np.sin(pr)], [0.0, np.sin(pr), np.cos(pr)]],
        dtype=np.float64,
    )
    rz_m = np.array(
        [[np.cos(rr), -np.sin(rr), 0.0], [np.sin(rr), np.cos(rr), 0.0], [0.0, 0.0, 1.0]],
        dtype=np.float64,
    )
    rot = rz_m @ rx_m @ ry_m
    r0 = rot[:, 0]
    r1 = rot[:, 1]
    t_vec = np.array([0.0, 0.0, focal], dtype=np.float64)
    k = np.array([[focal * zoom, 0.0, cx], [0.0, focal * zoom, cy], [0.0, 0.0, 1.0]], dtype=np.float64)
    h_cam = k @ np.column_stack([r0, r1, t_vec])
    t_shift = np.array([[1.0, 0.0, -cx], [0.0, 1.0, -cy], [0.0, 0.0, 1.0]], dtype=np.float64)
    h_mat = h_cam @ t_shift
    h_mat /= max(1e-8, h_mat[2, 2])
    return h_mat.astype(np.float32)


def _precompute_expr_warp_maps(
    fw: int,
    fh: int,
    right_eye_rel: tuple[float, float],
    left_eye_rel: tuple[float, float],
    mouth_r_rel: tuple[float, float],
    mouth_l_rel: tuple[float, float],
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Precompute static meshgrid and brow/smile weight maps once per render call."""
    yy, xx = np.mgrid[0:fh, 0:fw].astype(np.float32)
    brow_map = np.zeros((fh, fw), dtype=np.float32)
    smile_map = np.zeros((fh, fw), dtype=np.float32)

    eye_span = max(
        24.0,
        float(np.hypot(left_eye_rel[0] - right_eye_rel[0], left_eye_rel[1] - right_eye_rel[1])),
    )
    br_rx = eye_span * 0.34
    br_ry = eye_span * 0.16
    for ex, ey in (right_eye_rel, left_eye_rel):
        by = ey - eye_span * 0.24
        dist = ((xx - ex) / br_rx) ** 2 + ((yy - by) / br_ry) ** 2
        brow_map += np.clip(1.0 - dist, 0.0, 1.0) ** 1.5

    mc_rx = eye_span * 0.28
    mc_ry = eye_span * 0.24
    for cx, cy in (mouth_r_rel, mouth_l_rel):
        dist = ((xx - cx) / mc_rx) ** 2 + ((yy - cy) / mc_ry) ** 2
        smile_map += np.clip(1.0 - dist, 0.0, 1.0) ** 1.5

    return xx, yy, brow_map, smile_map


def _apply_brow_smile_micro_warp_fast(
    face_roi: np.ndarray,
    xx: np.ndarray,
    yy: np.ndarray,
    brow_map: np.ndarray,
    smile_map: np.ndarray,
    brow_lift: float,
    smile_lift: float,
) -> np.ndarray:
    """Fast per-frame cv2.remap using precomputed brow & smile displacement maps."""
    import cv2

    if abs(brow_lift) < 0.15 and abs(smile_lift) < 0.15:
        return face_roi
    map_y = (yy + brow_map * np.float32(brow_lift) + smile_map * np.float32(smile_lift)).astype(np.float32)
    return cv2.remap(
        face_roi,
        xx,
        map_y,
        interpolation=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_REFLECT_101,
    )


class MouthRequest(BaseModel):
    companion: str
    audio: str
    format: Literal["sheet", "video", "av"] = "sheet"


@app.post("/avatar/mouth")
def avatar_mouth(req: MouthRequest):
    """Generate a portrait video or a sheet of mouth animation frames."""
    import re
    from pathlib import Path
    from fastapi.responses import Response, StreamingResponse
    if __package__:
        from .live_mouth import MAX_SPEECH_SECONDS, PORTRAITS, render_sheet, render_speech_video
    else:
        from live_mouth import MAX_SPEECH_SECONDS, PORTRAITS, render_sheet, render_speech_video

    if req.companion not in PORTRAITS or not re.fullmatch(r"av_audio_[0-9]+_[0-9a-f]{6}\.(wav|mp3)", req.audio):
        raise HTTPException(status_code=400, detail="Invalid speech clip")
    uploads = Path(__file__).resolve().parents[1] / "data" / "uploads"
    audio = uploads / req.audio
    if not audio.is_file() or audio.resolve().parent != uploads.resolve():
        raise HTTPException(status_code=404, detail="Speech clip missing")
    if req.format in ("video", "av"):
        if _avatar_lock.locked():
            raise HTTPException(status_code=503, detail="Renderer busy")
        with_audio = req.format == "av"
        if with_audio:
            try:
                duration = sf.info(str(audio)).duration
            except (ValueError, OSError, RuntimeError) as exc:
                raise HTTPException(status_code=422, detail="Unable to read speech clip") from exc
            if not 0 < duration <= MAX_SPEECH_SECONDS:
                raise HTTPException(status_code=422, detail="Speech clip exceeds video limit")

        def stream():
            if not _avatar_lock.acquire(blocking=False):
                return
            try:
                yield from render_speech_video(get_wav2lip(), req.companion, audio, with_audio=with_audio)
            finally:
                _avatar_lock.release()

        headers = {"X-Avatar-Audio": "1"} if with_audio else None
        return StreamingResponse(stream(), media_type="video/mp4", headers=headers)
    if not _avatar_lock.acquire(blocking=False):
        raise HTTPException(status_code=503, detail="Renderer busy")
    try:
        try:
            sheet, count = render_sheet(get_wav2lip(), req.companion, audio)
        except RuntimeError:
            sheet, count = render_sheet(get_wav2lip(force_cpu=True), req.companion, audio)
        return Response(content=sheet, media_type="image/jpeg", headers={"X-Frames": str(count)})
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        raise HTTPException(status_code=422, detail="Unable to animate this clip") from exc
    finally:
        _avatar_lock.release()


@app.post("/avatar/render")
def avatar_render(req: AvatarRenderRequest):
    if not os.path.exists(req.photo_path):
        raise HTTPException(status_code=404, detail="Portrait image not found")
    if not os.path.exists(req.audio_path):
        raise HTTPException(status_code=404, detail="Audio file not found")

    import cv2

    started = time.time()
    tmp_wav = None
    is_tmp_wav = False
    proc = None
    try:
        fps = 25
        mel_chunks, tmp_wav, is_tmp_wav, duration_secs, speech_weights = _wav2lip_mel_chunks(
            req.audio_path, speed=req.speed, fps=fps
        )

        # Compute smoothed phrase energy curve for EchoMimic-like natural head nods & brow emphasis
        if len(speech_weights) > 4:
            k_phrase = np.ones(11, dtype=np.float32) / 11.0
            phrase_curve = np.convolve(np.pad(speech_weights, (5, 5), mode="edge"), k_phrase, mode="valid")
        else:
            phrase_curve = speech_weights.copy()

        with _avatar_lock:
            info = _prepare_portrait_and_face(req.photo_path)
            sess = get_wav2lip()

            base_img = info["img"]
            w, h = info["w"], info["h"]
            x1, y1, x2, y2 = info["bbox"]
            fw, fh = x2 - x1, y2 - y1
            eyes = info["eyes"]
            face_cx = float((info["face_box"][0] + info["face_box"][2] * 0.5))
            face_cy = float((info["face_box"][1] + info["face_box"][3] * 0.72))
            fg_alpha = info.get("fg_alpha")
            bg_clean = info.get("bg_clean")
            alpha_u8 = (
                np.clip(fg_alpha[:, :, 0] * 255.0, 0, 255).astype(np.uint8)
                if fg_alpha is not None
                else None
            )

            re_rel = (float(eyes[0][0] - x1), float(eyes[0][1] - y1))
            le_rel = (float(eyes[1][0] - x1), float(eyes[1][1] - y1))
            mr_rel = (float(info["mouth_right"][0] - x1), float(info["mouth_right"][1] - y1))
            ml_rel = (float(info["mouth_left"][0] - x1), float(info["mouth_left"][1] - y1))
            xx_expr, yy_expr, brow_w_map, smile_w_map = _precompute_expr_warp_maps(
                fw, fh, re_rel, le_rel, mr_rel, ml_rel
            )

            face_crop = base_img[y1:y2, x1:x2]
            face_crop_f = face_crop.astype(np.float32)
            skin_detail = face_crop_f - cv2.GaussianBlur(face_crop_f, (0, 0), 2.1)
            face_96 = cv2.resize(face_crop, (96, 96), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
            masked_96 = face_96.copy()
            masked_96[48:, :, :] = 0.0
            single_vid = np.concatenate(
                [masked_96.transpose(2, 0, 1), face_96.transpose(2, 0, 1)], axis=0
            ).astype(np.float32)

            # Landmark-aligned mouth/jaw blend mask (keeps mustache top, nose, eyes, hair, and background crisp)
            mx = (info["mouth_right"][0] + info["mouth_left"][0]) * 0.5 - x1
            my = (info["mouth_right"][1] + info["mouth_left"][1]) * 0.5 - y1
            mw = float(
                np.hypot(
                    info["mouth_left"][0] - info["mouth_right"][0],
                    info["mouth_left"][1] - info["mouth_right"][1],
                )
            )
            mcx = int(np.clip(round(mx), 8, max(8, fw - 8)))
            mcy = int(np.clip(round(my + mw * 0.20), 8, max(8, fh - 8)))
            rx = max(12, int(round(mw * 0.94)))
            ry = max(10, int(round(mw * 0.78)))

            raw_mask = np.zeros((fh, fw), dtype=np.float32)
            cv2.ellipse(raw_mask, (mcx, mcy), (rx, ry), 0, 0, 360, 1.0, -1)
            # Clip cleanly below nose tip BEFORE Gaussian blur so upper lip/nostrils never have a hard seam
            nose_cut = max(0, int(round(info["nose"][1] - y1 + (my - (info["nose"][1] - y1)) * 0.22)))
            if 0 < nose_cut < mcy:
                raw_mask[:nose_cut, :] = 0.0
            blur_k = max(15, (int(mw * 0.45) | 1))
            mouth_mask_2d = cv2.GaussianBlur(raw_mask, (blur_k, blur_k), 0)
            mouth_mask = mouth_mask_2d[..., np.newaxis]
            outer_pore_mask = np.clip((1.0 - mouth_mask) * (mouth_mask > 0.06), 0.0, 1.0)

            # Boundary skin-tone ring to calibrate luminance/tint between original photo and Wav2Lip output
            ring_mask = (mouth_mask_2d > 0.08) & (mouth_mask_2d < 0.45)

            out_dir = os.path.dirname(os.path.abspath(req.output_path))
            if out_dir:
                os.makedirs(out_dir, exist_ok=True)
            ffmpeg = shutil.which("ffmpeg") or "ffmpeg"
            ff_cmd = [
                ffmpeg,
                "-y",
                "-f",
                "rawvideo",
                "-vcodec",
                "rawvideo",
                "-pix_fmt",
                "bgr24",
                "-s",
                f"{w}x{h}",
                "-r",
                str(fps),
                "-i",
                "-",
                "-i",
                tmp_wav,
                "-c:v",
                "libx264",
                "-preset",
                "superfast",
                "-crf",
                "19",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-movflags",
                "+faststart",
                "-shortest",
                req.output_path,
            ]
            proc = subprocess.Popen(
                ff_cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE
            )

            # Run Wav2Lip in fixed batch_size=32 GPU chunks (prevents DirectML shader recompiles!)
            total_frames = len(mel_chunks)
            batch_size = 32
            vid_batch_fixed = np.repeat(single_vid[np.newaxis, :, :, :], batch_size, axis=0)
            pred_chunks = []
            for start in range(0, total_frames, batch_size):
                end = min(total_frames, start + batch_size)
                bsz = end - start
                mel_batch = np.zeros((batch_size, 1, 80, 16), dtype=np.float32)
                for k in range(bsz):
                    mel_batch[k, 0] = mel_chunks[start + k]
                pred_chunks.append(sess.run(None, {"mel": mel_batch, "vid": vid_batch_fixed})[0][:bsz])

            pred_all = np.concatenate(pred_chunks, axis=0)
            if total_frames >= 3:
                p_pad = np.pad(pred_all, ((1, 1), (0, 0), (0, 0), (0, 0)), mode="edge")
                pred_all = (0.18 * p_pad[:-2] + 0.64 * p_pad[1:-1] + 0.18 * p_pad[2:]).astype(np.float32)

            # Precompute organic irregular single + double blink curve across video duration
            blink_curve = np.zeros(total_frames, dtype=np.float32)
            idx_b = int(round(1.9 * fps))
            rng = np.random.default_rng(42)
            while idx_b < total_frames - 4:
                for offset, val in enumerate((0.45, 0.95, 0.72, 0.25)):
                    if idx_b + offset < total_frames:
                        blink_curve[idx_b + offset] = val
                if rng.random() < 0.24 and idx_b + 8 < total_frames:
                    for offset, val in enumerate((0.40, 0.90, 0.62)):
                        if idx_b + 6 + offset < total_frames:
                            blink_curve[idx_b + 6 + offset] = val
                    idx_b += int(round((2.6 + rng.random() * 1.4) * fps))
                else:
                    idx_b += int(round((2.3 + rng.random() * 1.5) * fps))

            for frame_idx in range(total_frames):
                t_sec = float(frame_idx) / float(fps)
                gen_96_f = np.clip(pred_all[frame_idx].transpose(1, 2, 0) * 255.0, 0, 255).astype(np.float32)
                # Fast 96x96 unsharp crisping before upscale (~16x faster than blurring full crop)
                blur_96 = cv2.GaussianBlur(gen_96_f, (0, 0), 0.75)
                sharp_96 = np.clip(gen_96_f * 1.28 - blur_96 * 0.28, 0, 255).astype(np.uint8)
                gen_sharp = cv2.resize(sharp_96, (fw, fh), interpolation=cv2.INTER_CUBIC).astype(np.float32)

                # Match skin brightness/hue smoothly to the user's actual skin tone
                if np.any(ring_mask):
                    color_delta = np.mean(face_crop_f[ring_mask] - gen_sharp[ring_mask], axis=0)
                    gen_sharp = np.clip(gen_sharp + np.clip(color_delta, -18.0, 18.0), 0, 255)

                weight = float(speech_weights[frame_idx])
                p_energy = float(phrase_curve[frame_idx])
                eff_mask = mouth_mask * weight

                face_blended = np.clip(
                    gen_sharp * eff_mask + face_crop_f * (1.0 - eff_mask) + outer_pore_mask * skin_detail * 0.24,
                    0,
                    255,
                ).astype(np.uint8)

                # Subtle brow & smile emphasis synced to vocal phrasing
                brow_lift = max(0.0, (p_energy - 0.35) * 4.2) + max(0.0, np.sin(t_sec * 1.15)) * 0.95
                smile_lift = 1.15 + max(0.0, (0.75 - weight) * 1.35)
                face_expr = _apply_brow_smile_micro_warp_fast(
                    face_blended, xx_expr, yy_expr, brow_w_map, smile_w_map, brow_lift, smile_lift
                )

                frame = base_img.copy()
                frame[y1:y2, x1:x2] = face_expr

                if req.hq_enhance:
                    frame = _enhance_face_gfpgan(frame, info["face_box"])

                b_strength = float(blink_curve[frame_idx])
                if b_strength > 0.05:
                    _apply_natural_blink(frame, eyes, b_strength)

                # EchoMimic-style in-place 3D perspective head pose + locked static background via MODNet matte
                boost = 0.80 + p_energy * 0.70
                yaw_deg = (np.sin(t_sec * 0.90) * 2.2 + np.sin(t_sec * 1.75) * 0.8) * boost
                pitch_deg = (np.cos(t_sec * 0.70) * 1.3 + (weight - p_energy) * 1.6) * boost
                roll_deg = (np.sin(t_sec * 0.62) * 1.3 + np.cos(t_sec * 1.20) * 0.55) * boost
                h_mat = _build_perspective_matrix(
                    w, h, face_cx, face_cy, yaw_deg, pitch_deg, roll_deg, zoom=1.022
                )

                if alpha_u8 is not None and bg_clean is not None:
                    fg_rgba = np.dstack([frame, alpha_u8])
                    warped_rgba = cv2.warpPerspective(
                        fg_rgba,
                        h_mat,
                        (w, h),
                        flags=cv2.INTER_LINEAR,
                        borderMode=cv2.BORDER_REPLICATE,
                    )
                    w_alpha = warped_rgba[:, :, 3:4].astype(np.float32) * (1.0 / 255.0)
                    frame = np.clip(
                        warped_rgba[:, :, :3].astype(np.float32) * w_alpha + bg_clean * (1.0 - w_alpha),
                        0,
                        255,
                    ).astype(np.uint8)
                else:
                    frame = cv2.warpPerspective(
                        frame,
                        h_mat,
                        (w, h),
                        flags=cv2.INTER_LINEAR,
                        borderMode=cv2.BORDER_REFLECT_101,
                    )

                if proc.stdin:
                    proc.stdin.write(frame.tobytes())

            if proc.stdin:
                proc.stdin.close()
            stderr_out = proc.stderr.read().decode(errors="ignore") if proc.stderr else ""
            rc = proc.wait(timeout=60)
            if rc != 0:
                raise RuntimeError(f"FFmpeg encode failed ({rc}): {stderr_out[:240]}")

        return {
            "ok": True,
            "output_path": req.output_path,
            "frames": total_frames,
            "duration_secs": round(duration_secs, 2),
            "bytes": os.path.getsize(req.output_path),
            "latency_ms": int((time.time() - started) * 1000),
            "hq_enhance": req.hq_enhance,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if proc is not None and proc.poll() is None:
            try:
                if proc.stdin:
                    proc.stdin.close()
            except Exception:
                pass
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except Exception:
                proc.kill()
        if is_tmp_wav and tmp_wav and os.path.exists(tmp_wav):
            try:
                os.remove(tmp_wav)
            except OSError:
                pass


def get_yolov8():
    global _yolo_sess
    if _yolo_sess is None:
        import urllib.request
        import onnxruntime as ort

        os.makedirs(AVATAR_CACHE_DIR, exist_ok=True)
        yolo_path = os.path.join(AVATAR_CACHE_DIR, "yolov8s.onnx")
        if not os.path.exists(yolo_path) or os.path.getsize(yolo_path) < 1_000_000:
            urllib.request.urlretrieve(YOLOV8_URL, yolo_path)
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 4
        _yolo_sess = ort.InferenceSession(
            yolo_path, sess_options=opts, providers=["CPUExecutionProvider"]
        )
    return _yolo_sess


class VisionDetectRequest(BaseModel):
    image_base64: str
    conf_threshold: float = 0.28
    iou_threshold: float = 0.45


@app.post("/vision/detect")
def vision_detect(req: VisionDetectRequest):
    import base64
    import cv2

    started = time.time()
    raw_b64 = (req.image_base64 or "").strip()
    if "," in raw_b64 and raw_b64.startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    if not raw_b64:
        raise HTTPException(status_code=400, detail="image_base64 is required")

    try:
        img_bytes = base64.b64decode(raw_b64)
        arr = np.frombuffer(img_bytes, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            raise HTTPException(status_code=400, detail="Invalid image payload")

        h, w = img.shape[:2]
        scale = min(640.0 / float(w), 640.0 / float(h))
        nw, nh = int(round(w * scale)), int(round(h * scale))
        interpolation = cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR
        resized = cv2.resize(img, (nw, nh), interpolation=interpolation)
        canvas = np.full((640, 640, 3), 114, dtype=np.uint8)
        dw, dh = (640 - nw) // 2, (640 - nh) // 2
        canvas[dh : dh + nh, dw : dw + nw] = resized

        inp = cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        inp = np.transpose(inp, (2, 0, 1))[np.newaxis, ...]

        with _yolo_lock:
            sess = get_yolov8()
            pred = sess.run(None, {sess.get_inputs()[0].name: inp})[0][0].T

        scores = np.max(pred[:, 4:], axis=1)
        conf_th = max(0.15, min(0.95, float(req.conf_threshold)))
        keep = scores >= conf_th
        pred = pred[keep]
        scores = scores[keep]
        cls_ids = np.argmax(pred[:, 4:], axis=1)

        boxes = []
        objects = []
        if len(pred) > 0:
            for i in range(len(pred)):
                cx, cy, bw, bh = pred[i, :4]
                x1 = (cx - bw * 0.5 - dw) / scale
                y1 = (cy - bh * 0.5 - dh) / scale
                boxes.append([float(x1), float(y1), float(bw / scale), float(bh / scale)])

            # A person box can overlap an item. Suppress duplicates within each class.
            idxs = cv2.dnn.NMSBoxesBatched(
                boxes, scores.tolist(), cls_ids.tolist(), conf_th, float(req.iou_threshold)
            )
            if len(idxs) > 0:
                for i in idxs.flatten():
                    cid = int(cls_ids[i])
                    label = COCO_CLASSES[cid] if cid < len(COCO_CLASSES) else f"class_{cid}"
                    bx, by, bw_orig, bh_orig = boxes[i]
                    nx1 = max(0.0, min(1.0, bx / float(w)))
                    ny1 = max(0.0, min(1.0, by / float(h)))
                    nx2 = max(0.0, min(1.0, (bx + bw_orig) / float(w)))
                    ny2 = max(0.0, min(1.0, (by + bh_orig) / float(h)))
                    ocx = (nx1 + nx2) * 0.5
                    ocy = (ny1 + ny2) * 0.5
                    center_dist = float(np.hypot(ocx - 0.5, ocy - 0.52))
                    conf = round(float(scores[i]), 3)
                    is_person = label == "person"
                    is_bg = label in _BG_FURNITURE_CLASSES
                    # Score higher when foreground held item near camera center & not furniture/person
                    held_score = (
                        0.0
                        if is_person
                        else conf * (0.45 if is_bg else 1.35) * max(0.25, 1.1 - center_dist)
                    )
                    objects.append(
                        {
                            "label": label,
                            "confidence": conf,
                            "boxNorm": [round(nx1, 3), round(ny1, 3), round(nx2, 3), round(ny2, 3)],
                            "isPerson": is_person,
                            "isBackgroundFurniture": is_bg,
                            "heldScore": round(held_score, 3),
                        }
                    )

        objects.sort(key=lambda o: (o["isPerson"], -o["heldScore"], -o["confidence"]))
        held_objects = [o for o in objects if not o["isPerson"] and not o["isBackgroundFurniture"]]

        return {
            "ok": True,
            "model": "yolov8s.onnx",
            "objects": objects,
            "heldObjects": held_objects,
            "latency_ms": int((time.time() - started) * 1000),
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


def _warmup_sequential() -> None:
    """Warm models one at a time so DirectML sessions never contend on 4GB VRAM."""
    for fn in (get_wav2lip, get_yolov8, get_whisper, warmup_chatterbox):
        try:
            fn()
        except Exception:
            pass


if __name__ == "__main__":
    import uvicorn

    threading.Thread(target=_warmup_sequential, daemon=True).start()
    port = int(os.environ.get("LOCAL_VOICE_PORT", "8787"))
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")
