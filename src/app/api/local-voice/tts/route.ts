import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getUploadsDir } from "@/lib/db";
import { synthesizeLocalSpeech } from "@/lib/local-engine";
import { getLocalClone } from "@/lib/local-voices";

const EMBEDS_DIR = path.join(process.cwd(), "data", "local_embeds");

export async function POST(req: NextRequest) {
  const started = Date.now();
  try {
    const body = (await req.json()) as {
      input?: string;
      voiceId?: string;
      exaggeration?: number;
    };

    const input = (body.input || "").trim();
    const voiceId = (body.voiceId || "").trim();
    if (!input) {
      return NextResponse.json({ success: false, message: "input text is required" }, { status: 400 });
    }
    if (!voiceId) {
      return NextResponse.json({ success: false, message: "voiceId is required" }, { status: 400 });
    }

    const clone = getLocalClone(voiceId);
    if (!clone) {
      return NextResponse.json({ success: false, message: "Local voice not found" }, { status: 404 });
    }

    const voiceAudioPath = path.join(getUploadsDir(), path.basename(clone.audioFileName));
    if (!fs.existsSync(voiceAudioPath)) {
      return NextResponse.json(
        { success: false, message: "Reference audio file missing on disk" },
        { status: 404 },
      );
    }

    const embedPath = path.join(EMBEDS_DIR, `${path.basename(voiceId)}.npz`);
    const fileName = `local_tts_${Date.now()}_${crypto.randomBytes(4).toString("hex")}.wav`;
    const outputPath = path.join(getUploadsDir(), fileName);

    const res = await synthesizeLocalSpeech({
      text: input,
      voiceAudioPath,
      embedPath,
      outputPath,
      exaggeration: body.exaggeration ?? 0.5,
    });

    if (!res.ok) {
      return NextResponse.json(
        { success: false, message: res.error || "Local TTS failed", latencyMs: Date.now() - started },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      localOnly: true,
      voice: voiceId,
      fileName,
      audioUrl: `/api/uploads/${fileName}`,
      bytes: res.bytes,
      durationSecs: res.durationSecs,
      latencyMs: Date.now() - started,
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        message: err instanceof Error ? err.message : "Local TTS error",
        latencyMs: Date.now() - started,
      },
      { status: 500 },
    );
  }
}
