"use client";

import { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Copy,
  Download,
  Image as ImageIcon,
  ShieldCheck,
  Sparkles,
  Volume2,
} from "lucide-react";
import { ThinkingOrb } from "thinking-orbs";
import { GlassCard } from "./FlashlightCard";
import type {
  DgxVoiceClone,
  DgxVoicePreset,
  LocalVoiceClone,
  StudioRun,
  VoiceAvatarProfile,
} from "@/lib/types";

interface DirectorTabProps {
  profiles: VoiceAvatarProfile[];
  localClones: LocalVoiceClone[];
  dgxClones: DgxVoiceClone[];
  dgxPresets: DgxVoicePreset[];
  onRunCreated: (run: StudioRun) => void;
}

interface ParsedDsp {
  highpass_hz?: number;
  reverb_room_size?: number;
  reverb_wet?: number;
  compressor_db?: number;
  rationale?: string;
}

interface ParsedCue {
  time_sec?: number;
  action?: string;
  trigger?: string;
}

export default function DirectorTab({
  profiles,
  localClones,
  dgxClones,
  dgxPresets,
  onRunCreated,
}: DirectorTabProps) {
  const [prompt, setPrompt] = useState(
    "Create an energetic 12-second presenter intro for my new product demo.",
  );
  const [mode, setMode] = useState<"director" | "avatar">("director");
  const [profileId, setProfileId] = useState<string>("");
  const [dgxVoiceId, setDgxVoiceId] = useState<string>("hf_beta");
  const [voiceTouched, setVoiceTouched] = useState<boolean>(false);
  const [verifyWithStt, setVerifyWithStt] = useState<boolean>(true);
  const [targetDurationSec, setTargetDurationSec] = useState<number>(12);
  const [language, setLanguage] = useState<string>("en");
  const [primaryModel, setPrimaryModel] = useState<string>("llama3.1:8b");
  const [criticModel, setCriticModel] = useState<string>("gpt-oss:20b");
  const [tryFastDraft, setTryFastDraft] = useState<boolean>(false);
  const [imageDataUrl, setImageDataUrl] = useState<string>("");
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
  const [showTechDetails, setShowTechDetails] = useState<boolean>(false);
  const [copiedScript, setCopiedScript] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [latestRun, setLatestRun] = useState<StudioRun | null>(null);

  // Auto-select the user's first private laptop voice when available
  useEffect(() => {
    if (!voiceTouched && localClones.length > 0 && !dgxVoiceId.startsWith("local_")) {
      setDgxVoiceId(localClones[0].voice_id);
    }
  }, [localClones, voiceTouched, dgxVoiceId]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImageDataUrl(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const selectedLocal = localClones.find((c) => c.voice_id === dgxVoiceId);
      const selectedClone = dgxClones.find((c) => c.voice_id === dgxVoiceId);
      const selectedPreset = dgxPresets.find((p) => p.id === dgxVoiceId);
      const dgxVoiceLabel = selectedLocal
        ? `${selectedLocal.name} (Laptop Private)`
        : selectedClone
          ? selectedClone.name
          : selectedPreset?.label || selectedPreset?.name || dgxVoiceId;

      const res = await fetch("/api/director", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          mode,
          profileId: profileId || undefined,
          dgxVoiceId: dgxVoiceId || undefined,
          dgxVoiceLabel: dgxVoiceId ? dgxVoiceLabel : undefined,
          verifyWithStt,
          targetDurationSec,
          language,
          imageDataUrl: imageDataUrl || undefined,
          primaryModel,
          criticModel,
          tryFastDraft,
        }),
      });
      const data = (await res.json()) as { run?: StudioRun; error?: string };
      if (!res.ok || !data.run) {
        throw new Error(data.error || "Could not create voiceover");
      }
      setLatestRun(data.run);
      onRunCreated(data.run);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  const speakPreview = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  };

  const handleCopyScript = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 1500);
  };

  let parsedDsp: ParsedDsp | null = null;
  if (latestRun?.dspChainJson) {
    try {
      parsedDsp = JSON.parse(latestRun.dspChainJson) as ParsedDsp;
    } catch {
      parsedDsp = null;
    }
  }

  let parsedCues: ParsedCue[] = [];
  if (latestRun?.visualCuesJson) {
    try {
      const arr = JSON.parse(latestRun.visualCuesJson);
      if (Array.isArray(arr)) parsedCues = arr as ParsedCue[];
    } catch {
      parsedCues = [];
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow text-emerald-400/90">Cross-Modal Production</p>
          <h2 className="display-title mt-1.5 text-3xl font-semibold text-white">
            Voiceover Studio
          </h2>
          <p className="mt-1.5 max-w-xl text-sm text-slate-400">
            Describe your scene or message—EchoSelf writes the script and speaks it in your chosen
            voice.
          </p>
        </div>

        <div className="glass-pill flex rounded-full border border-white/[0.08] p-1 text-xs">
          <button
            type="button"
            onClick={() => setMode("director")}
            className={`rounded-full px-4 py-1.5 font-medium transition ${
              mode === "director" ? "bg-white text-slate-950" : "text-slate-300 hover:text-white"
            }`}
          >
            Voiceover
          </button>
          <button
            type="button"
            onClick={() => setMode("avatar")}
            className={`rounded-full px-4 py-1.5 font-medium transition ${
              mode === "avatar" ? "bg-white text-slate-950" : "text-slate-300 hover:text-white"
            }`}
          >
            Avatar Script
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <GlassCard className="p-6 lg:col-span-5">
          <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              What should the speaker talk about?
            </label>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500/50 focus:outline-none"
              placeholder="e.g., Welcome viewers to my tech review channel..."
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Voice</label>
            <select
              value={dgxVoiceId}
              onChange={(e) => {
                setVoiceTouched(true);
                setDgxVoiceId(e.target.value);
              }}
              className="w-full rounded-xl border border-white/[0.08] bg-black/40 px-3 py-2.5 text-xs text-white focus:border-emerald-500/50 focus:outline-none"
            >
              {localClones.length > 0 && (
                <optgroup label="My Private Laptop Voices">
                  {localClones.map((v) => (
                    <option key={v.voice_id} value={v.voice_id}>
                      {v.name} (Private on Laptop)
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="">Script only (no audio)</option>
              <optgroup label="Standard Studio Voices">
                {(dgxPresets.filter((p) => p.backend === "kokoro").length > 0
                  ? dgxPresets.filter((p) => p.backend === "kokoro")
                  : ([
                      { id: "hf_beta", label: "Beta — Indian English", backend: "kokoro" },
                      { id: "hf_alpha", label: "Alpha — Indian English", backend: "kokoro" },
                      { id: "hm_omega", label: "Omega — Indian English", backend: "kokoro" },
                      { id: "af_heart", label: "Heart — American English", backend: "kokoro" },
                      { id: "am_michael", label: "Michael — American English", backend: "kokoro" },
                      { id: "bf_emma", label: "Emma — British English", backend: "kokoro" },
                    ] satisfies DgxVoicePreset[])
                ).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label || p.name || p.id}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Regional Languages (Hindi / Dogri / Urdu)">
                {(dgxPresets.filter((p) => p.backend === "indic").length > 0
                  ? dgxPresets.filter((p) => p.backend === "indic")
                  : ([
                      { id: "hi_divya", label: "Divya — Hindi", backend: "indic" },
                      { id: "hi_rohit", label: "Rohit — Hindi", backend: "indic" },
                      { id: "doi_female", label: "Dogri — Female", backend: "indic" },
                      { id: "doi_karan", label: "Karan — Dogri", backend: "indic" },
                    ] satisfies DgxVoicePreset[])
                ).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label || p.name || p.id}
                  </option>
                ))}
              </optgroup>
              {dgxClones.length > 0 && (
                <optgroup label="College Cloud Voices">
                  {dgxClones.map((v) => (
                    <option key={v.voice_id} value={v.voice_id}>
                      {v.name} (Cloud)
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {dgxVoiceId.startsWith("local_") && (
              <p className="mt-1.5 flex items-center gap-1 text-[11px] text-emerald-400">
                <ShieldCheck className="h-3 w-3" /> Generated privately on your laptop
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Length</label>
              <div className="flex gap-1.5">
                {[6, 12, 25].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setTargetDurationSec(sec)}
                    className={`flex-1 rounded-lg border py-2 text-xs font-medium transition ${
                      targetDurationSec === sec
                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                        : "border-white/[0.08] bg-black/30 text-slate-400 hover:text-white"
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-xl border border-white/[0.08] bg-black/40 px-3 py-2 text-xs text-white"
              >
                <option value="en">English</option>
                <option value="hi">Hindi</option>
                <option value="es">Spanish</option>
                <option value="ja">Japanese</option>
              </select>
            </div>
          </div>

          {/* Discreet Advanced Settings */}
          <div className="rounded-xl border border-white/[0.06] bg-black/20">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-300 hover:text-white"
            >
              <span>Advanced studio options</span>
              {showAdvanced ? (
                <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              )}
            </button>

            {showAdvanced && (
              <div className="space-y-3 border-t border-white/[0.06] p-3.5 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">Writer Model</label>
                    <select
                      value={primaryModel}
                      onChange={(e) => setPrimaryModel(e.target.value)}
                      className="w-full rounded-lg border border-white/[0.08] bg-black/50 px-2 py-1.5 text-xs text-slate-200"
                    >
                      <option value="llama3.1:8b">Balanced (Llama 3.1)</option>
                      <option value="qwen3.8-flash-next">Fast Draft</option>
                      <option value="gpt-oss:20b">Deep (GPT-OSS)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">Polish Pass</label>
                    <select
                      value={criticModel}
                      onChange={(e) => setCriticModel(e.target.value)}
                      className="w-full rounded-lg border border-white/[0.08] bg-black/50 px-2 py-1.5 text-xs text-slate-200"
                    >
                      <option value="gpt-oss:20b">Auto (Best quality)</option>
                      <option value="llama3.1:8b">Fast polish</option>
                    </select>
                  </div>
                </div>

                {profiles.length > 0 && (
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Room Acoustic Preset
                    </label>
                    <select
                      value={profileId}
                      onChange={(e) => setProfileId(e.target.value)}
                      className="w-full rounded-lg border border-white/[0.08] bg-black/50 px-2 py-1.5 text-xs text-slate-200"
                    >
                      <option value="">Clean studio sound</option>
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-slate-300">
                  <ImageIcon className="h-3.5 w-3.5 text-slate-400" />
                  <span>{imageDataUrl ? "Scene photo attached" : "Attach scene photo (optional)"}</span>
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                </label>

                <label className="flex items-center gap-2 text-slate-300">
                  <input
                    type="checkbox"
                    checked={verifyWithStt}
                    onChange={(e) => setVerifyWithStt(e.target.checked)}
                    disabled={!dgxVoiceId}
                  />
                  Double-check spoken clarity automatically
                </label>

                <label className="flex items-center gap-2 text-slate-300">
                  <input
                    type="checkbox"
                    checked={tryFastDraft}
                    onChange={(e) => setTryFastDraft(e.target.checked)}
                  />
                  Also generate an alternate fast hook
                </label>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-[0_8px_28px_rgba(52,211,153,0.28)] transition hover:brightness-110 disabled:opacity-50"
          >
            {loading ? (
              <>
                <ThinkingOrb state="composing" size={20} theme="light" aria-hidden="true" />
                Creating Your Voiceover...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate Voiceover
              </>
            )}
          </button>
        </form>
        </GlassCard>

        {/* Output Panel */}
        <div className="space-y-4 lg:col-span-7">
          {!latestRun ? (
            <GlassCard className="flex h-full min-h-[380px] flex-col items-center justify-center p-10 text-center">
              {loading ? (
                <div className="mb-4">
                  <ThinkingOrb state="shaping" size={64} theme="dark" aria-label="Creating voiceover" />
                </div>
              ) : (
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/20 bg-emerald-500/10 text-emerald-400">
                  <Clapperboard className="h-6 w-6" />
                </div>
              )}
              <h3 className="text-base font-semibold text-white">
                {loading ? "Producing your voiceover…" : "Ready to create"}
              </h3>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-400">
                Choose a voice, set the length, and click <strong>Generate Voiceover</strong> to get
                a polished script and ready-to-download audio.
              </p>
            </GlassCard>
          ) : (
            <div className="space-y-4">
              {latestRun.synthesizedAudioUrl && (
                <GlassCard className="p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-emerald-300">
                        Ready to Play
                      </span>
                      <h3 className="text-sm font-semibold text-white">
                        {latestRun.dgxVoiceLabel || latestRun.dgxVoiceId}
                      </h3>
                    </div>
                    <a
                      href={latestRun.synthesizedAudioUrl}
                      download
                      className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-white/20"
                    >
                      <Download className="h-3.5 w-3.5" /> Download Audio
                    </a>
                  </div>
                  <audio controls src={latestRun.synthesizedAudioUrl} className="h-10 w-full" />
                  {latestRun.sttTranscript && (
                    <p className="mt-2.5 text-xs text-slate-300">
                      <span className="text-emerald-400">Clarity check:</span> &ldquo;
                      {latestRun.sttTranscript}&rdquo;
                    </p>
                  )}
                </GlassCard>
              )}

              {latestRun.generatedScript && (
                <GlassCard className="p-5">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300">Spoken Script</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyScript(latestRun.generatedScript || "")}
                        className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1 text-xs text-slate-300 hover:bg-white/[0.08]"
                      >
                        {copiedScript ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => speakPreview(latestRun.generatedScript || "")}
                        className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1 text-xs text-slate-300 hover:bg-white/[0.08]"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-emerald-400" /> Quick Read
                      </button>
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-white">
                    {latestRun.generatedScript}
                  </p>
                </GlassCard>
              )}

              {parsedCues.length > 0 && (
                <GlassCard className="p-5">
                  <h4 className="mb-3 text-xs font-semibold text-slate-300">
                    Suggested Delivery Cues
                  </h4>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {parsedCues.map((cue, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-white/[0.06] bg-black/25 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            {cue.time_sec ?? 0}s
                          </span>
                          <span className="font-medium text-white">{cue.action || "Cue"}</span>
                        </div>
                        {cue.trigger && (
                          <p className="mt-1 text-[11px] text-slate-400">{cue.trigger}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </GlassCard>
              )}

              {latestRun.critiqueAndRefinement && (
                <GlassCard className="p-5">
                  <h4 className="mb-1.5 text-xs font-semibold text-slate-300">
                    Delivery &amp; Pacing Tips
                  </h4>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
                    {latestRun.critiqueAndRefinement}
                  </p>
                </GlassCard>
              )}

              <div>
                <button
                  type="button"
                  onClick={() => setShowTechDetails((s) => !s)}
                  className="text-xs text-slate-500 hover:text-slate-300"
                >
                  {showTechDetails ? "Hide technical details" : "Show technical details"}
                </button>
                {showTechDetails && (
                  <div className="mt-2 space-y-2 rounded-2xl border border-white/[0.06] bg-black/30 p-4 text-xs">
                    {parsedDsp?.rationale && (
                      <p className="text-slate-300">
                        Audio mix: {parsedDsp.rationale} (HPF {parsedDsp.highpass_hz} Hz, Comp{" "}
                        {parsedDsp.compressor_db} dB)
                      </p>
                    )}
                    {latestRun.outputs.map((o, idx) => (
                      <div
                        key={`${o.model}-${idx}`}
                        className="flex items-center justify-between text-slate-400"
                      >
                        <span className="font-mono">{o.model}</span>
                        <span>
                          {o.latencyMs} ms · {o.ok ? "OK" : o.error || "Failed"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
