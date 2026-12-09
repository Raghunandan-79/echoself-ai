import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getUploadsDir } from "@/lib/db";
import { synthesizeDgxTts } from "@/lib/dgx";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      input?: string;
      voice?: string;
      backend?: "kokoro" | "indic";
    };

    const input = (body.input || "").trim();
    const voice = (body.voice || "af_heart").trim();

    if (!input) {
      return NextResponse.json({ success: false, message: "input text is required" }, { status: 400 });
    }
    if (input.length > 1500) {
      return NextResponse.json(
        { success: false, message: "input exceeds 1500 characters limit on DGX TTS" },
        { status: 400 },
      );
    }

    const res = await synthesizeDgxTts({
      input,
      voice,
      backend: body.backend,
    });

    if (!res.ok || !res.audioBuffer) {
      return NextResponse.json(
        {
          success: false,
          message: res.error || "TTS synthesis failed",
          latencyMs: res.latencyMs,
        },
        { status: res.status || 500 },
      );
    }

    const fileName = `tts_${Date.now()}_${crypto.randomBytes(4).toString("hex")}.mp3`;
    const filePath = path.join(getUploadsDir(), fileName);
    fs.writeFileSync(filePath, res.audioBuffer);

    return NextResponse.json({
      success: true,
      voice,
      fileName,
      audioUrl: `/api/uploads/${fileName}`,
      bytes: res.audioBuffer.length,
      contentType: res.contentType,
      latencyMs: res.latencyMs,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : "TTS error" },
      { status: 500 },
    );
  }
}
