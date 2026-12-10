import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getUploadsDir } from "./db";
import { synthesizeDgxTts } from "./dgx";
import { renderLocalLipSync, synthesizeLocalSpeech } from "./local-engine";
import { getLocalClone } from "./local-voices";
import type { AvatarProfile } from "./types";

export async function synthesizeAvatarSpeechAndVideo(params: {
  avatar: AvatarProfile;
  text: string;
  speedOverride?: number;
  renderVideo?: boolean;
  hqEnhance?: boolean;
}): Promise<{
  ok: boolean;
  audioUrl?: string;
  videoUrl?: string;
  ttsLatencyMs?: number;
  lipSyncLatencyMs?: number;
  durationSecs?: number;
  error?: string;
}> {
  const cleanText = params.text.trim().slice(0, 1500);
  if (!cleanText) {
    return { ok: false, error: "Spoken text cannot be empty." };
  }

  const uploadsDir = getUploadsDir();
  const voiceId = params.avatar.voiceId || "hf_beta";
  const isLocalVoice = voiceId.startsWith("local_");
  const audioExt = isLocalVoice ? "wav" : "mp3";
  const audioFileName = `av_audio_${Date.now()}_${crypto.randomBytes(3).toString("hex")}.${audioExt}`;
  const audioPath = path.join(uploadsDir, audioFileName);

  let ttsLatencyMs = 0;

  if (isLocalVoice) {
    const clone = getLocalClone(voiceId);
    if (!clone) {
      return { ok: false, error: `Private laptop voice "${voiceId}" not found.` };
    }
    const voiceAudioPath = path.join(uploadsDir, path.basename(clone.audioFileName));
    const embedPath = path.join(process.cwd(), "data", "local_embeds", `${path.basename(voiceId)}.npz`);
    const synth = await synthesizeLocalSpeech({
      text: cleanText,
      voiceAudioPath,
      embedPath,
      outputPath: audioPath,
    });
    if (!synth.ok) {
      return { ok: false, error: synth.error || "Local voice synthesis failed." };
    }
    ttsLatencyMs = synth.latencyMs ?? 0;
  } else {
    const isIndic = /^(hi_|doi_|ur_|ks_)/.test(voiceId);
    const tts = await synthesizeDgxTts({
      input: cleanText,
      voice: voiceId,
      backend: isIndic ? "indic" : undefined,
      timeoutMs: 95000,
    });
    ttsLatencyMs = tts.latencyMs;
    if (!tts.ok || !tts.audioBuffer) {
      return { ok: false, error: tts.error || "Cloud TTS failed.", ttsLatencyMs };
    }
    fs.writeFileSync(audioPath, tts.audioBuffer);
  }

  const audioUrl = `/api/uploads/${audioFileName}`;
  if (params.renderVideo === false) {
    return { ok: true, audioUrl, ttsLatencyMs };
  }

  const photoPath = path.join(uploadsDir, path.basename(params.avatar.photoFileName));
  if (!fs.existsSync(/*turbopackIgnore: true*/ photoPath)) {
    return {
      ok: false,
      audioUrl,
      ttsLatencyMs,
      error: "Avatar portrait photograph is missing on disk.",
    };
  }

  const videoFileName = `av_video_${Date.now()}_${crypto.randomBytes(3).toString("hex")}.mp4`;
  const videoPath = path.join(uploadsDir, videoFileName);
  const speed = params.speedOverride ?? params.avatar.speakingSpeed ?? 1.0;

  const lipSync = await renderLocalLipSync({
    photoPath,
    audioPath,
    outputPath: videoPath,
    speed,
    hqEnhance: params.hqEnhance,
  });

  if (!lipSync.ok) {
    return {
      ok: false,
      audioUrl,
      ttsLatencyMs,
      error: lipSync.error || "Lip-sync rendering failed.",
    };
  }

  return {
    ok: true,
    audioUrl,
    videoUrl: `/api/uploads/${videoFileName}`,
    ttsLatencyMs,
    lipSyncLatencyMs: lipSync.latencyMs,
    durationSecs: lipSync.durationSecs,
  };
}
