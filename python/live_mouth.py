"""Compact Wav2Lip frames used by the live Three.js face material."""
from functools import lru_cache
from pathlib import Path
import math
import subprocess
import tempfile
import threading

import cv2
import numpy as np

FPS = 25
MAX_SPEECH_SECONDS = 20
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
                          "-ac", "1", "-ar", "16000", "-t", str(MAX_SPEECH_SECONDS), "-f", "f32le", "pipe:1"],
                         capture_output=True, timeout=6, check=True).stdout
    wav = np.frombuffer(pcm, dtype="<f4")
    if not 0 < len(wav) <= MAX_SPEECH_SECONDS * 16000:
        raise ValueError("Unable to decode a speech clip")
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

def speech_activity(rms):
    active = rms > .0008
    # A single quiet frame between voiced frames can be a consonant closure.
    # Keep its neural pose instead of bringing back the portrait's resting lips.
    active[1:-1] |= active[:-2] & active[2:]
    return active


def _speech_weights(rms):
    """Smooth onset/offset weights so lips transition cleanly into resting closure."""
    active = speech_activity(rms)
    weights = active.astype(np.float32)
    n = len(weights)
    for i in range(n):
        if weights[i] > 0:
            continue
        prev_on = i > 0 and active[i - 1]
        next_on = i + 1 < n and active[i + 1]
        if prev_on and next_on:
            weights[i] = 0.72
        elif prev_on or next_on:
            weights[i] = 0.45
        elif (i > 1 and active[i - 2]) or (i + 2 < n and active[i + 2]):
            weights[i] = 0.18
    return weights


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
    cavity_mask = (radius < .74).astype(np.float32)
    base = original[ring].mean(axis=0)
    weights = _speech_weights(rms)
    for i, frame in enumerate(infer(session, name, windows)):
        weight = float(weights[i])
        if weight <= 0.0:
            yield original, 0.0
            continue
        patch = cv2.remap(frame, map_x, map_y, cv2.INTER_CUBIC).astype(np.float32)
        # Sharpen luminance without boosting chroma noise inside the oral shadow.
        luma = patch[:, :, 0] * .114 + patch[:, :, 1] * .587 + patch[:, :, 2] * .299
        luma_detail = (luma - cv2.GaussianBlur(luma, (0, 0), 1.35)) * .44
        patch = np.clip(patch + luma_detail[..., None], 0, 255)
        delta = np.clip(base - patch[ring].mean(axis=0), -18, 18)
        patch = np.clip(patch + delta, 0, 255)
        # Suppress Wav2Lip violet/blue tint in deep dark mouth interior shadows.
        dark = np.clip((86.0 - luma) / 56.0, 0.0, 1.0) * cavity_mask
        warm_cap = np.minimum(patch[:, :, 1], patch[:, :, 2]) * 1.02 + 2.0
        patch[:, :, 0] = np.minimum(patch[:, :, 0], patch[:, :, 0] * (1.0 - dark) + warm_cap * dark)
        yield np.clip(patch, 0, 255).astype(np.uint8), weight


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


def _transfer_detail(predicted, reference, agreement):
    # Retain the model's color, lip opening and tooth position. A reference
    # supplies texture only where its warped outline agrees with the prediction.
    detail = reference.astype(np.float32) - cv2.GaussianBlur(reference, (0, 0), 3.2)
    return np.clip(predicted + detail * agreement[..., None], 0, 255).astype(np.uint8)


