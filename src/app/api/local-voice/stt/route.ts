import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getUploadsDir } from "@/lib/db";
import { transcribeLocalAudio } from "@/lib/local-engine";

export async function POST(req: NextRequest) {
  const started = Date.now();
  try {
    const contentType = req.headers.get("content-type") || "";
    let audioPath = "";
    let shouldDeleteTmp = false;
    let language: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const fd = await req.formData();
      const file = fd.get("audio_file");
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ success: false, message: "audio_file is required" }, { status: 400 });
      }
      language = String(fd.get("language") || "").trim() || undefined;
      const ext = path.extname(file.name) || ".webm";
      const tmpName = `tmp_stt_${crypto.randomBytes(4).toString("hex")}${ext}`;
      audioPath = path.join(getUploadsDir(), tmpName);
      fs.writeFileSync(audioPath, Buffer.from(await file.arrayBuffer()));
      shouldDeleteTmp = true;
    } else {
      const body = (await req.json()) as { fileName?: string; language?: string };
      const safeName = path.basename(body.fileName || "");
      if (!safeName) {
        return NextResponse.json({ success: false, message: "fileName is required" }, { status: 400 });
      }
      audioPath = path.join(getUploadsDir(), safeName);
      if (!fs.existsSync(/*turbopackIgnore: true*/ audioPath)) {
        return NextResponse.json({ success: false, message: "Audio file not found" }, { status: 404 });
      }
      language = body.language;
    }

    try {
      const res = await transcribeLocalAudio({ audioPath, language });
      if (!res.ok) {
        return NextResponse.json(
          { success: false, message: res.error || "Local STT failed", latencyMs: Date.now() - started },
          { status: 500 },
        );
      }
      return NextResponse.json({
        success: true,
        localOnly: true,
        text: res.text,
        language: res.language,
        durationSecs: res.durationSecs,
        latencyMs: Date.now() - started,
      });
    } finally {
      if (shouldDeleteTmp && audioPath && fs.existsSync(/*turbopackIgnore: true*/ audioPath)) {
        fs.unlinkSync(audioPath);
      }
    }
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : "Local STT error" },
      { status: 500 },
    );
  }
}
