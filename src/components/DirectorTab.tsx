"use client";

import { useState } from "react";
import { Clapperboard, Image as ImageIcon, Loader2, Sparkles, Volume2 } from "lucide-react";
import type { DgxVoiceClone, DgxVoicePreset, StudioRun, VoiceAvatarProfile } from "@/lib/types";

interface DirectorTabProps {
  profiles: VoiceAvatarProfile[];
  dgxClones: DgxVoiceClone[];
  dgxPresets: DgxVoicePreset[];
  onRunCreated: (run: StudioRun) => void;
}

export default function DirectorTab({
  profiles,
  dgxClones,
  dgxPresets,
  onRunCreated,
}: DirectorTabProps) {
  const [prompt, setPrompt] = useState(
    "Create an energetic 12-second presenter intro explaining how our cross-modal voice engine matches room acoustics and lip sync.",
  );
  const [mode, setMode] = useState<"director" | "avatar">("director");
  const [profileId, setProfileId] = useState<string>("");
  const [dgxVoiceId, setDgxVoiceId] = useState<string>("hf_beta");
  const [verifyWithStt, setVerifyWithStt] = useState<boolean>(true);
  const [targetDurationSec, setTargetDurationSec] = useState<number>(12);
  const [language, setLanguage] = useState<string>("en");
  const [primaryModel, setPrimaryModel] = useState<string>("llama3.1:8b");
  const [criticModel, setCriticModel] = useState<string>("gpt-oss:20b");
  const [tryFastDraft, setTryFastDraft] = useState<boolean>(true);
  const [imageDataUrl, setImageDataUrl] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [latestRun, setLatestRun] = useState<StudioRun | null>(null);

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
      const selectedClone = dgxClones.find((c) => c.voice_id === dgxVoiceId);
      const selectedPreset = dgxPresets.find((p) => p.id === dgxVoiceId);
      const dgxVoiceLabel = selectedClone
        ? `${selectedClone.name} (${selectedClone.voice_id})`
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
        throw new Error(data.error || "Director request failed");
      }
      setLatestRun(data.run);
      onRunCreated(data.run);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run pipeline");
    } finally {
      setLoading(false);
    }
  };

  const speakPreview = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Clapperboard className="h-4 w-4 text-blue-400" />
            Cross-Modal Video &amp; Avatar Director
          </h2>
          <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode("director")}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                mode === "director" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              Video Dub
            </button>
            <button
              type="button"
              onClick={() => setMode("avatar")}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                mode === "avatar" ? "bg-violet-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              Avatar Video
            </button>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            Director Prompt / Scene Goal
          </label>
          <textarea
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            placeholder="Describe the spoken line, tone, or avatar explainer video..."
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Voice Profile</label>
            <select
              value={profileId}
              onChange={(e) => setProfileId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
            >
              <option value="">Default (No WAV attached)</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.language})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Duration (s)</label>
              <input
                type="number"
                min={3}
                max={120}
                value={targetDurationSec}
                onChange={(e) => setTargetDurationSec(Number(e.target.value) || 12)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-100"
              >
                <option value="en">English</option>
                <option value="hi">Hindi</option>
                <option value="es">Spanish</option>
                <option value="ja">Japanese</option>
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              DGX Voice (Real Speech Synthesis)
            </label>
            <select
              value={dgxVoiceId}
              onChange={(e) => setDgxVoiceId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
            >
              <option value="">None (Script + DSP only — fastest)</option>
              {dgxClones.length > 0 && (
                <optgroup label="Cloned Voices (vc_... · Qwen3-TTS)">
                  {dgxClones.map((v) => (
                    <option key={v.voice_id} value={v.voice_id}>
                      {v.name} ({v.is_owner ? "Yours" : "Shared"} · {v.voice_id})
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Kokoro English (Real-Time · Recommended)">
                {(dgxPresets.filter((p) => p.backend === "kokoro").length > 0
                  ? dgxPresets.filter((p) => p.backend === "kokoro")
                  : ([
                      { id: "hf_beta", label: "Beta (Indian English Female)", backend: "kokoro" },
                      { id: "hf_alpha", label: "Alpha (Indian English Female)", backend: "kokoro" },
                      { id: "hm_omega", label: "Omega (Indian English Male)", backend: "kokoro" },
                      { id: "af_heart", label: "Heart (American English Female)", backend: "kokoro" },
                      { id: "am_michael", label: "Michael (American English Male)", backend: "kokoro" },
                      { id: "bf_emma", label: "Emma (British English Female)", backend: "kokoro" },
                    ] satisfies DgxVoicePreset[])
                ).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label || p.name || p.id} ({p.id})
                  </option>
                ))}
              </optgroup>
              <optgroup label="Indic TTS (Hindi / Dogri / Urdu / Kashmiri)">
                {(dgxPresets.filter((p) => p.backend === "indic").length > 0
                  ? dgxPresets.filter((p) => p.backend === "indic")
                  : ([
                      { id: "hi_divya", label: "Divya (Hindi Female)", backend: "indic" },
                      { id: "hi_rohit", label: "Rohit (Hindi Male)", backend: "indic" },
                      { id: "doi_female", label: "Female (Dogri)", backend: "indic" },
                      { id: "doi_karan", label: "Karan (Dogri Male)", backend: "indic" },
                    ] satisfies DgxVoicePreset[])
                ).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label || p.name || p.id} ({p.id})
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <div className="flex items-end pb-1.5">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={verifyWithStt}
                onChange={(e) => setVerifyWithStt(e.target.checked)}
                disabled={!dgxVoiceId}
                className="rounded border-slate-700 bg-slate-950"
              />
              Verify audio with DGX STT (Whisper / Indic)
            </label>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Primary Script Model
            </label>
            <select
              value={primaryModel}
              onChange={(e) => setPrimaryModel(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
            >
              <option value="llama3.1:8b">llama3.1:8b (DGX Verified)</option>
              <option value="qwen3.8-flash-next">qwen3.8-flash-next (vLLM)</option>
              <option value="gpt-oss:20b">gpt-oss:20b (20B)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Refinement Critic Model
            </label>
            <select
              value={criticModel}
              onChange={(e) => setCriticModel(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
            >
              <option value="gpt-oss:20b">gpt-oss:20b (fallback → llama3.1:8b)</option>
              <option value="llama3.1:8b">llama3.1:8b</option>
            </select>
          </div>
        </div>

        <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/60 p-3">
          <label className="mb-1 flex items-center gap-2 text-xs font-medium text-slate-300">
            <ImageIcon className="h-3.5 w-3.5 text-cyan-400" />
            Optional Video Frame / Portrait (for <code>qwen3-vl:8b-instruct</code>)
          </label>
          <input
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="block w-full text-xs text-slate-400 file:mr-3 file:rounded-md file:border-0 file:bg-slate-800 file:px-2.5 file:py-1 file:text-xs file:text-slate-200 hover:file:bg-slate-700"
          />
          {imageDataUrl && (
            <div className="mt-2 flex items-center gap-3">
              <img
                src={imageDataUrl}
                alt="Frame preview"
                className="h-14 w-20 rounded border border-slate-700 object-cover"
              />
              <button
                type="button"
                onClick={() => setImageDataUrl("")}
                className="text-xs text-rose-400 hover:underline"
              >
                Remove frame
              </button>
            </div>
          )}
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={tryFastDraft}
            onChange={(e) => setTryFastDraft(e.target.checked)}
            className="rounded border-slate-700 bg-slate-950"
          />
          Also test fast hook draft on <code>qwen3.8-flash-next</code>
        </label>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Running DGX Multi-Model Pipeline...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Generate Cross-Modal Plan
            </>
          )}
        </button>
      </form>

      <div className="space-y-4 lg:col-span-7">
        {!latestRun ? (
          <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center">
            <Sparkles className="mb-3 h-8 w-8 text-blue-400/70" />
            <h3 className="text-sm font-semibold text-slate-200">
              Multi-Model DGX Director Ready
            </h3>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              Runs Vision analysis (<code>qwen3-vl:8b-instruct</code>), fast draft (
              <code>qwen3.8-flash-next</code>), structured script + DSP + visual cues (
              <code>llama3.1:8b</code>), and pronunciation critique (<code>gpt-oss:20b</code> with
              automatic fallback).
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {latestRun.generatedScript && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                    Generated Spoken Script
                  </span>
                  <button
                    type="button"
                    onClick={() => speakPreview(latestRun.generatedScript || "")}
                    className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                    Preview Voice
                  </button>
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
                  {latestRun.generatedScript}
                </p>
              </div>
            )}

            {latestRun.synthesizedAudioUrl && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    DGX Synthesized Voice ({latestRun.dgxVoiceLabel || latestRun.dgxVoiceId})
                  </span>
                  <span className="text-[11px] text-slate-300">
                    TTS Latency: <strong>{latestRun.ttsLatencyMs} ms</strong>
                    {latestRun.synthesizedBytes
                      ? ` · ${Math.round(latestRun.synthesizedBytes / 1024)} KB MP3`
                      : ""}
                  </span>
                </div>
                <audio controls src={latestRun.synthesizedAudioUrl} className="h-9 w-full" />
                {latestRun.sttTranscript && (
                  <div className="mt-2.5 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs">
                    <div className="flex items-center justify-between text-[11px] text-cyan-400">
                      <span className="font-semibold">Round-Trip DGX STT Verification</span>
                      <span>{latestRun.sttLatencyMs} ms</span>
                    </div>
                    <p className="mt-1 text-slate-300">&ldquo;{latestRun.sttTranscript}&rdquo;</p>
                  </div>
                )}
              </div>
            )}

            {latestRun.visionSummary && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-cyan-400">
                  Vision Frame Analysis (qwen3-vl:8b-instruct)
                </div>
                <p className="whitespace-pre-wrap text-xs text-slate-300">
                  {latestRun.visionSummary}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {latestRun.dspChainJson && (
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                  <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    Acoustic DSP Chain
                  </div>
                  <pre className="overflow-x-auto text-[11px] text-slate-300">
                    {latestRun.dspChainJson}
                  </pre>
                </div>
              )}
              {latestRun.visualCuesJson && (
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                  <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-violet-400">
                    Synced Visual Timeline Cues
                  </div>
                  <pre className="overflow-x-auto text-[11px] text-slate-300">
                    {latestRun.visualCuesJson}
                  </pre>
                </div>
              )}
            </div>

            {latestRun.critiqueAndRefinement && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
                  Pronunciation &amp; Pacing Critique
                </div>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                  {latestRun.critiqueAndRefinement}
                </p>
              </div>
            )}

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                DGX Model Execution Telemetry
              </div>
              <div className="space-y-1.5">
                {latestRun.outputs.map((o, idx) => (
                  <div
                    key={`${o.model}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                  >
                    <span className="font-mono text-slate-200">{o.model}</span>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-400">{o.latencyMs} ms</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          o.ok
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {o.ok ? "Succeeded" : o.error || "Failed"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