def restore_tiles(name, patches):
    """Add detail without replacing the current speech shape with a key pose."""
    grey, features, high, coords, sample = detail_bank(name)
    mx, my, *_ = PORTRAITS[name]
    resting_native = portrait(name)[my-52:my+76, mx-128:mx+128]
    for patch, weight in patches:
        if weight <= 0.0:
            yield resting_native
            continue
        target = cv2.cvtColor(patch, cv2.COLOR_BGR2GRAY)
        scores = np.mean((features - target[21:48:2, 17:79:2]) ** 2, axis=(1, 2))
        best = int(scores.argmin())
        # Backward flow maps each current pixel to the same feature on the sharp pose.
        flow = cv2.calcOpticalFlowFarneback(target, grey[best], None, .5, 2, 11, 3, 5, 1.1, 0)
        displacement = cv2.remap(np.clip(flow, -6, 6), sample, None, cv2.INTER_LINEAR)
        field = coords + displacement * 3.75
        sharp = cv2.remap(high[best], field, None, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        predicted = cv2.remap(patch, sample, None, cv2.INTER_CUBIC)
        aligned = cv2.remap(grey[best], sample + displacement, None, cv2.INTER_CUBIC)
        difference = cv2.absdiff(cv2.remap(target, sample, None, cv2.INTER_CUBIC), aligned)
        agreement = cv2.GaussianBlur(np.clip(1 - difference.astype(np.float32) / 38, 0, 1), (0, 0), 1.2)
        restored = _transfer_detail(predicted, sharp, agreement)
        if weight < 0.999:
            restored = np.clip(
                restored.astype(np.float32) * weight + resting_native.astype(np.float32) * (1.0 - weight),
                0,
                255,
            ).astype(np.uint8)
        yield restored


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


VIDEO_SIZE = 720
EYES = {"kabir": ((515, 524), (763, 522)), "meera": ((522, 517), (753, 522))}


def _blink_eyes(frame, eyes, strength):
    eye_spacing = math.dist(*eyes)
    width = 2 * round(eye_spacing * .23)
    height = 2 * round(width * .30)
    rx, ry = width // 2, height // 2
    y, x = np.mgrid[:height, :width].astype(np.float32)
    original = [0, height * .31, height * .69, height - 1]
    closed = [0, height * (.31 + .18 * strength), height * (.69 - .16 * strength), height - 1]
    sample = np.broadcast_to(np.interp(y[:, 0], closed, original)[:, None], y.shape).astype(np.float32)
    radius = np.hypot((x - rx) / rx, (y - ry) / ry)
    alpha = np.clip((1 - radius) / .27, 0, 1)[..., None]
    for cx, cy in eyes:
        area = frame[cy-ry:cy+ry, cx-rx:cx+rx]
        lid = cv2.remap(area, x, sample, cv2.INTER_LINEAR)
        area[:] = lid * alpha + area * (1 - alpha)


def _video_frames(session, name, path):
    windows, rms = audio_windows(path)
    photo = portrait(name)
    photo_height, photo_width = photo.shape[:2]
    scale = VIDEO_SIZE / photo_width
    mx, my, *_ = PORTRAITS[name]
    left, top = mx - 128, my - 52
    width, height = 256, 128
    y, x = np.mgrid[:128, :256].astype(np.float32)
    radius = np.hypot((x - 128) / 124, (y - 52) / np.where(y < 52, 48, 72))
    edge = np.clip((1 - radius) / .28, 0, 1)
    alpha = (edge * edge * (3 - 2 * edge)).astype(np.float32)[..., None]
    base_mouth = photo[top:top+height, left:left+width] * (1 - alpha)
    face_top, face_bottom = my - 310, my + 200
    face_left, face_right = mx - 255, mx + 255
    fy, fx = np.mgrid[face_top:face_bottom, face_left:face_right].astype(np.float32)
    dx, dy = fx - mx, fy - my
    # Keep the predicted lips registered while the surrounding skin follows
    # the jaw. Smooth fields reach zero at the edge of the face crop.
    edges = np.clip((255 - abs(dx)) / 40, 0, 1) * np.clip((my + 200 - fy) / 25, 0, 1)
    jaw = (np.exp(-(dx / 174) ** 4 - ((dy - 119) / 69) ** 2) * edges).astype(np.float32)
    cheek = np.exp(-((abs(dx) - 133) / 42) ** 2 - (dy / 75) ** 2) * edges
    brow = np.exp(-((abs(dx) - 112) / 76) ** 2 - ((dy + 278) / 25) ** 2)
    brow *= np.clip((fy - face_top) / 25, 0, 1) * edges
    brows = brow.astype(np.float32)
    jaw_and_cheek = jaw * 17 + cheek.astype(np.float32) * 4
    lateral = (np.sign(dx) * cheek).astype(np.float32)
    eyes = EYES[name]
    pivot = (photo_width / 2, photo_height * .44)
    offset = np.array((VIDEO_SIZE / 2 - pivot[0], VIDEO_SIZE * .44 - pivot[1]))

    jaw_open = 0.0
    phrase_energy = 0.0
    def frame(tile, moment, speaking):
        nonlocal jaw_open, phrase_energy
        t = moment / FPS
        face = photo.copy()
        if speaking:
            face[top:top+height, left:left+width] = tile * alpha + base_mouth
        # The dark opening in the model frame provides a jaw cue. Measure
        # only inside Kabir's lip contour to ignore shadows beside the lips.
        aperture = np.count_nonzero(tile[48:92, 64:192].mean(axis=2) < 80) / 930 if speaking else 0
        jaw_open += (min(1, aperture) - jaw_open) * (.70 if speaking else .84)
        phrase_energy += (jaw_open - phrase_energy) * .17
        accent = max(0, jaw_open - phrase_energy)
        map_x = (fx - lateral * (jaw_open * 4)).astype(np.float32, copy=False)
        map_y = (fy - jaw_open * jaw_and_cheek + brows * (accent * 8 + phrase_energy * 2)).astype(np.float32, copy=False)
        face[face_top:face_bottom, face_left:face_right] = cv2.remap(
            face, map_x, map_y, cv2.INTER_LINEAR,
        )
        blink = (t + 1.7) % 3.6
        if blink < .16:
            _blink_eyes(face, eyes, math.sin(math.pi * blink / .16))
        angle = .75 * math.sin(t * 1.1) + .35 * math.sin(t * 2.3) + .42 * phrase_energy
        zoom = scale * (1.034 + .006 * math.sin(t * 1.7))
        movement = cv2.getRotationMatrix2D(pivot, angle, zoom)
        movement[:, 2] += offset + (4 * math.sin(t * .83), 2.8 * math.cos(t * 1.31) + phrase_energy * 4)
        # Composite on the native portrait and resample once after head movement.
        return cv2.warpAffine(face, movement, (VIDEO_SIZE, VIDEO_SIZE), flags=cv2.INTER_LINEAR,
                              borderMode=cv2.BORDER_REFLECT_101)

    active = speech_activity(rms)
    restored = restore_tiles(name, tiles(session, name, windows, rms))
    for index, tile in enumerate(restored):
        yield frame(tile, index, active[index])


def render_speech_video(session, name, path, *, with_audio=False):
    """Stream an MP4 so playback can start before the final frame is ready."""
    command = ["ffmpeg", "-v", "error", "-nostdin", "-f", "rawvideo",
               "-pixel_format", "bgr24", "-video_size", f"{VIDEO_SIZE}x{VIDEO_SIZE}",
               "-framerate", str(FPS), "-i", "pipe:0"]
    if with_audio:
        command += ["-i", str(path), "-map", "0:v:0", "-map", "1:a:0",
                    "-c:a", "aac", "-ar", "48000", "-b:a", "96k"]
    else:
        command += ["-an"]
    # Write the MP4 header after both initial timestamps are known for AAC priming.
    header = "delay_moov" if with_audio else "empty_moov"
    command += ["-c:v", "libx264", "-threads", "2",
               "-preset", "veryfast", "-tune", "zerolatency", "-crf", "18", "-pix_fmt", "yuv420p",
               "-g", "25", "-movflags", f"+frag_keyframe+{header}+default_base_moof",
               "-frag_duration", "120000", "-flush_packets", "1", "-f", "mp4", "pipe:1"]
    with tempfile.TemporaryFile() as errors:
        process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=errors)
        stopped = threading.Event()
        failures = []

        def feed():
            try:
                for frame in _video_frames(session, name, path):
                    if stopped.is_set():
                        return
                    process.stdin.write(frame.tobytes())
            except Exception as exc:
                if not stopped.is_set():
                    failures.append(exc)
            finally:
                try:
                    process.stdin.close()
                except OSError:
                    pass

        worker = threading.Thread(target=feed, daemon=True)
        worker.start()
        try:
            while chunk := process.stdout.read1(64 * 1024):
                yield chunk
            result = process.wait(timeout=8)
            if failures:
                raise ValueError("Could not generate portrait frames") from failures[0]
            if result != 0:
                raise ValueError("Could not encode portrait video")
        finally:
            stopped.set()
            if process.poll() is None:
                process.kill()
                process.wait()
            process.stdout.close()
            worker.join()
