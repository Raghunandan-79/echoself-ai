import { NextRequest, NextResponse } from "next/server";
import {
  QWEN_CLONE_LANGUAGES,
  createDgxClone,
  deleteDgxClone,
  getDgxVoiceOptions,
  listDgxClones,
  updateDgxCloneSharing,
} from "@/lib/dgx";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXT = /\.(wav|mp3|m4a|ogg|webm|flac|opus|aac)$/i;

export async function GET(req: NextRequest) {
  const includeOptions = req.nextUrl.searchParams.get("options") !== "0";
  const [clonesRes, optionsRes] = await Promise.all([
    listDgxClones(),
    includeOptions ? getDgxVoiceOptions() : Promise.resolve(null),
  ]);

  return NextResponse.json(
    {
      ok: clonesRes.ok,
      voices: clonesRes.voices,
      limits: clonesRes.limits ?? optionsRes?.limits,
      clonesLatencyMs: clonesRes.latencyMs,
      presets: optionsRes?.presets ?? [],
      sttBackends: optionsRes?.sttBackends,
      optionsLatencyMs: optionsRes?.latencyMs,
      error: clonesRes.error || optionsRes?.error,
    },
    { status: clonesRes.ok ? 200 : 502 },
  );
}

export async function POST(req: NextRequest) {
  try {
    const incoming = await req.formData();
    const audioFile = incoming.get("audio_file");
    const name = String(incoming.get("name") || "").trim();
    const consent = String(incoming.get("consent") || "").trim();
    const transcript = String(incoming.get("transcript") || "").trim();
    const language = String(incoming.get("language") || "english")
      .trim()
      .toLowerCase();

    if (!(audioFile instanceof File) || audioFile.size === 0) {
      return NextResponse.json(
        { success: false, message: "audio_file is required (3-30s recording, max 10 MB)." },
        { status: 400 },
      );
    }
    if (audioFile.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { success: false, message: "audio_file exceeds 10 MB DGX limit." },
        { status: 413 },
      );
    }
    if (!ALLOWED_EXT.test(audioFile.name)) {
      return NextResponse.json(
        {
          success: false,
          message: "Unsupported audio format. Use wav, mp3, m4a, ogg, webm, flac, opus or aac.",
        },
        { status: 400 },
      );
    }
    if (!name || name.length > 60) {
      return NextResponse.json(
        { success: false, message: "name is required and must be at most 60 characters." },
        { status: 400 },
      );
    }
    if (consent !== "true") {
      return NextResponse.json(
        {
          success: false,
          message: "consent=\"true\" is required confirming speaker permission.",
        },
        { status: 400 },
      );
    }
    if (transcript.length > 600) {
      return NextResponse.json(
        { success: false, message: "transcript must be at most 600 characters." },
        { status: 400 },
      );
    }
    if (!QWEN_CLONE_LANGUAGES.includes(language as (typeof QWEN_CLONE_LANGUAGES)[number])) {
      return NextResponse.json(
        {
          success: false,
          message: `Unsupported clone language "${language}". Qwen3-TTS supports: ${QWEN_CLONE_LANGUAGES.join(", ")} (not Hindi).`,
        },
        { status: 400 },
      );
    }

    const forward = new FormData();
    forward.set("audio_file", audioFile, audioFile.name);
    forward.set("name", name);
    forward.set("consent", "true");
    forward.set("language", language);
    if (transcript) {
      forward.set("transcript", transcript);
    }

    const res = await createDgxClone(forward);
    if (!res.ok) {
      return NextResponse.json(
        { success: false, message: res.error || "Failed to create voice clone", latencyMs: res.latencyMs },
        { status: res.status || 500 },
      );
    }

    return NextResponse.json(
      { success: true, data: res.voice, latencyMs: res.latencyMs },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : "Clone creation error" },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as { voiceId?: string; shared?: boolean };
    const voiceId = (body.voiceId || "").trim();
    if (!voiceId) {
      return NextResponse.json({ success: false, message: "voiceId is required" }, { status: 400 });
    }
    const res = await updateDgxCloneSharing(voiceId, Boolean(body.shared));
    if (!res.ok) {
      return NextResponse.json(
        { success: false, message: res.error, latencyMs: res.latencyMs },
        { status: res.status || 500 },
      );
    }
    return NextResponse.json({ success: true, data: res.voice, latencyMs: res.latencyMs });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : "PATCH error" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const voiceId = (req.nextUrl.searchParams.get("id") || "").trim();
  if (!voiceId) {
    return NextResponse.json({ success: false, message: "Query param ?id=vc_... required" }, { status: 400 });
  }
  const res = await deleteDgxClone(voiceId);
  if (!res.ok) {
    return NextResponse.json(
      { success: false, message: res.error, latencyMs: res.latencyMs },
      { status: res.status || 500 },
    );
  }
  return NextResponse.json({ success: true, latencyMs: res.latencyMs });
}
