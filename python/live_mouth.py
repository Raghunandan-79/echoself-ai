"""Compact Wav2Lip frames used by the live Three.js face material."""
from functools import lru_cache
from pathlib import Path
import subprocess

import cv2
import numpy as np

FPS = 25
PORTRAITS = {
    # center of mouth, top left corner and side of aligned face crop
    "kabir": (646, 759, 332, 339, 624),
    "meera": (644, 754, 340, 355, 608),
}

@lru_cache(maxsize=1)
def mel_bank():
    # Area-normalized Slaney bands, 16 kHz input, 800-point Fourier transform.
    step = np.log(6.4) / 27
    points = np.linspace(55 * .015, 15 + np.log(7.6) / step, 82)
    hz = np.where(points < 15, points / .015, 1000 * np.exp((points - 15) * step))
    freqs = np.arange(401) * 20
    ramp = (freqs[None, :] - hz[:-1, None]) / np.diff(hz)[:, None]
    return (np.maximum(0, np.minimum(ramp[:-1], 1 - ramp[1:])) *
            (2 / (hz[2:] - hz[:-2]))[:, None]).astype(np.float32)


def audio_windows(path):
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", str(path),
                          "-ac", "1", "-ar", "16000", "-t", "20.1", "-f", "f32le", "pipe:1"],
                         capture_output=True, timeout=6, check=True).stdout
    wav = np.frombuffer(pcm, dtype="<f4")
    if not 0 < len(wav) <= 320000:
        raise ValueError("Expected a short speech clip")
    count = (len(wav) + 639) // 640
    padded = np.pad(wav, (0, count * 640 - len(wav)))
    rms = np.sqrt(np.mean(padded.reshape(count, 640) ** 2, axis=1))
    emphasized = np.diff(wav, prepend=0) + .03 * np.pad(wav[:-1], (1, 0))
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(emphasized, (400, 3800)), 800)[::200]
    magnitude = np.abs(np.fft.rfft(frames * np.hanning(801)[:-1], axis=1)).astype(np.float32)
    mel = magnitude @ mel_bank().T
    features = np.clip(1.6 * np.log10(np.maximum(mel, 1e-5)) + 2.4, -4, 4)
    starts = np.arange(count) * 80 // FPS
    windows = np.lib.stride_tricks.sliding_window_view(features, 16, axis=0)[starts]
    return windows[:, None].astype(np.float32), rms


@lru_cache(maxsize=2)
def portrait(name):
    return cv2.imread(str(Path(__file__).resolve().parents[1] / "public" / "avatars" / (name + ".png")))


@lru_cache(maxsize=4)
def resting_mouth(name, scale):
    mx, my, *_ = PORTRAITS[name]
    crop = portrait(name)[my-120:my+120, mx-180:mx+180]
    return cv2.resize(crop, (96 * scale, 64 * scale), interpolation=cv2.INTER_AREA)


def infer(session, name, windows):
    _, _, x, y, side = PORTRAITS[name]
    face = portrait(name)[y:y+side, x:x+side]
    small = cv2.resize(face, (96, 96), interpolation=cv2.INTER_AREA)
    inputs = np.concatenate((small, small), axis=2)
    inputs[48:, :, :3] = 0
    batch = np.repeat(inputs.transpose(2, 0, 1)[None], 32, axis=0).astype(np.float32) / 255
    mel = np.zeros((32, 1, 80, 16), dtype=np.float32)
    for offset in range(0, len(windows), 32):
        chunk = windows[offset:offset+32]
        mel[:len(chunk)] = chunk
        result = session.run(None, {"mel": mel, "vid": batch})[0][:len(chunk)]
        yield from np.clip(result.transpose(0, 2, 3, 1) * 255, 0, 255).astype(np.uint8)

