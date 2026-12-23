import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { getUploadsDir } from "./db";
import { isPreset } from "./avatar-presets";
import { synthesizeDgxTts } from "./dgx";
import { renderLocalLipSync, synthesizeLocalSpeech } from "./local-engine";
import { getLocalClone } from "./local-voices";
import { estimateSpeech } from "./speech-motion";
import type { AvatarProfile, SpeechCue } from "./types";

const execFileAsync = promisify(execFile);

// A process exit code or WAV header alone does not guarantee audible speech.
export function playableWave(file: string): boolean {
  try {
    const data = fs.readFileSync(/*turbopackIgnore: true*/ file);
    if (data.toString("ascii", 0, 4) !== "RIFF" || data.toString("ascii", 8, 12) !== "WAVE") return false;
    for (let i = 12; i + 8 <= data.length;) {
      const size = data.readUInt32LE(i + 4);
      if (i + 8 + size > data.length) return false;
      if (data.toString("ascii", i, i + 4) === "data") {
        for (let j = i + 8; j + 1 < i + 8 + size; j += 2) {
          if (Math.abs(data.readInt16LE(j)) > 48) return true;
        }
        return false;
      }
      i += 8 + size + (size % 2);
    }
  } catch { return false; }
  return false;
}

async function synthesizeWindowsLocalVoice(params: {
  text: string;
  voiceId: string;
  speed: number;
  outputPath: string;
  timeoutMs?: number;
}): Promise<{ ok: boolean; latencyMs: number; speechCues?: SpeechCue[]; error?: string }> {
  const started = Date.now();
  const winVoiceName =
    params.voiceId === "local_win_david" ? "Microsoft David Desktop" : "Microsoft Zira Desktop";
  const rate = Math.max(-4, Math.min(5, Math.round((params.speed - 1.0) * 8)));
  const b64Text = Buffer.from(params.text, "utf8").toString("base64");
  const safeOut = params.outputPath.replace(/'/g, "''");

  const psScript = [
    "$ErrorActionPreference = 'Stop';",
    "Add-Type -AssemblyName System.Speech;",
    "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;",
    `try { $s.SelectVoice('${winVoiceName}') } catch {};`,
    `$s.Rate = ${rate};`,
    `$s.SetOutputToWaveFile('${safeOut}');`,
    `$txt = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64Text}'));`,
    // Queue native speech events in this same process. No second synthesis pass.
    "try { Register-ObjectEvent -InputObject $s -EventName VisemeReached -SourceIdentifier lip -ErrorAction Stop | Out-Null } catch {};",
    "try { $s.Speak($txt) } finally { Unregister-Event -SourceIdentifier lip -ErrorAction SilentlyContinue; $s.Dispose() };",
    "foreach ($ev in @(Get-Event -SourceIdentifier lip -ErrorAction SilentlyContinue)) {",
    "$v = $ev.SourceEventArgs;",
    "Write-Output ('{0},{1},{2}' -f [int]$v.AudioPosition.TotalMilliseconds, [int]$v.Duration.TotalMilliseconds, [int]$v.Viseme);",
    "};",
    "exit 0;",
  ].join(" ");

  try {
    // PowerShell 7 can use the newer speech runtime when desktop SAPI fails.
    const args = ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(psScript, "utf16le").toString("base64")];
    const run = (shell: string) => execFileAsync(shell, args, {
      timeout: Math.max(1, (params.timeoutMs ?? 15000) - (Date.now() - started)), windowsHide: true,
    });
    const { stdout } = await (process.platform === "win32"
      ? run("powershell").catch(() => run("pwsh"))
      : run("pwsh").catch(() => run("powershell")));
    const speechCues: SpeechCue[] = [];
    for (const row of stdout.split(/\r?\n/)) {
      if (!/^\d+,\d+,\d+$/.test(row)) continue;
      const [start, duration, id] = row.split(",").map(Number);
      if (duration > 0 && id <= 21) speechCues.push([start, duration, id]);
    }
    speechCues.sort((a, b) => a[0] - b[0]);
    return { ok: playableWave(params.outputPath), latencyMs: Date.now() - started,
      speechCues: speechCues.some((cue) => cue[2] !== 0) ? speechCues : undefined };
  } catch {
    // A timing-event error can occur after the WAV was successfully finalized.
    return { ok: playableWave(params.outputPath), latencyMs: Date.now() - started };
  }
}

export async function synthesizeAvatarSpeechAndVideo(params: {
  avatar: AvatarProfile;
  text: string;
  speedOverride?: number;
  renderVideo?: boolean;
  hqEnhance?: boolean;
  cloudVoice?: boolean;
  voiceTimeoutMs?: number;
}): Promise<{
  ok: boolean;
  audioUrl?: string;
  speechCues?: SpeechCue[];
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
  const voiceId = params.cloudVoice
    ? (params.avatar.id === "preset_kabir" ? "am_michael" : "af_heart")
    : params.avatar.voiceId || "local_win_zira";
  const isWinFastVoice = voiceId === "local_win_zira" || voiceId === "local_win_david";
  const isLocalVoice = voiceId.startsWith("local_");
  const audioExt = isLocalVoice ? "wav" : "mp3";
  const audioFileName = `av_audio_${Date.now()}_${crypto.randomBytes(3).toString("hex")}.${audioExt}`;
  const audioPath = path.join(uploadsDir, audioFileName);

  let ttsLatencyMs = 0;
  let speechCues: SpeechCue[] | undefined;

  if (isWinFastVoice) {
    const synth = await synthesizeWindowsLocalVoice({
      text: cleanText,
      voiceId,
      speed: params.speedOverride ?? params.avatar.speakingSpeed ?? 1.0,
      outputPath: audioPath,
      timeoutMs: params.voiceTimeoutMs,
    });
    ttsLatencyMs = synth.latencyMs;
    speechCues = synth.speechCues;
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
    speechCues = estimateSpeech(cleanText);
  } else {
    const isIndic = /^(hi_|doi_|ur_|ks_)/.test(voiceId);
    const tts = await synthesizeDgxTts({
      input: cleanText,
      voice: voiceId,
      backend: isIndic ? "indic" : undefined,
      timeoutMs: params.voiceTimeoutMs ?? (params.cloudVoice ? 10000 : 95000),
    });
    ttsLatencyMs = tts.latencyMs;
    if (!tts.ok || !tts.audioBuffer) {
      return { ok: false, error: tts.error || "Cloud TTS failed.", ttsLatencyMs };
    }
    fs.writeFileSync(audioPath, tts.audioBuffer);
  }

  const audioUrl = `/api/uploads/${audioFileName}`;
  if (params.renderVideo === false) {
    return { ok: true, audioUrl, speechCues, ttsLatencyMs };
  }

  const photoDir = isPreset(params.avatar.id) ? path.join(process.cwd(), "public", "avatars") : uploadsDir;
  const photoPath = path.join(photoDir, path.basename(params.avatar.photoFileName));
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
    speechCues,
    ttsLatencyMs,
    lipSyncLatencyMs: lipSync.latencyMs,
    durationSecs: lipSync.durationSecs,
  };
}
