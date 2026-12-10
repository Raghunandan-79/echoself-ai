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
_avatar_lock = threading.Lock()
_yolo_lock = threading.Lock()
_chatterbox = None
_whisper = None
_wav2lip_sess = None
_gfpgan_sess = None
_yolo_sess = None
_mel_basis = None
_face_cache: dict = {}

AVATAR_CACHE_DIR = os.path.join(os.path.expanduser("~"), ".cache", "echoself_avatar")
WAV2LIP_URL = "https://huggingface.co/bluefoxcreation/Wav2lip-Onnx/resolve/main/wav2lip_gan.onnx"
YUNET_URL = "https://huggingface.co/opencv/face_detection_yunet/resolve/main/face_detection_yunet_2023mar.onnx"
GFPGAN_URL = "https://huggingface.co/Neus/GFPGANv1.4/resolve/main/GFPGANv1.4.onnx"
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

        _chatterbox = ChatterboxOnnx(quantized=True)
    return _chatterbox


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

            # Tight token budget (~25 speech tokens/s) so short conversational turns stay snappy on CPU
            est_tokens = max(52, min(int(req.max_new_tokens), max(60, int(len(clean_text) * 3.2))))
            wav = cb._generate_waveform(
                clean_text,
                cond_emb,
                prompt_token,
                ref_x_vector,
                prompt_feat,
                est_tokens,
                float(req.exaggeration),
            )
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


def get_wav2lip():
    global _wav2lip_sess
    if _wav2lip_sess is None:
        import onnxruntime as ort

        w2l_path, _ = _ensure_avatar_models()
        _wav2lip_sess = ort.InferenceSession(w2l_path, providers=["CPUExecutionProvider"])
    return _wav2lip_sess


def get_gfpgan():
    global _gfpgan_sess
    if _gfpgan_sess is None:
        import urllib.request
        import onnxruntime as ort

        os.makedirs(AVATAR_CACHE_DIR, exist_ok=True)
        gfp_path = os.path.join(AVATAR_CACHE_DIR, "GFPGANv1.4.onnx")
        if not os.path.exists(gfp_path) or os.path.getsize(gfp_path) < 10_000_000:
            urllib.request.urlretrieve(GFPGAN_URL, gfp_path)
        _gfpgan_sess = ort.InferenceSession(gfp_path, providers=["CPUExecutionProvider"])
    return _gfpgan_sess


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
    try:
        fps = 25
        mel_chunks, tmp_wav, is_tmp_wav, duration_secs, speech_weights = _wav2lip_mel_chunks(
            req.audio_path, speed=req.speed, fps=fps
        )

        with _avatar_lock:
            info = _prepare_portrait_and_face(req.photo_path)
            sess = get_wav2lip()

            base_img = info["img"]
            w, h = info["w"], info["h"]
            x1, y1, x2, y2 = info["bbox"]
            fw, fh = x2 - x1, y2 - y1
            eyes = info["eyes"]

            face_crop = base_img[y1:y2, x1:x2]
            face_crop_f = face_crop.astype(np.float32)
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
            mcy = int(np.clip(round(my + mw * 0.16), 8, max(8, fh - 8)))
            rx = max(12, int(round(mw * 0.90)))
            ry = max(10, int(round(mw * 0.72)))

            raw_mask = np.zeros((fh, fw), dtype=np.float32)
            cv2.ellipse(raw_mask, (mcx, mcy), (rx, ry), 0, 0, 360, 1.0, -1)
            # Clip cleanly below nose tip BEFORE Gaussian blur so upper lip/nostrils never have a hard seam
            nose_cut = max(0, int(round(info["nose"][1] - y1 + (my - (info["nose"][1] - y1)) * 0.22)))
            if 0 < nose_cut < mcy:
                raw_mask[:nose_cut, :] = 0.0
            blur_k = max(13, (int(mw * 0.42) | 1))
            mouth_mask_2d = cv2.GaussianBlur(raw_mask, (blur_k, blur_k), 0)
            mouth_mask = mouth_mask_2d[..., np.newaxis]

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
                "fast",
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

            batch_size = 25
            total_frames = len(mel_chunks)
            for start in range(0, total_frames, batch_size):
                end = min(total_frames, start + batch_size)
                bsz = end - start
                mel_batch = np.stack([mel_chunks[k][np.newaxis, :, :] for k in range(start, end)], axis=0).astype(
                    np.float32
                )
                vid_batch = np.repeat(single_vid[np.newaxis, :, :, :], bsz, axis=0)
                pred = sess.run(None, {"mel": mel_batch, "vid": vid_batch})[0]

                for b in range(bsz):
                    frame_idx = start + b
                    gen_96 = np.clip(pred[b].transpose(1, 2, 0) * 255.0, 0, 255).astype(np.uint8)
                    gen_patch = cv2.resize(gen_96, (fw, fh), interpolation=cv2.INTER_CUBIC).astype(np.float32)

                    # Match skin brightness/hue smoothly to the user's actual skin tone
                    if np.any(ring_mask):
                        color_delta = np.mean(face_crop_f[ring_mask] - gen_patch[ring_mask], axis=0)
                        gen_patch = np.clip(gen_patch + np.clip(color_delta, -18.0, 18.0), 0, 255)

                    # Mild unsharp crisping so lip/teeth edges hold detail
                    blur = cv2.GaussianBlur(gen_patch, (0, 0), 1.3)
                    gen_sharp = np.clip(gen_patch * 1.35 - blur * 0.35, 0, 255)

                    weight = float(speech_weights[frame_idx])
                    eff_mask = mouth_mask * weight

                    frame = base_img.copy()
                    blended_face = gen_sharp * eff_mask + face_crop_f * (1.0 - eff_mask)
                    frame[y1:y2, x1:x2] = np.clip(blended_face, 0, 255).astype(np.uint8)

                    if req.hq_enhance:
                        frame = _enhance_face_gfpgan(frame, info["face_box"])

                    # Natural blink every ~3.2s (frames 76..80 of 80-frame cycle)
                    cycle = frame_idx % 80
                    if 76 <= cycle <= 79:
                        blink_strength = [0.45, 0.95, 0.75, 0.3][cycle - 76]
                        _apply_natural_blink(frame, eyes, blink_strength)

                    # Gentle micro-breathing sway (+/- 1.2px smooth sine)
                    dx = 1.1 * np.sin(2.0 * np.pi * frame_idx / 110.0)
                    dy = 0.8 * np.cos(2.0 * np.pi * frame_idx / 75.0)
                    M = np.float32([[1, 0, dx], [0, 1, dy]])
                    frame = cv2.warpAffine(frame, M, (w, h), borderMode=cv2.BORDER_REFLECT_101)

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
        if is_tmp_wav and tmp_wav and os.path.exists(tmp_wav):
            os.remove(tmp_wav)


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
        resized = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_LINEAR)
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

            idxs = cv2.dnn.NMSBoxes(boxes, scores.tolist(), conf_th, float(req.iou_threshold))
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
        if not held_objects:
            held_objects = [o for o in objects if not o["isPerson"]]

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


if __name__ == "__main__":
    import uvicorn

    # Pre-warm faster-whisper and YOLOv8s ONNX in background for zero cold-start latency
    threading.Thread(target=lambda: get_whisper(), daemon=True).start()
    threading.Thread(target=lambda: get_yolov8(), daemon=True).start()
    port = int(os.environ.get("LOCAL_VOICE_PORT", "8787"))
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")
