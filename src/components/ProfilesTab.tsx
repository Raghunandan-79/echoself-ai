"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Globe,
  Lock,
  Mic,
  Play,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { ThinkingOrb } from "thinking-orbs";
import { GlassCard } from "./FlashlightCard";
import type {
  DgxVoiceClone,
  DgxVoiceCloneLimits,
  DgxVoicePreset,
  LocalVoiceClone,
  VoiceAvatarProfile,
} from "@/lib/types";

interface ProfilesTabProps {
  profiles: VoiceAvatarProfile[];
  localClones: LocalVoiceClone[];
  dgxClones: DgxVoiceClone[];
  dgxLimits?: DgxVoiceCloneLimits;
  dgxPresets: DgxVoicePreset[];
  onChanged: () => void;
  onLocalClonesChanged: () => void;
  onClonesChanged: () => void;
}

const AVATAR_GRADIENTS = [
  "from-emerald-400 to-teal-600",
  "from-sky-400 to-indigo-600",
  "from-violet-400 to-purple-600",
  "from-amber-400 to-orange-600",
  "from-rose-400 to-pink-600",
];

function formatTimer(sec: number) {
  const m = Math.floor(sec / 60)
    .toString()
    .padStart(2, "0");
  const s = (sec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

export default function ProfilesTab({
  profiles,
  localClones,
  dgxClones,
  dgxLimits,
  dgxPresets,
  onChanged,
  onLocalClonesChanged,
  onClonesChanged,
}: ProfilesTabProps) {
  // --- Private Laptop Voice Creator ---
  const [localName, setLocalName] = useState("");
  const [localLanguage, setLocalLanguage] = useState("english");
  const [localTranscript, setLocalTranscript] = useState("");
  const [showTranscriptBox, setShowTranscriptBox] = useState(false);
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [localRecording, setLocalRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const [localError, setLocalError] = useState("");
  const [localSuccess, setLocalSuccess] = useState("");
  const [copiedId, setCopiedId] = useState("");

  // --- Text-to-Speech Studio ---
  const [localTtsVoiceId, setLocalTtsVoiceId] = useState<string>("");
  const [localTtsText, setLocalTtsText] = useState(
    "Hey there! This is my personal AI voice, generated privately right on my own laptop.",
  );
  const [localTtsLoading, setLocalTtsLoading] = useState(false);
  const [localPreviewUrl, setLocalPreviewUrl] = useState("");
  const [localPreviewFile, setLocalPreviewFile] = useState("");
  const [localTtsStats, setLocalTtsStats] = useState<{
    durationSecs?: number;
    latencyMs: number;
  } | null>(null);
  const [localSttLoading, setLocalSttLoading] = useState(false);
  const [localSttText, setLocalSttText] = useState("");
  const [localPreviewErr, setLocalPreviewErr] = useState("");

  const localRecRef = useRef<MediaRecorder | null>(null);
  const localChunksRef = useRef<Blob[]>([]);

  // --- Advanced / Cloud Collapse ---
  const [showAdvancedDrawer, setShowAdvancedDrawer] = useState(false);
  const [dgxBusyId, setDgxBusyId] = useState("");
  const [dgxAudioUrl, setDgxAudioUrl] = useState("");
  const [dgxError, setDgxError] = useState("");
  const [presetVoice, setPresetVoice] = useState("hf_beta");
  const [presetText, setPresetText] = useState("Hello! Testing a standard cloud studio voice.");

  // Room Acoustic Profiler
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("en");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!localRecording) {
      setRecordSecs(0);
      return;
    }
    const timer = setInterval(() => setRecordSecs((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [localRecording]);

  const startMic = async () => {
    setLocalError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      localChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) localChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(localChunksRef.current, { type: "audio/webm" });
        setLocalFile(new File([blob], `voice_recording_${Date.now()}.webm`, { type: "audio/webm" }));
        stream.getTracks().forEach((t) => t.stop());
      };
      rec.start();
      localRecRef.current = rec;
      setLocalRecording(true);
    } catch {
      setLocalError("Please allow microphone access in your browser to record.");
    }
  };

  const stopMic = () => {
    localRecRef.current?.stop();
    setLocalRecording(false);
  };

  const handleCopyId = async (id: string) => {
    await navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(""), 1500);
  };

  const handleLocalCloneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError("");
    setLocalSuccess("");
    if (!localName.trim()) {
      setLocalError("Give your voice a name first.");
      return;
    }
    if (!localFile) {
      setLocalError("Record your voice or upload an audio clip first.");
      return;
    }

    setLocalSubmitting(true);
    try {
      const fd = new FormData();
      fd.set("audio_file", localFile);
      fd.set("name", localName.trim());
      fd.set("language", localLanguage);
      if (localTranscript.trim()) fd.set("transcript", localTranscript.trim());

      const res = await fetch("/api/local-voice/clones", { method: "POST", body: fd });
      const json = (await res.json()) as {
        success?: boolean;
        message?: string;
        data?: LocalVoiceClone;
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.message || "Could not create voice");
      }

      setLocalSuccess(`"${json.data.name}" is ready to use privately on your laptop.`);
      setLocalName("");
      setLocalTranscript("");
      setLocalFile(null);
      setLocalTtsVoiceId(json.data.voice_id);
      onLocalClonesChanged();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Could not save voice");
    } finally {
      setLocalSubmitting(false);
    }
  };

  const handleDeleteLocalClone = async (voiceId: string) => {
    const res = await fetch(`/api/local-voice/clones?id=${encodeURIComponent(voiceId)}`, {
      method: "DELETE",
    });
    if (res.ok) onLocalClonesChanged();
  };

  const handleLocalTts = async (overrideId?: string) => {
    const voiceId = overrideId || localTtsVoiceId || localClones[0]?.voice_id;
    const input = localTtsText.trim();
    if (!voiceId) {
      setLocalPreviewErr("Add a voice on the left first.");
      return;
    }
    if (!input) return;
    if (overrideId) setLocalTtsVoiceId(overrideId);

    setLocalTtsLoading(true);
    setLocalPreviewErr("");
    setLocalSttText("");
    try {
      const res = await fetch("/api/local-voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input, voiceId }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        message?: string;
        audioUrl?: string;
        fileName?: string;
        durationSecs?: number;
        latencyMs?: number;
      };
      if (!res.ok || !json.success || !json.audioUrl) {
        throw new Error(json.message || "Could not generate speech");
      }
      setLocalPreviewUrl(json.audioUrl);
      setLocalPreviewFile(json.fileName || "");
      setLocalTtsStats({ durationSecs: json.durationSecs, latencyMs: json.latencyMs ?? 0 });
    } catch (err) {
      setLocalPreviewErr(err instanceof Error ? err.message : "Speech generation failed");
    } finally {
      setLocalTtsLoading(false);
    }
  };

  const handleLocalStt = async () => {
    if (!localPreviewFile) return;
    setLocalSttLoading(true);
    try {
      const res = await fetch("/api/local-voice/stt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: localPreviewFile }),
      });
      const json = (await res.json()) as { success?: boolean; text?: string };
      if (res.ok && json.success) setLocalSttText(json.text || "");
    } finally {
      setLocalSttLoading(false);
    }
  };

  // --- Cloud Cleanup / Optional Actions ---
  const handleDeleteDgx = async (voiceId: string) => {
    setDgxBusyId(voiceId);
    try {
      const res = await fetch(`/api/voice/clones?id=${encodeURIComponent(voiceId)}`, {
        method: "DELETE",
      });
      if (res.ok) onClonesChanged();
    } finally {
      setDgxBusyId("");
    }
  };

  const handleToggleDgxShare = async (voice: DgxVoiceClone) => {
    setDgxBusyId(voice.voice_id);
    try {
      const res = await fetch("/api/voice/clones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voiceId: voice.voice_id, shared: !voice.shared }),
      });
      if (res.ok) onClonesChanged();
    } finally {
      setDgxBusyId("");
    }
  };

  const handleTestPreset = async (voice: string, input: string) => {
    setDgxBusyId(voice);
    setDgxError("");
    try {
      const res = await fetch("/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input, voice }),
      });
      const json = (await res.json()) as { success?: boolean; message?: string; audioUrl?: string };
      if (!res.ok || !json.success || !json.audioUrl) {
        throw new Error(json.message || "Cloud voice unavailable right now");
      }
      setDgxAudioUrl(json.audioUrl);
    } catch (err) {
      setDgxError(err instanceof Error ? err.message : "Cloud voice failed");
    } finally {
      setDgxBusyId("");
    }
  };

  const handleAcousticSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("name", name.trim());
      fd.set("language", language);
      if (audioFile) fd.set("audio", audioFile);
      const res = await fetch("/api/profiles", { method: "POST", body: fd });
      if (!res.ok) throw new Error("Failed to analyze sample");
      setName("");
      setAudioFile(null);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  const ownedDgx = dgxClones.filter((v) => v.is_owner);

  return (
    <div className="space-y-8">
      {/* Page Hero */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow text-emerald-400/90">Private Voice Studio</p>
          <h2 className="display-title mt-1.5 text-3xl font-semibold text-white">My Voices</h2>
          <p className="mt-1.5 max-w-xl text-sm text-slate-400">
            Create unlimited voice clones directly on your laptop—nothing is uploaded to external
            servers.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3.5 py-1.5 text-xs font-medium text-emerald-300">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          100% Private · Stored Locally
        </div>
      </div>

      {/* Main 2-Column Creator Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Card: Create Voice */}
        <GlassCard className="p-6 lg:col-span-5">
          <form onSubmit={handleLocalCloneSubmit} className="space-y-5">
            <div>
              <p className="eyebrow text-slate-400">01 · Capture</p>
              <h3 className="mt-1 text-base font-semibold text-white">Clone a New Voice</h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Record 8–15 seconds of clear speech or upload an audio clip.
              </p>
            </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Voice Name</label>
              <input
                value={localName}
                maxLength={60}
                onChange={(e) => setLocalName(e.target.value)}
                placeholder="e.g., My Studio Voice"
                className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Language</label>
              <select
                value={localLanguage}
                onChange={(e) => setLocalLanguage(e.target.value)}
                className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-2.5 py-2.5 text-sm text-white focus:border-emerald-500/60 focus:outline-none"
              >
                <option value="english">English</option>
                <option value="hindi">Hindi</option>
                <option value="multilingual">Other</option>
              </select>
            </div>
          </div>

          {/* Record or Upload Box */}
          <div className="space-y-3 rounded-2xl border border-dashed border-white/[0.14] bg-black/25 p-4 text-center">
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {!localRecording ? (
                <button
                  type="button"
                  onClick={startMic}
                  className="flex items-center gap-2 rounded-full bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/25"
                >
                  <Mic className="h-3.5 w-3.5" /> Record with Mic
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopMic}
                  className="flex items-center gap-2 rounded-full bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-rose-500/25"
                >
                  <ThinkingOrb state="listening" size={20} theme="dark" aria-hidden="true" />
                  Stop ({formatTimer(recordSecs)})
                </button>
              )}

              <label className="flex cursor-pointer items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.05] px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.1]">
                <Upload className="h-3.5 w-3.5" /> Upload Audio
                <input
                  type="file"
                  accept=".wav,.mp3,.m4a,.ogg,.webm,.flac,.opus,.aac,audio/*"
                  onChange={(e) => setLocalFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>

            <p className="text-[11px] text-slate-400">
              {localFile ? (
                <span className="font-medium text-emerald-400">
                  Selected: {localFile.name} ({(localFile.size / 1024).toFixed(0)} KB)
                </span>
              ) : (
                "WAV, MP3, M4A, or WebM · Quiet room works best"
              )}
            </p>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowTranscriptBox((s) => !s)}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              {showTranscriptBox ? "− Hide custom transcript" : "+ Add spoken transcript (optional)"}
            </button>
            {showTranscriptBox && (
              <textarea
                rows={2}
                value={localTranscript}
                onChange={(e) => setLocalTranscript(e.target.value)}
                placeholder="Optional—if left blank, EchoSelf transcribes your clip automatically on your laptop."
                className="mt-2 w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2 text-xs text-white placeholder:text-slate-500"
              />
            )}
          </div>

          {localError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-3.5 py-2 text-xs text-rose-300">
              {localError}
            </div>
          )}
          {localSuccess && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-3.5 py-2 text-xs text-emerald-300">
              {localSuccess}
            </div>
          )}

          <button
            type="submit"
            disabled={localSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-[0_8px_28px_rgba(52,211,153,0.28)] transition hover:brightness-110 disabled:opacity-50"
          >
            {localSubmitting ? (
              <>
                <ThinkingOrb state="shaping" size={20} theme="light" aria-hidden="true" />
                Saving Voice Profile...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Save Private Voice
              </>
            )}
          </button>
        </form>
        </GlassCard>

        {/* Right Column: Library + Text-to-Speech Generator */}
        <div className="space-y-5 lg:col-span-7">
          {/* Text to Speech Generator */}
          <GlassCard className="p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="eyebrow text-slate-400">02 · Synthesize</p>
                <h3 className="mt-0.5 flex items-center gap-2 text-base font-semibold text-white">
                  <Volume2 className="h-4 w-4 text-emerald-400" />
                  Text to Speech
                </h3>
              </div>
              <select
                value={localTtsVoiceId || localClones[0]?.voice_id || ""}
                onChange={(e) => setLocalTtsVoiceId(e.target.value)}
                className="rounded-full border border-white/[0.1] bg-black/40 px-3.5 py-1.5 text-xs font-medium text-white focus:border-emerald-500/50 focus:outline-none"
              >
                {localClones.length === 0 ? (
                  <option value="">No voices added yet</option>
                ) : (
                  localClones.map((c) => (
                    <option key={c.voice_id} value={c.voice_id}>
                      {c.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <textarea
              rows={3}
              value={localTtsText}
              onChange={(e) => setLocalTtsText(e.target.value)}
              placeholder="Type or paste any text to hear your cloned voice speak..."
              className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-4 py-3 text-sm leading-relaxed text-white placeholder:text-slate-500 focus:border-emerald-500/50 focus:outline-none"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={localTtsLoading || localClones.length === 0}
                  onClick={() => handleLocalTts()}
                  className="flex items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-slate-200 disabled:opacity-40"
                >
                  {localTtsLoading ? (
                    <>
                      <ThinkingOrb state="shaping" size={20} theme="light" aria-hidden="true" />
                      Generating Audio...
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Generate Speech
                    </>
                  )}
                </button>

                {localPreviewFile && (
                  <button
                    type="button"
                    disabled={localSttLoading}
                    onClick={handleLocalStt}
                    className="rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 py-2 text-xs text-slate-300 hover:bg-white/[0.08]"
                  >
                    {localSttLoading ? "Checking..." : "Check Clarity"}
                  </button>
                )}
              </div>

              {localTtsStats && (
                <span className="text-xs text-slate-400">
                  {localTtsStats.durationSecs ? `${localTtsStats.durationSecs}s audio` : "Ready"} ·{" "}
                  {(localTtsStats.latencyMs / 1000).toFixed(1)}s
                </span>
              )}
            </div>

            {localPreviewErr && (
              <p className="mt-2.5 text-xs text-rose-400">{localPreviewErr}</p>
            )}

            {localPreviewUrl && (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                <audio controls src={localPreviewUrl} className="h-9 flex-1" />
                <a
                  href={localPreviewUrl}
                  download
                  className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
              </div>
            )}

            {localSttText && (
              <p className="mt-2.5 text-xs text-slate-300">
                <span className="text-emerald-400">Heard clearly:</span> &ldquo;{localSttText}
                &rdquo;
              </p>
            )}
          </GlassCard>

          {/* Saved Voices List */}
          <GlassCard className="p-5">
            <h3 className="mb-3 text-sm font-semibold text-white">
              Your Saved Voices ({localClones.length})
            </h3>

            {localClones.length === 0 ? (
              <div className="rounded-xl border border-white/[0.05] bg-black/20 p-6 text-center text-xs text-slate-400">
                No private voices yet. Record or upload a short clip on the left to get started.
              </div>
            ) : (
              <div className="space-y-2.5">
                {localClones.map((v, idx) => {
                  const grad = AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length];
                  const initial = (v.name || "V").charAt(0).toUpperCase();
                  return (
                    <div
                      key={v.voice_id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-black/25 p-3.5 transition hover:border-white/[0.14]"
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${grad} text-sm font-bold text-slate-950`}
                        >
                          {initial}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-white">{v.name}</span>
                            <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] capitalize text-slate-300">
                              {v.language} · {v.duration_secs ?? "—"}s
                            </span>
                          </div>
                          {v.transcript ? (
                            <p className="mt-0.5 line-clamp-1 max-w-md text-xs text-slate-400">
                              &ldquo;{v.transcript}&rdquo;
                            </p>
                          ) : (
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              Saved privately on this laptop
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleLocalTts(v.voice_id)}
                          disabled={localTtsLoading}
                          className="flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/25"
                        >
                          <Play className="h-3 w-3 fill-current" /> Speak
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyId(v.voice_id)}
                          title="Copy Voice ID"
                          className="rounded-full p-2 text-slate-400 hover:bg-white/[0.07] hover:text-white"
                        >
                          {copiedId === v.voice_id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLocalClone(v.voice_id)}
                          title="Delete Voice"
                          className="rounded-full p-2 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </GlassCard>
        </div>
      </div>

      {/* Discreet Bottom Drawer: College Cloud Voices & Room Mic Check */}
      <GlassCard>
        <button
          type="button"
          onClick={() => setShowAdvancedDrawer((s) => !s)}
          className="flex w-full items-center justify-between px-5 py-4 text-left"
        >
          <div>
            <span className="text-xs font-semibold text-slate-300">
              Advanced: College Cloud Voices ({ownedDgx.length}/{dgxLimits?.max_voices_per_owner ?? 5}) &amp; Room Mic Check
            </span>
            <p className="text-[11px] text-slate-500">
              Manage or remove previously uploaded voices from the college server, or test standard
              preset voices.
            </p>
          </div>
          {showAdvancedDrawer ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {showAdvancedDrawer && (
          <div className="space-y-6 border-t border-white/[0.06] p-5">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Voices Currently on College DGX Server
                </h4>
                {dgxClones.length === 0 ? (
                  <p className="text-xs text-slate-500">No cloud voices found.</p>
                ) : (
                  <div className="space-y-2">
                    {dgxClones.map((v) => (
                      <div
                        key={v.voice_id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/25 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-medium text-white">{v.name}</span>
                          <span className="ml-2 text-[11px] text-slate-500">
                            {v.language} · {v.duration_secs}s
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={dgxBusyId === v.voice_id}
                            onClick={() =>
                              handleTestPreset(
                                v.voice_id,
                                "Testing cloud voice preview from EchoSelf Studio.",
                              )
                            }
                            className="rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/[0.12]"
                          >
                            Preview
                          </button>
                          {v.is_owner && (
                            <>
                              <button
                                type="button"
                                disabled={dgxBusyId === v.voice_id}
                                onClick={() => handleToggleDgxShare(v)}
                                className="flex items-center gap-1 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] text-slate-300"
                              >
                                {v.shared ? (
                                  <Lock className="h-3 w-3" />
                                ) : (
                                  <Globe className="h-3 w-3" />
                                )}
                                {v.shared ? "Private" : "Share"}
                              </button>
                              <button
                                type="button"
                                disabled={dgxBusyId === v.voice_id}
                                onClick={() => handleDeleteDgx(v.voice_id)}
                                className="flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/25"
                              >
                                <Trash2 className="h-3 w-3" /> Remove from Cloud
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Standard Cloud Preset Voices
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={presetVoice}
                      onChange={(e) => setPresetVoice(e.target.value)}
                      className="rounded-xl border border-white/[0.08] bg-black/40 px-3 py-1.5 text-xs text-white"
                    >
                      {dgxPresets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label || p.name || p.id}
                        </option>
                      ))}
                    </select>
                    <input
                      value={presetText}
                      onChange={(e) => setPresetText(e.target.value)}
                      className="min-w-[180px] flex-1 rounded-xl border border-white/[0.08] bg-black/40 px-3 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleTestPreset(presetVoice, presetText)}
                      className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                    >
                      Play Preset
                    </button>
                  </div>
                  {dgxError && <p className="text-xs text-rose-400">{dgxError}</p>}
                  {dgxAudioUrl && <audio controls src={dgxAudioUrl} className="h-8 w-full" />}
                </div>

                <form onSubmit={handleAcousticSubmit} className="space-y-2 pt-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Room Mic Acoustic Check (WAV)
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Room profile name"
                      className="rounded-xl border border-white/[0.08] bg-black/40 px-3 py-1.5 text-xs text-white"
                    />
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="rounded-xl border border-white/[0.08] bg-black/40 px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="en">EN</option>
                      <option value="hi">HI</option>
                    </select>
                    <input
                      type="file"
                      accept=".wav,audio/*"
                      onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
                      className="text-xs text-slate-400 file:mr-2 file:rounded-full file:border-0 file:bg-white/10 file:px-3 file:py-1 file:text-xs file:text-white"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs text-white hover:bg-white/20"
                    >
                      {submitting ? "Checking..." : "Analyze"}
                    </button>
                  </div>
                  {error && <p className="text-xs text-rose-400">{error}</p>}
                  {profiles.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-white/[0.06] bg-black/25 px-3 py-2 text-xs text-slate-300"
                    >
                      <strong>{p.name}:</strong>{" "}
                      {p.wavAnalysis?.recommendedDsp.summary || "Saved locally"}
                    </div>
                  ))}
                </form>
              </div>
            </div>
          </div>
        )}
      </GlassCard>
    </div>
  );
}
