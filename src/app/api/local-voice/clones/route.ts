import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getUploadsDir } from "@/lib/db";
import { embedLocalVoice, getLocalEngineHealth, transcribeLocalAudio } from "@/lib/local-engine";
import { deleteLocalClone, listLocalClones, saveLocalClone } from "@/lib/local-voices";

const EMBEDS_DIR = path.join(process.cwd(), "data", "local_embeds");
const ALLOWED_EXT = /\.(wav|mp3|m4a|ogg|webm|flac|opus|aac)$/i;

export async function GET() {
  const [voices, engine] = await Promise.all([
    Promise.resolve(listLocalClones()),
    getLocalEngineHealth(),
  ]);
  return NextResponse.json({
    ok: true,
    localOnly: true,
    voices,
    engine,
  });
}

export async function POST(req: NextRequest) {
  const started = Date.now();
  try {
    const incoming = await req.formData();
    const audioFile = incoming.get("audio_file");
    const name = String(incoming.get("name") || "").trim();
    const language = String(incoming.get("language") || "english")
      .trim()
      .toLowerCase();
    let transcript = String(incoming.get("transcript") || "").trim();

    if (!(audioFile instanceof File) || audioFile.size === 0) {
      return NextResponse.json(
        { success: false, message: "audio_file is required." },
        { status: 400 },
      );
    }
    if (!ALLOWED_EXT.test(audioFile.name)) {
      return NextResponse.json(
        { success: false, message: "Unsupported format. Use wav, mp3, m4a, ogg, webm, flac, opus, or aac." },
        { status: 400 },
      );
    }
    if (!name || name.length > 60) {
      return NextResponse.json(
        { success: false, message: "Voice name is required (max 60 characters)." },
        { status: 400 },
      );
    }

    const voiceId = `local_${crypto.randomBytes(6).toString("hex")}`;
    const ext = path.extname(audioFile.name).toLowerCase() || ".wav";
    const savedFileName = `${voiceId}_ref${ext}`;
    const savedAudioPath = path.join(getUploadsDir(), savedFileName);

    const bytes = Buffer.from(await audioFile.arrayBuffer());
    fs.writeFileSync(savedAudioPath, bytes);

    fs.mkdirSync(EMBEDS_DIR, { recursive: true });
    const embedPath = path.join(EMBEDS_DIR, `${voiceId}.npz`);

    let transcriptSource = "provided";
    if (!transcript) {
      const stt = await transcribeLocalAudio({
        audioPath: savedAudioPath,
        language: language === "hindi" ? "hi" : language === "english" ? "en" : undefined,
      });
      if (stt.ok && stt.text) {
        transcript = stt.text;
        transcriptSource = "auto (local faster-whisper)";
      }
    }

    const embed = await embedLocalVoice({
      audioPath: savedAudioPath,
      embedPath,
    });

    if (!embed.ok) {
      // Clean up orphan file if embedding failed completely
      if (fs.existsSync(savedAudioPath)) fs.unlinkSync(savedAudioPath);
      return NextResponse.json(
        {
          success: false,
          message: embed.error || "Local voice embedding failed",
          latencyMs: Date.now() - started,
        },
        { status: 500 },
      );
    }

    const clone = saveLocalClone({
      voice_id: voiceId,
      name,
      language,
      audioFileName: savedFileName,
      duration_secs: embed.durationSecs,
      transcript: transcript || undefined,
      transcript_source: transcript ? transcriptSource : undefined,
      engine: "chatterbox-onnx-q4",
      created_at: new Date().toISOString(),
    });

    return NextResponse.json(
      {
        success: true,
        localOnly: true,
        data: clone,
        latencyMs: Date.now() - started,
      },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        message: err instanceof Error ? err.message : "Local clone error",
        latencyMs: Date.now() - started,
      },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const voiceId = (req.nextUrl.searchParams.get("id") || "").trim();
  if (!voiceId) {
    return NextResponse.json({ success: false, message: "Query param ?id=local_... required" }, { status: 400 });
  }
  const embedPath = path.join(EMBEDS_DIR, `${path.basename(voiceId)}.npz`);
  if (fs.existsSync(embedPath)) {
    fs.unlinkSync(embedPath);
  }
  const ok = deleteLocalClone(voiceId);
  if (!ok) {
    return NextResponse.json({ success: false, message: "Local clone not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
