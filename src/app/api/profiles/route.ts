import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { createProfile, deleteProfile, getUploadsDir, listProfiles } from "@/lib/db";
import { analyzeWavBuffer } from "@/lib/wav";

export async function GET() {
  return NextResponse.json({ profiles: listProfiles() });
}

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const name = String(form.get("name") || "").trim();
    const language = String(form.get("language") || "en").trim();
    const referenceText = String(form.get("referenceText") || "").trim();
    const audioFile = form.get("audio");
    const avatarFile = form.get("avatar");

    if (!name) {
      return NextResponse.json({ error: "Profile name is required." }, { status: 400 });
    }

    const id = crypto.randomUUID();
    const uploadsDir = getUploadsDir();
    let audioFileName: string | undefined;
    let avatarFileName: string | undefined;
    let wavAnalysis;

    if (audioFile instanceof File && audioFile.size > 0) {
      const ext = path.extname(audioFile.name || ".wav").replace(/[^a-zA-Z0-9.]/g, "") || ".wav";
      audioFileName = `${id}_voice${ext}`;
      const buf = Buffer.from(await audioFile.arrayBuffer());
      fs.writeFileSync(path.join(uploadsDir, audioFileName), buf);
      wavAnalysis = analyzeWavBuffer(buf);
    }

    if (avatarFile instanceof File && avatarFile.size > 0) {
      const ext = path.extname(avatarFile.name || ".png").replace(/[^a-zA-Z0-9.]/g, "") || ".png";
      avatarFileName = `${id}_avatar${ext}`;
      const buf = Buffer.from(await avatarFile.arrayBuffer());
      fs.writeFileSync(path.join(uploadsDir, avatarFileName), buf);
    }

    const profile = createProfile({
      id,
      name,
      language,
      referenceText,
      audioFileName,
      avatarFileName,
      wavAnalysis,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ profile }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create profile" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing profile id" }, { status: 400 });
  }
  const deleted = deleteProfile(id);
  if (!deleted) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
