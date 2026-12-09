import { NextRequest, NextResponse } from "next/server";
import { getDgxConfig, listDgxModels, probeDgxModel } from "@/lib/dgx";
import { scanLocalHfCache } from "@/lib/local-cache";

export async function GET(req: NextRequest) {
  const probe = req.nextUrl.searchParams.get("probe") === "1";
  const cfg = getDgxConfig();
  const dgxList = await listDgxModels();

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
      keyConfigured: cfg.hasKey,
      models: dgxModels,
      error: dgxList.error,
    },
    localCache: local,
    missingForFullPipeline: [
      {
        name: "TTS / Voice Cloning Endpoint (Qwen3-TTS 1.7B / Chatterbox)",
        location: "College DGX (or local Python sidecar after NVIDIA driver update)",
        status: "not_on_dgx_gateway",
        reason: "DGX /v1/models currently serves LLMs/VLM only; weights are cached locally on disk.",
      },
      {
        name: "STT Endpoint (Whisper large-v3-turbo)",
        location: "College DGX (or local Python sidecar)",
        status: "not_on_dgx_gateway",
        reason: "Needed for automated round-trip WER verification; weights are cached locally on disk.",
      },
      {
        name: "Digital Avatar Renderer (MuseTalk 1.5 / LatentSync)",
        location: "College DGX GPU or Free Kaggle/Colab GPU",
        status: "not_installed",
        reason: "Lip-sync avatar video generation requires >=8–18 GB VRAM; not hosted on DGX gateway yet.",
      },
      {
        name: "NVIDIA GPU Driver Update (511.65 -> CUDA 12.x driver)",
        location: "Local Laptop (RTX 3050 4 GB)",
        status: "action_needed",
        reason: "Current driver 511.65 (CUDA 11.6) blocks PyTorch cu128 CUDA initialization locally.",
      },
    ],
  });
}
