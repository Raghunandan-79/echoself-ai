"""Build the two companions' animation textures offline using a local speech WAV."""
from pathlib import Path
import sys

import cv2
import numpy as np
from local_voice_server import get_wav2lip, _enhance_face_gfpgan
from live_mouth import PORTRAITS, audio_windows, tiles

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public" / "avatars"


def restore(name, samples):
    mx, my, *_ = PORTRAITS[name]
    original = cv2.imread(str(ASSETS / (name + ".png")))
    yy, xx = np.mgrid[:240, :360]
    r = np.hypot((xx - 180) / 163, (yy - 128) / 104)
    alpha = np.clip((1 - r) / .25, 0, 1)[..., None]
    for tile in samples:
        frame = original.copy()
        roi = frame[my-120:my+120, mx-180:mx+180]
        roi[:] = roi * (1 - alpha) + cv2.resize(tile, (360, 240), interpolation=cv2.INTER_CUBIC) * alpha
        enhanced = _enhance_face_gfpgan(frame, [mx-200, my-342, 400, 480])
        # Native portrait pixels, with the seam 52 rows from the top.
        patch = enhanced[my-52:my+76, mx-128:mx+128]
        yield cv2.addWeighted(patch, 1.65, cv2.GaussianBlur(patch, (0, 0), 1.6), -.65, 0)


def write_detail(name, selected):
    enhanced = list(restore(name, selected))
    grid = np.vstack([np.hstack(enhanced[i:i+8]) for i in range(0, 32, 8)])
    if not cv2.imwrite(str(ASSETS / (name + "-native.png")), grid):
        raise OSError("Could not write restored poses")


def build(reference):
    model = get_wav2lip()
    windows, rms = audio_windows(reference)
    for name in PORTRAITS:
        # Keep the eight indexed fallback poses, then cover distinct openings,
        # closures, vowels and tooth positions in this speaker's animation.
        fixed = np.split(cv2.imread(str(ASSETS / (name + "-speech.png"))), 8, axis=1)
        candidates = [p for p, energy in zip(tiles(model, name, windows, rms), rms) if energy > .004]
        if len(candidates) < 24:
            raise ValueError("Use at least a few seconds of clear speech")
        def descriptor(patch):
            return cv2.resize(cv2.cvtColor(patch[21:48, 17:79], cv2.COLOR_BGR2GRAY),
                              (24, 12), interpolation=cv2.INTER_AREA).astype(np.float32)
        features = np.stack([descriptor(patch) for patch in candidates])
        selected = list(fixed)
        distances = np.full(len(candidates), np.inf)
        for i in range(31):
            distances = np.minimum(distances, np.mean((features - descriptor(selected[i])) ** 2, axis=(1, 2)))
            if i >= 7:
                selected.append(candidates[int(distances.argmax())])
        write_detail(name, selected)
        def grid(frames):
            return np.vstack([np.hstack(frames[i:i+8]) for i in range(0, len(frames), 8)])
        if not cv2.imwrite(str(ROOT / "python" / (name + "-poses.png")), grid(selected)):
            raise OSError("Could not write speech pose references")
        print(name, len(selected), flush=True)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        build(sys.argv[1])
    else:
        for name in PORTRAITS:
            bank = cv2.imread(str(ROOT / "python" / (name + "-poses.png")))
            write_detail(name, [p for row in np.split(bank, 4) for p in np.split(row, 8, axis=1)])
