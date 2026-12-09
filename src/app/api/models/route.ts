import { NextRequest, NextResponse } from "next/server";
import {
  getDgxConfig,
  getDgxVoiceOptions,
  listDgxClones,
  listDgxModels,
  probeDgxModel,
} from "@/lib/dgx";
import { scanLocalHfCache } from "@/lib/local-cache";

export async function GET(req: NextRequest) {
  const probe = req.nextUrl.searchParams.get("probe") === "1";
  const cfg = getDgxConfig();
  const [dgxList, clonesRes, voiceOptionsRes] = await Promise.all([
    listDgxModels(),
    listDgxClones(),
    getDgxVoiceOptions(),
  ]);

  let dgxModels = dgxList.models;
  if (probe && dgxModels.length > 0) {
    dgxModels = await Promise.all(
      dgxModels.map((m) => probeDgxModel(m.id, 10000)),
    );
  }

  const local = scanLocalHfCache();

  return NextResponse.json({
    dgx: {
      ok: dgxList.ok,
      baseUrl: dgxList.baseUrl,
      gatewayUrl: cfg.gatewayUrl,
      keyConfigured: cfg.hasKey,
      models: dgxModels,
      error: dgxList.error,
    },
    dgxVoice: {
      ok: clonesRes.ok && voiceOptionsRes.ok,
      clonesCount: clonesRes.voices.length,
      ownedClonesCount: clonesRes.voices.filter((v) => v.is_owner).length,
      clonesLimit: clonesRes.limits?.max_voices_per_owner ?? 5,
      clonesLatencyMs: clonesRes.latencyMs,
      optionsLatencyMs: voiceOptionsRes.latencyMs,
      presetsCount: voiceOptionsRes.presets.length,
      error: clonesRes.error || voiceOptionsRes.error,
    },
    localCache: local,
    missingForFullPipeline: [
      {
        name: "Digital Avatar Lip-Sync Video Renderer (MuseTalk / LivePortrait / SadTalker)",
        location: "College DGX GPU Service or Free Colab/Kaggle GPU",
        status: "not_on_dgx_gateway",
        reason:
          "DGX Gateway covers LLM/VLM (/v1), Qwen3-TTS Voice Cloning (/voice/clones), Kokoro+Indic TTS (/voice/tts), Whisper+IndicConformer STT (/voice/stt), and WebRTC Voice Agents (/voice-agent), but does not yet expose an avatar video generation endpoint.",
      },
      {
        name: "Local NVIDIA GPU Driver Update (optional, only for offline laptop fallback)",
        location: "Local Laptop (RTX 3050 4 GB)",
        status: "optional",
        reason:
          "All core LLM, Vision, Voice Cloning, TTS, and STT workloads now run directly on College DGX APIs without local GPU needed.",
      },
    ],
  });
}
