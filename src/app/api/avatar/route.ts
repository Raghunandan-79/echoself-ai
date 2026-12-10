import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { deleteAvatar, getAvatar, listAvatars, saveAvatar } from "@/lib/avatar-store";
import { getUploadsDir } from "@/lib/db";
import { synthesizeDgxTts } from "@/lib/dgx";
import { prepareLocalAvatar, renderLocalLipSync, synthesizeLocalSpeech } from "@/lib/local-engine";
import { getLocalClone } from "@/lib/local-voices";

const ALLOWED_IMAGE_EXT = /\.(png|jpg|jpeg|webp)$/i;

export async function GET(req: NextRequest) {
  const id = (req.nextUrl.searchParams.get("id") || "").trim();
  if (id) {
    const avatar = getAvatar(id);
    if (!avatar) {
      return NextResponse.json({ ok: false, error: "Avatar not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, avatar });
  }
  return NextResponse.json({ ok: true, avatars: listAvatars() });
}

export async function POST(req: NextRequest) {
  try {
    const fd = await req.formData();
    const name = String(fd.get("name") || "").trim();
    const photo = fd.get("photo");
    const voiceId = String(fd.get("voiceId") || "hf_beta").trim();
    const voiceLabel = String(fd.get("voiceLabel") || voiceId).trim();
    const personalityPrompt = String(
      fd.get("personalityPrompt") ||
        "You are a warm, articulate, and helpful digital twin speaking naturally.",
    ).trim();
    const speakingSpeed = Math.max(
      0.75,
      Math.min(1.4, Number(fd.get("speakingSpeed") || 1.0) || 1.0),
    );
    const generateSample = String(fd.get("generateSample") || "false") === "true";
    const hqEnhance = String(fd.get("hqEnhance") || "false") === "true";

    if (!name) {
      return NextResponse.json({ ok: false, error: "Avatar name is required." }, { status: 400 });
    }
    if (!(photo instanceof File) || photo.size === 0) {
      return NextResponse.json(
        { ok: false, error: "A clear front-facing portrait image is required." },
        { status: 400 },
      );
    }
    if (!ALLOWED_IMAGE_EXT.test(photo.name)) {
      return NextResponse.json(
        { ok: false, error: "Portrait must be PNG, JPG, JPEG, or WebP." },
        { status: 400 },
      );
    }

    const avatarId = `av_${crypto.randomBytes(5).toString("hex")}`;
    const ext = path.extname(photo.name).toLowerCase() || ".jpg";
    const photoFileName = `${avatarId}_front${ext}`;
    const photoPath = path.join(getUploadsDir(), photoFileName);
    fs.writeFileSync(photoPath, Buffer.from(await photo.arrayBuffer()));

    // Save optional multi-angle reference photos securely on disk
    const extraPhotoFileNames: string[] = [];
    const extras = fd.getAll("extra_photos");
    for (let i = 0; i < extras.length; i++) {
      const f = extras[i];
      if (f instanceof File && f.size > 0 && ALLOWED_IMAGE_EXT.test(f.name)) {
        const exExt = path.extname(f.name).toLowerCase() || ".jpg";
        const fname = `${avatarId}_angle${i + 1}${exExt}`;
        fs.writeFileSync(path.join(getUploadsDir(), fname), Buffer.from(await f.arrayBuffer()));
        extraPhotoFileNames.push(fname);
      }
    }

    // Validate & cache face landmarks locally via YuNet
    const prep = await prepareLocalAvatar({ photoPath });
    if (!prep.ok) {
      return NextResponse.json(
        { ok: false, error: prep.error || "Failed to analyze portrait face." },
        { status: 500 },
      );
    }

    let sampleVideoUrl: string | undefined;
    if (generateSample) {
      const greeting = `Hi, I am ${name}, your personal digital avatar. Ready whenever you are.`;
      const sampleAudioName = `${avatarId}_sample_audio.${voiceId.startsWith("local_") ? "wav" : "mp3"}`;
      const sampleAudioPath = path.join(getUploadsDir(), sampleAudioName);
      let audioReady = false;

      if (voiceId.startsWith("local_")) {
        const clone = getLocalClone(voiceId);
        if (clone) {
          const voiceRef = path.join(getUploadsDir(), path.basename(clone.audioFileName));
          const embedPath = path.join(process.cwd(), "data", "local_embeds", `${voiceId}.npz`);
          const synth = await synthesizeLocalSpeech({
            text: greeting,
            voiceAudioPath: voiceRef,
            embedPath,
            outputPath: sampleAudioPath,
          });
          audioReady = synth.ok;
        }
      } else {
        const isIndic = /^(hi_|doi_|ur_|ks_)/.test(voiceId);
        const tts = await synthesizeDgxTts({
          input: greeting,
          voice: voiceId,
          backend: isIndic ? "indic" : undefined,
        });
        if (tts.ok && tts.audioBuffer) {
          fs.writeFileSync(sampleAudioPath, tts.audioBuffer);
          audioReady = true;
        }
      }

      if (audioReady) {
        const sampleVideoName = `${avatarId}_sample.mp4`;
        const sampleVideoPath = path.join(getUploadsDir(), sampleVideoName);
        const rendered = await renderLocalLipSync({
          photoPath,
          audioPath: sampleAudioPath,
          outputPath: sampleVideoPath,
          speed: speakingSpeed,
          hqEnhance,
        });
        if (rendered.ok) {
          sampleVideoUrl = `/api/uploads/${sampleVideoName}`;
        }
        if (fs.existsSync(sampleAudioPath)) fs.unlinkSync(sampleAudioPath);
      }
    }

    const avatar = saveAvatar({
      id: avatarId,
      name,
      photoFileName,
      extraPhotoFileNames,
      voiceId,
      voiceLabel,
      personalityPrompt,
      speakingSpeed,
      faceDetected: prep.faceDetected,
      landmarks: prep.landmarks,
      sampleVideoUrl,
      approved: true,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ ok: true, avatar, faceDetected: prep.faceDetected }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Avatar creation failed" },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      id?: string;
      name?: string;
      voiceId?: string;
      voiceLabel?: string;
      personalityPrompt?: string;
      speakingSpeed?: number;
      approved?: boolean;
      refreshLandmarks?: boolean;
    };
    const id = (body.id || "").trim();
    const existing = id ? getAvatar(id) : undefined;
    if (!existing) {
      return NextResponse.json({ ok: false, error: "Avatar not found" }, { status: 404 });
    }

    let nextLandmarks = existing.landmarks;
    let nextFaceDetected = existing.faceDetected;
    if (body.refreshLandmarks) {
      const photoPath = path.join(getUploadsDir(), path.basename(existing.photoFileName));
      if (fs.existsSync(photoPath)) {
        const prep = await prepareLocalAvatar({ photoPath });
        if (prep.ok) {
          nextFaceDetected = prep.faceDetected;
          nextLandmarks = prep.landmarks;
        }
      }
    }

    const updated = saveAvatar({
      ...existing,
      name: body.name?.trim() || existing.name,
      voiceId: body.voiceId?.trim() || existing.voiceId,
      voiceLabel: body.voiceLabel?.trim() || existing.voiceLabel,
      personalityPrompt: body.personalityPrompt?.trim() || existing.personalityPrompt,
      speakingSpeed:
        body.speakingSpeed !== undefined
          ? Math.max(0.75, Math.min(1.4, body.speakingSpeed))
          : existing.speakingSpeed,
      faceDetected: nextFaceDetected,
      landmarks: nextLandmarks,
      approved: body.approved ?? existing.approved,
    });

    return NextResponse.json({ ok: true, avatar: updated });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Update failed" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const id = (req.nextUrl.searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ ok: false, error: "?id= required" }, { status: 400 });
  }
  const ok = deleteAvatar(id);
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}
