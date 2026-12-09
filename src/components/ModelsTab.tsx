"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, HardDrive, RefreshCw, Server } from "lucide-react";
import type { DgxModelInfo, LocalModelInfo } from "@/lib/types";

export interface ModelsSnapshot {
  dgx: {
    ok: boolean;
    baseUrl: string;
    gatewayUrl?: string;
    keyConfigured: boolean;
    models: DgxModelInfo[];
    error?: string;
  };
  dgxVoice?: {
    ok: boolean;
    clonesCount: number;
    ownedClonesCount: number;
    clonesLimit: number;
    clonesLatencyMs: number;
    optionsLatencyMs: number;
    presetsCount: number;
    error?: string;
  };
  localCache: {
    cacheRoot: string;
    models: LocalModelInfo[];
  };
  missingForFullPipeline: Array<{
    name: string;
    location: string;
    status: string;
    reason: string;
  }>;
}

export default function ModelsTab({
  snapshot,
  onRefresh,
}: {
  snapshot: ModelsSnapshot | null;
  onRefresh: (probe: boolean) => Promise<void>;
}) {
  const [probing, setProbing] = useState(false);

  const handleProbe = async (probe: boolean) => {
    setProbing(true);
    try {
      await onRefresh(probe);
    } finally {
      setProbing(false);
    }
  };

  if (!snapshot) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
        Loading model inventory...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <h2 className="text-2xl font-bold tracking-tight text-white">Engine Diagnostics</h2>
        <p className="mt-1 text-sm text-slate-400">
          Status of your local laptop voice models and optional college DGX cloud services.
        </p>
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Server className="h-4 w-4 text-blue-400" />
              College DGX Gateway Models ({snapshot.dgx.baseUrl})
            </h2>
            <p className="text-xs text-slate-400">
              API Key configured: {snapshot.dgx.keyConfigured ? "Yes (.env.local)" : "No"}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => handleProbe(false)}
              disabled={probing}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
            >
              Refresh List
            </button>
            <button
              type="button"
              onClick={() => handleProbe(true)}
              disabled={probing}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${probing ? "animate-spin" : ""}`} />
              Live Probe All 4 DGX Models
            </button>
          </div>
        </div>

        {snapshot.dgx.error && (
          <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
            {snapshot.dgx.error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {snapshot.dgx.models.map((m) => (
            <div
              key={m.id}
              className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-semibold text-white">{m.id}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    m.status === "online"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : m.status === "timeout"
                        ? "bg-amber-500/15 text-amber-300"
                        : m.status === "error"
                          ? "bg-rose-500/15 text-rose-300"
                          : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {m.status === "online"
                    ? `Online (${m.latencyMs} ms)`
                    : m.status === "timeout"
                      ? `Timeout (${m.latencyMs} ms)`
                      : m.status === "error"
                        ? "Error"
                        : m.ownedBy}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-400">{m.description}</p>
              {m.error && <p className="mt-1 text-[11px] text-amber-300">{m.error}</p>}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-white">
          <Server className="h-4 w-4 text-violet-400" />
          College DGX Voice Cloning, TTS &amp; STT Gateway (
          {snapshot.dgx.gatewayUrl || "https://ai-services.mietjmu.in/gateway"})
        </h2>
        <p className="mb-4 text-xs text-slate-400">
          Direct endpoints under <code>/voice/clones</code>, <code>/voice/tts</code>,{" "}
          <code>/voice/stt</code>, and <code>/voice-agent/sessions</code> (outside <code>/v1/models</code>).
        </p>

        {snapshot.dgxVoice && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-xs">
              <div className="flex items-center justify-between font-semibold text-white">
                <span>Qwen3-TTS Voice Cloning</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] ${
                    snapshot.dgxVoice.ok
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-rose-500/15 text-rose-300"
                  }`}
                >
                  {snapshot.dgxVoice.ok ? `${snapshot.dgxVoice.clonesLatencyMs} ms` : "Offline"}
                </span>
              </div>
              <p className="mt-1 text-slate-400">
                Owned slots: <strong>{snapshot.dgxVoice.ownedClonesCount}</strong> /{" "}
                {snapshot.dgxVoice.clonesLimit} · Visible clones (incl. shared):{" "}
                <strong>{snapshot.dgxVoice.clonesCount}</strong>
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-xs">
              <div className="flex items-center justify-between font-semibold text-white">
                <span>Kokoro + Indic + Qwen TTS</span>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                  {snapshot.dgxVoice.presetsCount} Presets
                </span>
              </div>
              <p className="mt-1 text-slate-400">
                <code>/voice/options</code> responded in{" "}
                <strong>{snapshot.dgxVoice.optionsLatencyMs} ms</strong>. Supports English, Hindi, Dogri,
                Urdu, Kashmiri.
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-xs">
              <div className="flex items-center justify-between font-semibold text-white">
                <span>Whisper + IndicConformer STT</span>
                <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[11px] text-blue-300">
                  22 Languages
                </span>
              </div>
              <p className="mt-1 text-slate-400">
                Round-trip audio verification via <code>/voice/stt</code>. DGX powers off daily at{" "}
                <strong>18:00 IST</strong>.
              </p>
            </div>
          </div>
        )}
        {snapshot.dgxVoice?.error && (
          <p className="mt-2 text-xs text-rose-400">{snapshot.dgxVoice.error}</p>
        )}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-white">
          <HardDrive className="h-4 w-4 text-emerald-400" />
          Local HuggingFace Cache (Voice, STT &amp; Fallback LLM)
        </h2>
        <p className="mb-4 text-xs text-slate-400">Path: {snapshot.localCache.cacheRoot}</p>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
          {snapshot.localCache.models.map((m) => (
            <div
              key={m.id}
              className="flex items-start justify-between rounded-lg border border-slate-800 bg-slate-950/60 p-3"
            >
              <div className="pr-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  {m.cached ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  )}
                  <span className="font-mono">{m.hfRepo}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">{m.notes}</p>
              </div>
              <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                {m.cached ? `${m.sizeMb} MB` : "Missing"}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-5">
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          What Is Needed Next (Missing Infrastructure / Setup)
        </h2>
        <div className="space-y-2">
          {snapshot.missingForFullPipeline.map((item) => (
            <div
              key={item.name}
              className="rounded-lg border border-amber-500/20 bg-slate-950/60 p-3 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-100">{item.name}</span>
                <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300">
                  {item.location}
                </span>
              </div>
              <p className="mt-1 text-slate-400">{item.reason}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
