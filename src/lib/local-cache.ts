import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LocalModelInfo } from "./types";

const LOCAL_CATALOG: Array<Omit<LocalModelInfo, "cached" | "sizeMb">> = [
  {
    id: "qwen-tts-1.7b",
    hfRepo: "Qwen/Qwen3-TTS-12Hz-1.7B-Base",
    category: "tts",
    notes: "High-fidelity zero-shot voice cloning (requires ~3.5 GB VRAM + updated NVIDIA driver).",
  },
  {
    id: "qwen-tts-0.6b",
    hfRepo: "Qwen/Qwen3-TTS-12Hz-0.6B-Base",
    category: "tts",
    notes: "Fast zero-shot voice cloning (~1.2 GB VRAM — ideal for RTX 3050 4 GB).",
  },
  {
    id: "chatterbox",
    hfRepo: "ResembleAI/chatterbox",
    category: "tts",
    notes: "23-language multilingual voice cloning including Hindi & English.",
  },
  {
    id: "kokoro-82m",
    hfRepo: "hexgrad/Kokoro-82M",
    category: "tts",
    notes: "Lightweight 82M preset voice synthesizer (runs at realtime even on CPU).",
  },
  {
    id: "f5-tts",
    hfRepo: "SWivid/F5-TTS",
    category: "tts",
    notes: "Flow-matching zero-shot TTS weights cached in HuggingFace hub.",
  },
  {
    id: "xtts-v2",
    hfRepo: "tts-hub/XTTS-v2",
    category: "tts",
    notes: "Multilingual XTTS-v2 checkpoint cached locally.",
  },
  {
    id: "indextts-2.5",
    hfRepo: "IndexTeam/IndexTTS-2.5",
    category: "tts",
    notes: "IndexTTS-2.5 weights cached locally.",
  },
  {
    id: "whisper-large-v3-turbo",
    hfRepo: "openai/whisper-large-v3-turbo",
    category: "stt",
    notes: "High-accuracy transcription & round-trip WER verification.",
  },
  {
    id: "whisper-base",
    hfRepo: "openai/whisper-base",
    category: "stt",
    notes: "Fast transcription & WER gate (~300 MB).",
  },
  {
    id: "faster-whisper-small",
    hfRepo: "Systran/faster-whisper-small",
    category: "stt",
    notes: "CTranslate2 quantized Whisper small.",
  },
  {
    id: "faster-whisper-base",
    hfRepo: "Systran/faster-whisper-base",
    category: "stt",
    notes: "CTranslate2 quantized Whisper base.",
  },
  {
    id: "qwen3-0.6b",
    hfRepo: "Qwen/Qwen3-0.6B",
    category: "llm",
    notes: "Local lightweight 0.6B fallback LLM.",
  },
  {
    id: "vocos-mel-24khz",
    hfRepo: "charactr/vocos-mel-24khz",
    category: "vocoder",
    notes: "24 kHz neural mel vocoder.",
  },
];

function dirSizeMb(dirPath: string, depth = 0): number {
  if (depth > 4) return 0;
  let bytes = 0;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dirPath, entry.name);
      if (entry.isFile()) {
        bytes += fs.statSync(full).size;
      } else if (entry.isDirectory()) {
        bytes += dirSizeMb(full, depth + 1) * 1024 * 1024;
      }
    }
  } catch {
    return 0;
  }
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

export function scanLocalHfCache(): {
  cacheRoot: string;
  models: LocalModelInfo[];
} {
  const cacheRoot = path.join(os.homedir(), ".cache", "huggingface", "hub");
  const models: LocalModelInfo[] = LOCAL_CATALOG.map((item) => {
    const folder = `models--${item.hfRepo.replace("/", "--")}`;
    const fullPath = path.join(cacheRoot, folder);
    const exists = fs.existsSync(fullPath);
    const sizeMb = exists ? dirSizeMb(fullPath) : 0;
    return {
      ...item,
      cached: exists && sizeMb > 1,
      sizeMb,
    };
  });

  return { cacheRoot, models };
}