# Each 96x64 tile covers a 360x240 area of the source portrait. Matching the
# surrounding skin before compositing keeps the edges still between syllables.
def tiles(session, name, windows, rms):
    mx, my, x, y, side = PORTRAITS[name]
    original = resting_mouth(name, 1)
    yy, xx = np.mgrid[:64, :96].astype(np.float32)
    map_x = (mx - 180 - x + (xx + .5) * 3.75) * 96 / side - .5
    map_y = (my - 120 - y + (yy + .5) * 3.75) * 96 / side - .5
    radius = np.hypot((xx - 47.5) / 46, (yy - 34) / 28)
    ring = (radius > .84) & (radius < 1.0)
    base = original[ring].mean(axis=0)
    energy = np.convolve(np.pad(rms, 1), [.16, .68, .16], mode="valid")
    threshold = max(.003, np.percentile(rms, 90) * .065)
    for i, frame in enumerate(infer(session, name, windows)):
        weight = np.clip((energy[i] - .0008) / threshold, 0, 1)
        # Neighboring speech may smooth an active frame, but must not start
        # moving the lips before this frame contains sound.
        if rms[i] <= .0008 or weight == 0:
            yield original
            continue
        patch = cv2.remap(frame, map_x, map_y, cv2.INTER_CUBIC)
        patch = cv2.addWeighted(patch, 1.43, cv2.GaussianBlur(patch, (0, 0), 1.35), -.43, 0)
        delta = np.clip(base - patch[ring].mean(axis=0), -18, 18)
        yield np.clip((patch + delta) * weight + original * (1 - weight), 0, 255).astype(np.uint8)


@lru_cache(maxsize=2)
def detail_bank(name):
    root = Path(__file__).resolve().parents[1]
    def unpack(path):
        image = cv2.imread(str(path))
        return [p for row in np.split(image, 4) for p in np.split(row, 8, axis=1)]
    low = unpack(root / "python" / (name + "-poses.png"))
    high = unpack(root / "public" / "avatars" / (name + "-native.png"))
    grey = np.stack([cv2.cvtColor(p, cv2.COLOR_BGR2GRAY) for p in low])
    features = grey[:, 21:48:2, 17:79:2].astype(np.float32)
    yy, xx = np.mgrid[:128, :256].astype(np.float32)
    coords = np.dstack((xx, yy))
    # Map the smaller native crop back to the 360 x 240 inference region.
    sample = (coords + np.float32([52.5, 68.5])) / 3.75 - .5
    return grey, features, high, coords, sample


def restore_tiles(name, patches):
    """Align a restored key pose to each predicted mouth before transferring detail."""
    grey, features, high, coords, sample = detail_bank(name)
    mx, my, *_ = PORTRAITS[name]
    last = None
    for patch in patches:
        # tiles returns the cached portrait itself during silence.
        if patch is resting_mouth(name, 1):
            last = None
            yield portrait(name)[my-52:my+76, mx-128:mx+128]
            continue
        target = cv2.cvtColor(patch, cv2.COLOR_BGR2GRAY)
        scores = np.mean((features - target[21:48:2, 17:79:2]) ** 2, axis=(1, 2))
        best = int(scores.argmin())
        if last is not None and scores[last] <= scores[best] * 1.12 + 6:
            best = last
        last = best
        # Backward flow maps each current pixel to the same feature on the sharp pose.
        flow = cv2.calcOpticalFlowFarneback(target, grey[best], None, .5, 2, 11, 3, 5, 1.1, 0)
        field = coords + cv2.remap(np.clip(flow, -6, 6), sample, None, cv2.INTER_LINEAR) * 3.75
        sharp = cv2.remap(high[best], field, None, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        predicted = cv2.remap(patch, sample, None, cv2.INTER_CUBIC)
        # Match broad color and shading without superimposing the predicted lip
        # edges over the aligned sharp pose.
        confidence = float(np.clip(1 - scores[best] / 2400, .5, 1))
        sharp_base = cv2.GaussianBlur(sharp, (0, 0), 4)
        predicted_base = cv2.GaussianBlur(predicted, (0, 0), 4)
        shading = predicted_base.astype(np.float32) - sharp_base
        shading = np.clip(shading, -32, 32) * (1 - confidence)
        yield np.clip(sharp + shading, 0, 255).astype(np.uint8)


def render_sheet(session, name, path):
    windows, rms = audio_windows(path)
    count = len(windows)
    sheet = np.zeros((((count + 15) // 16) * 128, 16 * 256, 3), dtype=np.uint8)
    for i, patch in enumerate(restore_tiles(name, tiles(session, name, windows, rms))):
        y, x = (i // 16) * 128, (i % 16) * 256
        sheet[y:y+128, x:x+256] = patch
    encoding = [cv2.IMWRITE_JPEG_QUALITY, 96]
    if hasattr(cv2, "IMWRITE_JPEG_SAMPLING_FACTOR_444"):
        encoding.extend([cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
    ok, jpg = cv2.imencode(".jpg", sheet, encoding)
    if not ok:
        raise ValueError("Failed to encode mouth frames")
    return jpg.tobytes(), count
