import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getUploadsDir } from "@/lib/db";
import { transcribeDgxStt } from "@/lib/dgx";

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    let audioBuffer: Buffer | null = null;
    let fileName = "audio.mp3";
    let mimeType = "audio/mpeg";
    let backend: "whisper" | "indic" | undefined;
    let language: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const fd = await req.formData();
      const file = fd.get("audio_file");
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json(
          { success: false, message: "audio_file is required" },
          { status: 400 },
        );
      }
      audioBuffer = Buffer.from(await file.arrayBuffer());
      fileName = file.name || "audio.webm";
      mimeType = file.type || "audio/webm";
      const rawBackend = String(fd.get("backend") || "").trim();
      if (rawBackend === "indic") backend = "indic";
      if (rawBackend === "whisper") backend = "whisper";
      language = String(fd.get("language") || "").trim() || undefined;
    } else {
      const body = (await req.json()) as {
        fileName?: string;
        backend?: "whisper" | "indic";
        language?: string;
      };
      const safeName = path.basename(body.fileName || "");
      if (!safeName) {
        return NextResponse.json(
          { success: false, message: "fileName or multipart audio_file is required" },
          { status: 400 },
        );
      }
      const fullPath = path.join(getUploadsDir(), safeName);
      if (!fs.existsSync(fullPath)) {
        return NextResponse.json({ success: false, message: "Audio file not found" }, { status: 404 });
      }
      audioBuffer = fs.readFileSync(fullPath);
      fileName = safeName;
      backend = body.backend;
      language = body.language;
    }

    const res = await transcribeDgxStt({
      audioBuffer,
      fileName,
      mimeType,
      backend,
      language,
    });

    if (!res.ok) {
      return NextResponse.json(
        { success: false, message: res.error || "STT failed", latencyMs: res.latencyMs },
        { status: res.status || 500 },
      );
    }

    return NextResponse.json({
      success: true,
      text: res.text,
      language: res.language,
      latencyMs: res.latencyMs,
      raw: res.raw,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : "STT error" },
      { status: 500 },
    );
  }
}
