import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { getUploadsDir } from "./db";
import { synthesizeDgxTts } from "./dgx";
import { renderLocalLipSync, synthesizeLocalSpeech } from "./local-engine";
import { getLocalClone } from "./local-voices";
import type { AvatarProfile } from "./types";

const execFileAsync = promisify(execFile);

async function synthesizeWindowsLocalVoice(params: {
  text: string;
  voiceId: string;
  speed: number;
  outputPath: string;
}): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const started = Date.now();
  const winVoiceName =
    params.voiceId === "local_win_david" ? "Microsoft David Desktop" : "Microsoft Zira Desktop";
  const rate = Math.max(-4, Math.min(5, Math.round((params.speed - 1.0) * 8)));
  const b64Text = Buffer.from(params.text, "utf8").toString("base64");
  const safeOut = params.outputPath.replace(/'/g, "''");

  const psScript = [
    "Add-Type -AssemblyName System.Speech;",
    "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;",
    `try { $s.SelectVoice('${winVoiceName}') } catch {};`,
    `$s.Rate = ${rate};`,
    `$s.SetOutputToWaveFile('${safeOut}');`,
    `$txt = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64Text}'));`,
    "$s.Speak($txt);",
    "$s.Dispose();",
  ].join(" ");

  try {
    await execFileAsync(
      "powershell",
      ["-NoProfile", "-NonInteractive", "-Command", psScript],
      { timeout: 15000, windowsHide: true },
    );
    return { ok: fs.existsSync(params.outputPath), latencyMs: Date.now() - started };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "Windows local speech synthesis failed",
    };
  }
}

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
  const voiceId = params.avatar.voiceId || "local_win_zira";
  const isWinFastVoice = voiceId === "local_win_zira" || voiceId === "local_win_david";
  const isLocalVoice = voiceId.startsWith("local_");
  const audioExt = isLocalVoice ? "wav" : "mp3";
  const audioFileName = `av_audio_${Date.now()}_${crypto.randomBytes(3).toString("hex")}.${audioExt}`;
  const audioPath = path.join(uploadsDir, audioFileName);

  let ttsLatencyMs = 0;

  if (isWinFastVoice) {
    const synth = await synthesizeWindowsLocalVoice({
      text: cleanText,
      voiceId,
      speed: params.speedOverride ?? params.avatar.speakingSpeed ?? 1.0,
      outputPath: audioPath,
    });
    ttsLatencyMs = synth.latencyMs;
    if (!synth.ok) {
      return { ok: false, error: synth.error || "Fast laptop voice synthesis failed.", ttsLatencyMs };
    }
  } else if (isLocalVoice) {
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
