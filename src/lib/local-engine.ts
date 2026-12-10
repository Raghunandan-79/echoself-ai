import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const LOCAL_VOICE_URL = (process.env.LOCAL_VOICE_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");

function resolvePythonExecutable(): string {
  if (process.env.LOCAL_PYTHON_PATH && fs.existsSync(process.env.LOCAL_PYTHON_PATH)) {
    return process.env.LOCAL_PYTHON_PATH;
  }
  const winCandidate = path.join(
    process.env.LOCALAPPDATA || "",
    "Programs",
    "Python",
    "Python312",
    "python.exe",
  );
  if (fs.existsSync(winCandidate)) return winCandidate;
  return "python";
}

async function pingLocalEngine(): Promise<boolean> {
  try {
    const res = await fetch(`${LOCAL_VOICE_URL}/health`, {
      signal: AbortSignal.timeout(1200),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function ensureLocalVoiceEngine(): Promise<{ ok: boolean; error?: string }> {
  if (await pingLocalEngine()) {
    return { ok: true };
  }

  const scriptPath = path.join(process.cwd(), "python", "local_voice_server.py");
  if (!fs.existsSync(scriptPath)) {
    return { ok: false, error: "python/local_voice_server.py missing" };
  }

  const py = resolvePythonExecutable();
  const child = spawn(/*turbopackIgnore: true*/ py, [scriptPath], {
    cwd: process.cwd(),
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();

  for (let i = 0; i < 25; i++) {
    await new Promise((r) => setTimeout(r, 400));
    if (await pingLocalEngine()) {
      return { ok: true };
    }
  }
  return { ok: false, error: "Local voice engine failed to start on http://127.0.0.1:8787" };
}

export async function getLocalEngineHealth(): Promise<{
  ok: boolean;
  engine?: string;
  chatterbox_loaded?: boolean;
  whisper_loaded?: boolean;
}> {
  try {
    const res = await fetch(`${LOCAL_VOICE_URL}/health`, {
      signal: AbortSignal.timeout(1200),
      cache: "no-store",
    });
    if (!res.ok) return { ok: false };
    return (await res.json()) as {
      ok: boolean;
      engine?: string;
      chatterbox_loaded?: boolean;
      whisper_loaded?: boolean;
    };
  } catch {
    return { ok: false };
  }
}

export async function embedLocalVoice(params: {
  audioPath: string;
  embedPath: string;
}): Promise<{ ok: boolean; durationSecs?: number; latencyMs?: number; error?: string }> {
  const ready = await ensureLocalVoiceEngine();
  if (!ready.ok) return { ok: false, error: ready.error };

  const res = await fetch(`${LOCAL_VOICE_URL}/embed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ audio_path: params.audioPath, embed_path: params.embedPath }),
    signal: AbortSignal.timeout(300000),
    cache: "no-store",
  });
  const data = (await res.json()) as {
    ok?: boolean;
    duration_secs?: number;
    latency_ms?: number;
    detail?: string;
  };
  if (!res.ok) return { ok: false, error: data.detail || `Local /embed HTTP ${res.status}` };
  return { ok: true, durationSecs: data.duration_secs, latencyMs: data.latency_ms };
}

export async function transcribeLocalAudio(params: {
  audioPath: string;
  language?: string;
}): Promise<{
  ok: boolean;
  text?: string;
  language?: string;
  durationSecs?: number;
  latencyMs?: number;
  error?: string;
}> {
  const ready = await ensureLocalVoiceEngine();
  if (!ready.ok) return { ok: false, error: ready.error };

  const res = await fetch(`${LOCAL_VOICE_URL}/stt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ audio_path: params.audioPath, language: params.language }),
    signal: AbortSignal.timeout(90000),
    cache: "no-store",
  });
  const data = (await res.json()) as {
    ok?: boolean;
    text?: string;
    language?: string;
    duration_secs?: number;
    latency_ms?: number;
    detail?: string;
  };
  if (!res.ok) return { ok: false, error: data.detail || `Local /stt HTTP ${res.status}` };
  return {
    ok: true,
    text: data.text,
    language: data.language,
    durationSecs: data.duration_secs,
    latencyMs: data.latency_ms,
  };
}

export async function synthesizeLocalSpeech(params: {
  text: string;
  voiceAudioPath: string;
  embedPath?: string;
  outputPath: string;
  exaggeration?: number;
}): Promise<{
  ok: boolean;
  durationSecs?: number;
  bytes?: number;
  latencyMs?: number;
  error?: string;
}> {
  const ready = await ensureLocalVoiceEngine();
  if (!ready.ok) return { ok: false, error: ready.error };

  const res = await fetch(`${LOCAL_VOICE_URL}/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: params.text,
      voice_audio_path: params.voiceAudioPath,
      embed_path: params.embedPath,
      output_path: params.outputPath,
      exaggeration: params.exaggeration ?? 0.5,
    }),
    signal: AbortSignal.timeout(300000),
    cache: "no-store",
  });
  const data = (await res.json()) as {
    ok?: boolean;
    duration_secs?: number;
    bytes?: number;
    latency_ms?: number;
    detail?: string;
  };
  if (!res.ok) return { ok: false, error: data.detail || `Local /tts HTTP ${res.status}` };
  return {
    ok: true,
    durationSecs: data.duration_secs,
    bytes: data.bytes,
    latencyMs: data.latency_ms,
  };
}

export async function prepareLocalAvatar(params: {
  photoPath: string;
}): Promise<{
  ok: boolean;
  faceDetected?: boolean;
  bbox?: number[];
  width?: number;
  height?: number;
  landmarks?: {
    width: number;
    height: number;
    bbox: number[];
    faceBox?: number[];
    rightEye?: number[];
    leftEye?: number[];
    nose?: number[];
    mouthRight?: number[];
    mouthLeft?: number[];
  };
  error?: string;
}> {
  const ready = await ensureLocalVoiceEngine();
  if (!ready.ok) return { ok: false, error: ready.error };

  const res = await fetch(`${LOCAL_VOICE_URL}/avatar/prepare`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ photo_path: params.photoPath }),
    signal: AbortSignal.timeout(30000),
    cache: "no-store",
  });
  const data = (await res.json()) as {
    ok?: boolean;
    face_detected?: boolean;
    bbox?: number[];
    face_box?: number[];
    right_eye?: number[];
    left_eye?: number[];
    nose?: number[];
    mouth_right?: number[];
    mouth_left?: number[];
    width?: number;
    height?: number;
    detail?: string;
  };
  if (!res.ok) return { ok: false, error: data.detail || `Avatar prepare HTTP ${res.status}` };
  return {
    ok: true,
    faceDetected: data.face_detected,
    bbox: data.bbox,
    width: data.width,
    height: data.height,
    landmarks:
      data.width && data.height && data.bbox
        ? {
            width: data.width,
            height: data.height,
            bbox: data.bbox,
            faceBox: data.face_box,
            rightEye: data.right_eye,
            leftEye: data.left_eye,
            nose: data.nose,
            mouthRight: data.mouth_right,
            mouthLeft: data.mouth_left,
          }
        : undefined,
  };
}

export async function renderLocalLipSync(params: {
  photoPath: string;
  audioPath: string;
  outputPath: string;
  speed?: number;
  hqEnhance?: boolean;
}): Promise<{
  ok: boolean;
  frames?: number;
  durationSecs?: number;
  bytes?: number;
  latencyMs?: number;
  error?: string;
}> {
  const ready = await ensureLocalVoiceEngine();
  if (!ready.ok) return { ok: false, error: ready.error };

  const res = await fetch(`${LOCAL_VOICE_URL}/avatar/render`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      photo_path: params.photoPath,
      audio_path: params.audioPath,
      output_path: params.outputPath,
      speed: params.speed ?? 1.0,
      hq_enhance: Boolean(params.hqEnhance),
    }),
    signal: AbortSignal.timeout(300000),
    cache: "no-store",
  });
  const data = (await res.json()) as {
    ok?: boolean;
    frames?: number;
    duration_secs?: number;
    bytes?: number;
    latency_ms?: number;
    detail?: string;
  };
  if (!res.ok) return { ok: false, error: data.detail || `Avatar render HTTP ${res.status}` };
  return {
    ok: true,
    frames: data.frames,
    durationSecs: data.duration_secs,
    bytes: data.bytes,
    latencyMs: data.latency_ms,
  };
}

export interface YoloDetectedObject {
  label: string;
  confidence: number;
  boxNorm: [number, number, number, number];
  isPerson: boolean;
  isBackgroundFurniture?: boolean;
  heldScore?: number;
}

export async function detectLocalObjects(params: {
  imageBase64: string;
  confThreshold?: number;
}): Promise<{
  ok: boolean;
  model?: string;
  objects: YoloDetectedObject[];
  heldObjects: YoloDetectedObject[];
  latencyMs?: number;
  error?: string;
}> {
  const ready = await ensureLocalVoiceEngine();
  if (!ready.ok) {
    return { ok: false, objects: [], heldObjects: [], error: ready.error };
  }

  try {
    const res = await fetch(`${LOCAL_VOICE_URL}/vision/detect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image_base64: params.imageBase64,
        conf_threshold: params.confThreshold ?? 0.28,
        iou_threshold: 0.45,
      }),
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    const data = (await res.json()) as {
      ok?: boolean;
      model?: string;
      objects?: YoloDetectedObject[];
      heldObjects?: YoloDetectedObject[];
      latency_ms?: number;
      detail?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        objects: [],
        heldObjects: [],
        error: data.detail || `YOLOv8 HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      model: data.model || "yolov8s.onnx",
      objects: data.objects || [],
      heldObjects: data.heldObjects || [],
      latencyMs: data.latency_ms,
    };
  } catch (err) {
    return {
      ok: false,
      objects: [],
      heldObjects: [],
      error: err instanceof Error ? err.message : "YOLOv8 detection failed",
    };
  }
}
