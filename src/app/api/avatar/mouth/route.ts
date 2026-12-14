import { NextRequest } from "next/server";
import { ensureLocalVoiceEngine } from "@/lib/local-engine";

const engine = (process.env.LOCAL_VOICE_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");

export async function GET(req: NextRequest) {
  const companion = req.nextUrl.searchParams.get("companion");
  const audio = req.nextUrl.searchParams.get("audio") ?? "";
  if (!["meera", "kabir"].includes(companion ?? "") || !/^av_audio_\d+_[a-f0-9]{6}\.(wav|mp3)$/.test(audio)) {
    return new Response(null, { status: 400 });
  }
  try {
    const ready = await ensureLocalVoiceEngine();
    if (!ready.ok || req.signal.aborted) return new Response(null, { status: 204 });
    const result = await fetch(`${engine}/avatar/mouth`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companion, audio }),
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(4500)]),
      cache: "no-store",
    });
    const count = Number(result.headers.get("X-Frames"));
    if (result.ok && count > 0 && count <= 500) {
      return new Response(result.body, { headers: {
        "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Frames": String(count),
      } });
    }
  } catch {
    // The viewer has local speech poses for unavailable or older Python engines.
  }
  return new Response(null, { status: 204 });
}
