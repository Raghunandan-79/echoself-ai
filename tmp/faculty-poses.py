from pathlib import Path
import sys
sys.path.insert(0,'python')
from live_mouth import audio_windows,tiles,resting_mouth
import numpy as np,onnxruntime as ort
path = next(f for f in Path('data/uploads').glob('av_audio_*.wav') if 200000 < f.stat().st_size < 480000)
win,rms=audio_windows(path)
session=ort.InferenceSession(str(Path.home()/'.cache/echoself_avatar/wav2lip_gan.onnx'), providers=['CPUExecutionProvider'])
frames = [resting_mouth('faculty',1)] + [p for p,e in zip(tiles(session,'faculty',win[:128],rms[:128]),rms) if e>.003]
np.stack(frames)[:96,:,:,::-1].copy().tofile('tmp/faculty-frames.rgb')
print(len(frames))
