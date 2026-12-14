import { NextRequest, NextResponse } from "next/server";
import { getAvatar, saveAvatar } from "@/lib/avatar-store";
import { isPreset, presets } from "@/lib/avatar-presets";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id")?.trim();
  if (id) {
    const avatar = isPreset(id) && getAvatar(id);
    if (!avatar) return NextResponse.json({ ok: false, error: "Unknown companion" }, { status: 404 });
    return NextResponse.json({ ok: true, avatar });
  }
  const avatars = presets.map((preset) => getAvatar(preset.id) ?? preset);
  return NextResponse.json({ ok: true, avatars });
}

// Portraits and identities are fixed. The studio can still change a companion's voice.
export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.id !== "string" || !isPreset(body.id) ||
      typeof body.voiceId !== "string" || !body.voiceId.trim() ||
      Object.keys(body).some((key) => !["id", "voiceId", "voiceLabel"].includes(key))) {
    return NextResponse.json({ ok: false, error: "Choose a companion and a voice." }, { status: 400 });
  }
  const existing = getAvatar(body.id);
  if (!existing) return NextResponse.json({ ok: false, error: "Unknown companion" }, { status: 404 });
  const voiceId = body.voiceId.trim();
  const voiceLabel = typeof body.voiceLabel === "string" ? body.voiceLabel.trim() : "";
  const avatar = saveAvatar({ ...existing, voiceId, voiceLabel: voiceLabel || voiceId });
  return NextResponse.json({ ok: true, avatar });
}
