"use client";

import { useRef, useState } from "react";
import {
  Check,
  Copy,
  Globe,
  Lock,
  Mic,
  Play,
  RefreshCw,
  Square,
  Trash2,
  Upload,
  UserCheck,
  Volume2,
} from "lucide-react";
import type {
  DgxVoiceClone,
  DgxVoiceCloneLimits,
  DgxVoicePreset,
  VoiceAvatarProfile,
} from "@/lib/types";

interface ProfilesTabProps {
  profiles: VoiceAvatarProfile[];
  dgxClones: DgxVoiceClone[];
  dgxLimits?: DgxVoiceCloneLimits;
  dgxPresets: DgxVoicePreset[];
  onChanged: () => void;
  onClonesChanged: () => void;
}

const QWEN_LANGUAGES = [
  "english",
  "chinese",
  "french",
  "german",
  "italian",
  "japanese",
  "korean",
  "portuguese",
  "russian",
  "spanish",
] as const;

export default function ProfilesTab({
  profiles,
  dgxClones,
  dgxLimits,
  dgxPresets,
  onChanged,
  onClonesChanged,
}: ProfilesTabProps) {
  // --- DGX Voice Cloning Studio (1:1 Qwen3-TTS mirror) ---
  const [cloneName, setCloneName] = useState("");
  const [cloneLanguage, setCloneLanguage] = useState<string>("english");
  const [cloneTranscript, setCloneTranscript] = useState("");
  const [cloneConsent, setCloneConsent] = useState(false);
  const [cloneFile, setCloneFile] = useState<File | null>(null);
  const [cloneRecording, setCloneRecording] = useState(false);
  const [cloneSubmitting, setCloneSubmitting] = useState(false);
  const [cloneError, setCloneError] = useState("");
  const [cloneSuccess, setCloneSuccess] = useState("");
  const [copiedId, setCopiedId] = useState("");

  // Preview / TTS Sandbox state
  const [ttsVoice, setTtsVoice] = useState<string>("hf_beta");
  const [ttsInput, setTtsInput] = useState(
    "Hello, welcome to EchoSelf AI running live on MIET Jammu DGX infrastructure.",
  );
  const [ttsLoading, setTtsLoading] = useState(false);
  const [previewAudioUrl, setPreviewAudioUrl] = useState("");
  const [previewFileName, setPreviewFileName] = useState("");
  const [ttsStats, setTtsStats] = useState<{ latencyMs: number; bytes: number; voice: string } | null>(
    null,
  );
  const [sttLoading, setSttLoading] = useState(false);
  const [sttResult, setSttResult] = useState<{ text: string; latencyMs: number } | null>(null);
  const [previewError, setPreviewError] = useState("");

  const cloneRecRef = useRef<MediaRecorder | null>(null);
  const cloneChunksRef = useRef<Blob[]>([]);

  // --- Local WAV + Avatar Profile state ---
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("en");
  const [referenceText, setReferenceText] = useState("");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const startMic = async (
    setRec: (v: boolean) => void,
    recRef: React.MutableRefObject<MediaRecorder | null>,
    chunks: React.MutableRefObject<Blob[]>,
    onFile: (f: File) => void,
    onErr: (msg: string) => void,
  ) => {
    onErr("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunks.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunks.current, { type: "audio/webm" });
        onFile(new File([blob], `mic_recording_${Date.now()}.webm`, { type: "audio/webm" }));
        stream.getTracks().forEach((t) => t.stop());
      };
      rec.start();
      recRef.current = rec;
      setRec(true);
    } catch {
      onErr("Microphone permission denied or unavailable.");
    }
  };

  const handleCloneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloneError("");
    setCloneSuccess("");

    if (!cloneName.trim()) {
      setCloneError("Voice name is required (max 60 characters).");
      return;
    }
    if (!cloneFile) {
      setCloneError("Please record or upload an audio file (3-30s, max 10 MB).");
      return;
    }
    if (!cloneConsent) {
      setCloneError("Consent confirmation is required before cloning a voice.");
      return;
    }

    setCloneSubmitting(true);
    try {
      const fd = new FormData();
      fd.set("audio_file", cloneFile);
      fd.set("name", cloneName.trim());
      fd.set("consent", "true");
      fd.set("language", cloneLanguage);
      if (cloneTranscript.trim()) {
        fd.set("transcript", cloneTranscript.trim());
      }

      const res = await fetch("/api/voice/clones", { method: "POST", body: fd });
      const json = (await res.json()) as {
        success?: boolean;
        message?: string;
        latencyMs?: number;
        data?: DgxVoiceClone;
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.message || `HTTP ${res.status}`);
      }

      setCloneSuccess(
        `Created ${json.data.voice_id} (${json.data.mode || "full"}, ${json.data.duration_secs}s) in ${json.latencyMs} ms`,
      );
      setCloneName("");
      setCloneTranscript("");
      setCloneFile(null);
      setCloneConsent(false);
      setTtsVoice(json.data.voice_id);
      onClonesChanged();
    } catch (err) {
      setCloneError(err instanceof Error ? err.message : "Failed to create voice avatar");
    } finally {
      setCloneSubmitting(false);
    }
  };

  const handleToggleShare = async (voice: DgxVoiceClone) => {
    const res = await fetch("/api/voice/clones", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ voiceId: voice.voice_id, shared: !voice.shared }),
    });
    if (res.ok) onClonesChanged();
  };

  const handleDeleteClone = async (voiceId: string) => {
    const res = await fetch(`/api/voice/clones?id=${encodeURIComponent(voiceId)}`, {
      method: "DELETE",
    });
    if (res.ok) onClonesChanged();
  };

  const handleCopyId = async (id: string) => {
    await navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(""), 1500);
  };

  const handleSynthesizePreview = async (voiceOverride?: string, textOverride?: string) => {
    const voice = voiceOverride || ttsVoice;
    const input = (textOverride || ttsInput).trim();
    if (!input) return;
    if (voiceOverride) setTtsVoice(voiceOverride);

    setTtsLoading(true);
    setPreviewError("");
    setSttResult(null);
    try {
      const res = await fetch("/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input, voice }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        message?: string;
        audioUrl?: string;
        fileName?: string;
        bytes?: number;
        latencyMs?: number;
      };
      if (!res.ok || !json.success || !json.audioUrl) {
        throw new Error(json.message || "TTS failed");
      }
      setPreviewAudioUrl(json.audioUrl);
      setPreviewFileName(json.fileName || "");
      setTtsStats({
        latencyMs: json.latencyMs ?? 0,
        bytes: json.bytes ?? 0,
        voice,
      });
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : "TTS error");
    } finally {
      setTtsLoading(false);
    }
  };

  const handleVerifyStt = async () => {
    if (!previewFileName) return;
    setSttLoading(true);
    setPreviewError("");
    try {
      const isIndic = /^(hi_|doi_|ur_|ks_)/.test(ttsStats?.voice || ttsVoice);
      const lang = ttsStats?.voice?.startsWith("hi_")
        ? "hi"
        : ttsStats?.voice?.startsWith("doi_")
          ? "doi"
          : ttsStats?.voice?.startsWith("ur_")
            ? "ur"
            : ttsStats?.voice?.startsWith("ks_")
              ? "ks"
              : undefined;
      const res = await fetch("/api/voice/stt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: previewFileName,
          backend: isIndic ? "indic" : "whisper",
          language: lang,
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        message?: string;
        text?: string;
        latencyMs?: number;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.message || "STT failed");
      }
      setSttResult({ text: json.text || "", latencyMs: json.latencyMs ?? 0 });
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : "STT verification error");
    } finally {
      setSttLoading(false);
    }
  };

  const handleLocalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Profile name is required.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("name", name.trim());
      fd.set("language", language);
      fd.set("referenceText", referenceText.trim());
      if (audioFile) fd.set("audio", audioFile);
      if (avatarFile) fd.set("avatar", avatarFile);

      const res = await fetch("/api/profiles", { method: "POST", body: fd });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to save profile");

      setName("");
      setReferenceText("");
      setAudioFile(null);
      setAvatarFile(null);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteLocal = async (id: string) => {
    await fetch(`/api/profiles?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    onChanged();
  };

  const ownedClones = dgxClones.filter((v) => v.is_owner);
  const maxClones = dgxLimits?.max_voices_per_owner ?? 5;

  return (
    <div className="space-y-8">
      {/* SECTION 1: 1:1 DGX Voice Cloning Studio (Qwen3-TTS) */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleCloneSubmit}
          className="space-y-4 rounded-xl border border-violet-500/30 bg-slate-900/80 p-5 lg:col-span-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Mic className="h-4 w-4 text-violet-400" />
              DGX Voice Cloning Studio (Qwen3-TTS)
            </h2>
            <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-medium text-violet-300">
              {ownedClones.length} / {maxClones} Private Slots
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Replicates <code>POST /gateway/voice/clones</code>. Upload 3–30s clear single-speaker
            audio (8–15s best, max 10 MB) to mint a <code>vc_...</code> voice ID. Speaks English + 9
            languages (not Hindi).
          </p>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Voice name (max 60)
              </label>
              <input
                value={cloneName}
                maxLength={60}
                onChange={(e) => setCloneName(e.target.value)}
                placeholder="e.g., Interviewer - Priya"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Language</label>
              <select
                value={cloneLanguage}
                onChange={(e) => setCloneLanguage(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm capitalize text-slate-100"
              >
                {QWEN_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Recording (3–30s, max 10 MB · wav/mp3/webm/m4a)
              </span>
              {!cloneRecording ? (
                <button
                  type="button"
                  onClick={() =>
                    startMic(
                      setCloneRecording,
                      cloneRecRef,
                      cloneChunksRef,
                      setCloneFile,
                      setCloneError,
                    )
                  }
                  className="flex items-center gap-1 rounded bg-rose-600/20 px-2 py-1 text-xs text-rose-300 hover:bg-rose-600/30"
                >
                  <Mic className="h-3 w-3" /> Record Mic
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    cloneRecRef.current?.stop();
                    setCloneRecording(false);
                  }}
                  className="flex items-center gap-1 rounded bg-rose-600 px-2 py-1 text-xs text-white"
                >
                  <Square className="h-3 w-3" /> Stop
                </button>
              )}
            </div>
            <input
              type="file"
              accept=".wav,.mp3,.m4a,.ogg,.webm,.flac,.opus,.aac,audio/*"
              onChange={(e) => setCloneFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-400 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2 file:py-1 file:text-xs file:text-slate-200"
            />
            {cloneFile && (
              <p className="text-[11px] text-emerald-400">
                Ready: {cloneFile.name} ({(cloneFile.size / 1024).toFixed(1)} KB)
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Transcript (optional, up to 600 chars — auto-transcribed via Whisper if omitted)
            </label>
            <textarea
              rows={2}
              maxLength={600}
              value={cloneTranscript}
              onChange={(e) => setCloneTranscript(e.target.value)}
              placeholder="Optional exact words spoken in the recording..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            />
          </div>

          <label className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/50 p-2.5 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={cloneConsent}
              onChange={(e) => setCloneConsent(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-950"
            />
            <span>
              I confirm the speaker agreed to have their voice cloned, and I am not cloning a public
              figure or anyone without permission. (<code>consent=&quot;true&quot;</code>)
            </span>
          </label>

          {cloneError && <p className="text-xs text-rose-400">{cloneError}</p>}
          {cloneSuccess && <p className="text-xs text-emerald-400">{cloneSuccess}</p>}

          <button
            type="submit"
            disabled={cloneSubmitting || ownedClones.length >= maxClones}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            {cloneSubmitting
              ? "Cloning on DGX (Qwen3-TTS)..."
              : ownedClones.length >= maxClones
                ? "5 / 5 Voice Limit Reached (Delete one first)"
                : "Create voice avatar"}
          </button>
        </form>

        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                Your voice avatars ({ownedClones.length} / {maxClones}) &amp; Shared DGX Voices
              </h3>
              <button
                type="button"
                onClick={onClonesChanged}
                className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
              >
                <RefreshCw className="h-3 w-3" /> Refresh
              </button>
            </div>

            {ttsLoading && (
              <div className="mb-3 rounded-lg border border-blue-500/30 bg-blue-950/30 px-3 py-2 text-xs text-blue-200">
                Synthesizing preview audio for <code>{ttsVoice}</code> on DGX...
              </div>
            )}
            {previewError && (
              <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-300">
                TTS Preview Error: {previewError}
              </div>
            )}

            {dgxClones.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                No DGX cloned voices loaded (check DGX connection or time &lt; 18:00 IST).
              </p>
            ) : (
              <div className="space-y-2.5">
                {dgxClones.map((v) => (
                  <div
                    key={v.voice_id}
                    className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white">{v.name}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] capitalize text-slate-300">
                          {v.language} · {v.duration_secs ?? "?"}s
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] ${
                            v.mode === "timbre-only"
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          mode: {v.mode || "full"}
                        </span>
                        {v.shared && (
                          <span className="flex items-center gap-1 rounded bg-blue-500/15 px-1.5 py-0.5 text-[11px] text-blue-300">
                            <Globe className="h-3 w-3" />
                            {v.is_owner ? "Shared by you" : "Shared"}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSynthesizePreview(v.voice_id)}
                          disabled={ttsLoading}
                          className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-emerald-300 hover:bg-slate-700"
                        >
                          <Play className="h-3 w-3" /> Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyId(v.voice_id)}
                          className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-[11px] text-slate-300 hover:bg-slate-700"
                        >
                          {copiedId === v.voice_id ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {v.voice_id}
                        </button>
                        {v.is_owner && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleShare(v)}
                              className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
                            >
                              {v.shared ? <Lock className="h-3 w-3" /> : <Globe className="h-3 w-3" />}
                              {v.shared ? "Stop sharing" : "Share"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteClone(v.voice_id)}
                              className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                              title="Delete clone permanently"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {v.transcript && (
                      <p className="mt-1.5 text-[11px] text-slate-400">
                        <span className="text-slate-500">[{v.transcript_source || "transcript"}]</span>{" "}
                        &ldquo;{v.transcript}&rdquo;
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick DGX TTS + STT Latency Tester */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white">
              <Volume2 className="h-4 w-4 text-emerald-400" />
              DGX TTS &amp; STT Latency Sandbox (Cloned / Kokoro / Indic)
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={ttsVoice}
                onChange={(e) => setTtsVoice(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
              >
                {dgxClones.map((c) => (
                  <option key={c.voice_id} value={c.voice_id}>
                    Clone: {c.name} ({c.voice_id})
                  </option>
                ))}
                {dgxPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.backend.toUpperCase()}: {p.label || p.name || p.id} ({p.id})
                  </option>
                ))}
              </select>
              <input
                value={ttsInput}
                maxLength={1500}
                onChange={(e) => setTtsInput(e.target.value)}
                placeholder="Text to speak (max 1500 chars)..."
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 sm:col-span-2"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={ttsLoading}
                onClick={() => handleSynthesizePreview()}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {ttsLoading ? "Synthesizing on DGX..." : "Synthesize Speech (/voice/tts)"}
              </button>
              {previewFileName && (
                <button
                  type="button"
                  disabled={sttLoading}
                  onClick={handleVerifyStt}
                  className="rounded-lg border border-cyan-500/40 bg-cyan-950/40 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-900/50 disabled:opacity-50"
                >
                  {sttLoading ? "Transcribing..." : "Verify with DGX STT (/voice/stt)"}
                </button>
              )}
              {ttsStats && (
                <span className="text-[11px] text-slate-300">
                  Generated in <strong>{ttsStats.latencyMs} ms</strong> ({Math.round(ttsStats.bytes / 1024)} KB)
                </span>
              )}
            </div>
            {previewError && <p className="mt-2 text-xs text-rose-400">{previewError}</p>}
            {previewAudioUrl && (
              <audio controls src={previewAudioUrl} className="mt-3 h-8 w-full" />
            )}
            {sttResult && (
              <div className="mt-2 rounded border border-slate-800 bg-slate-950 p-2 text-xs text-slate-300">
                <strong className="text-cyan-400">STT ({sttResult.latencyMs} ms):</strong> &ldquo;
                {sttResult.text}&rdquo;
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 2: Local Acoustic WAV & Avatar Profile Manager */}
      <section className="grid grid-cols-1 gap-6 border-t border-slate-800 pt-6 lg:grid-cols-12">
        <form
          onSubmit={handleLocalSubmit}
          className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-5"
        >
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <UserCheck className="h-4 w-4 text-emerald-400" />
            Local Acoustic &amp; Avatar Reference Profile
          </h2>
          <p className="text-xs text-slate-400">
            Computes RMS, peak dB &amp; noise-floor DSP preset from local <code>.wav</code> files and
            stores avatar portraits for Vision analysis.
          </p>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">Profile Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Raghu Presenter"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-slate-100"
              >
                <option value="en">English</option>
                <option value="hi">Hindi</option>
                <option value="es">Spanish</option>
                <option value="ja">Japanese</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Exact Reference Transcript
            </label>
            <textarea
              rows={2}
              value={referenceText}
              onChange={(e) => setReferenceText(e.target.value)}
              placeholder="Word-for-word transcript of the uploaded WAV sample..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            />
          </div>

          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Voice Sample (WAV recommended for acoustic analysis)
              </span>
              {!recording ? (
                <button
                  type="button"
                  onClick={() =>
                    startMic(setRecording, recorderRef, chunksRef, setAudioFile, setError)
                  }
                  className="flex items-center gap-1 rounded bg-rose-600/20 px-2 py-1 text-xs text-rose-300 hover:bg-rose-600/30"
                >
                  <Mic className="h-3 w-3" /> Record
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    recorderRef.current?.stop();
                    setRecording(false);
                  }}
                  className="flex items-center gap-1 rounded bg-rose-600 px-2 py-1 text-xs text-white"
                >
                  <Square className="h-3 w-3" /> Stop
                </button>
              )}
            </div>
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-400 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2 file:py-1 file:text-xs file:text-slate-200"
            />
            {audioFile && <p className="text-[11px] text-emerald-400">Selected: {audioFile.name}</p>}
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Avatar Reference Image or 10–15s MP4 Video
            </label>
            <input
              type="file"
              accept="image/*,video/mp4"
              onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-400 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2 file:py-1 file:text-xs file:text-slate-200"
            />
            {avatarFile && (
              <p className="mt-1 text-[11px] text-blue-400">Selected: {avatarFile.name}</p>
            )}
          </div>

          {error && <p className="text-xs text-rose-400">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            {submitting ? "Analyzing & Saving..." : "Save & Analyze Profile"}
          </button>
        </form>

        <div className="space-y-3 lg:col-span-7">
          {profiles.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
              No local WAV/Avatar profiles saved yet. Upload a PCM <code>.wav</code> sample to run
              automatic room-noise &amp; DSP matching analysis.
            </div>
          ) : (
            profiles.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {p.avatarFileName && !p.avatarFileName.endsWith(".mp4") && (
                      <img
                        src={`/api/uploads/${p.avatarFileName}`}
                        alt={p.name}
                        className="h-12 w-12 rounded-lg border border-slate-700 object-cover"
                      />
                    )}
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        {p.name}{" "}
                        <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                          {p.language}
                        </span>
                      </h3>
                      {p.referenceText && (
                        <p className="mt-1 text-xs text-slate-400">&ldquo;{p.referenceText}&rdquo;</p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteLocal(p.id)}
                    className="rounded p-1.5 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {p.audioFileName && (
                  <audio
                    controls
                    src={`/api/uploads/${p.audioFileName}`}
                    className="mt-3 h-8 w-full"
                  />
                )}

                {p.wavAnalysis && (
                  <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
                    <div className="font-semibold text-emerald-400">
                      Server-Side Acoustic Analysis
                    </div>
                    <p className="mt-1 text-slate-300">{p.wavAnalysis.recommendedDsp.summary}</p>
                    {p.wavAnalysis.isWav && (
                      <div className="mt-2 grid grid-cols-4 gap-2 text-[11px] text-slate-400">
                        <span>Duration: {p.wavAnalysis.durationSec}s</span>
                        <span>Rate: {p.wavAnalysis.sampleRate} Hz</span>
                        <span>RMS: {p.wavAnalysis.rmsDb} dB</span>
                        <span>Noise: {p.wavAnalysis.estimatedNoiseFloorDb} dB</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
