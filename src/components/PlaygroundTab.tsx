"use client";

import { useState } from "react";
import { Check, Copy, Image as ImageIcon, Sparkles } from "lucide-react";
import { ThinkingOrb } from "thinking-orbs";
import type { StudioRun } from "@/lib/types";
import { GlassCard } from "./FlashlightCard";

const WRITER_OPTIONS = [
  { id: "llama3.1:8b", label: "Balanced Writer", tag: "Natural & Fast" },
  { id: "qwen3.8-flash-next", label: "Quick Draft", tag: "Punchy Hooks" },
  { id: "gpt-oss:20b", label: "Deep Editor", tag: "Nuanced & Rich" },
  { id: "qwen3-vl:8b-instruct", label: "Scene Vision", tag: "Reads Images" },
];

export default function PlaygroundTab({ onRunCreated }: { onRunCreated: (run: StudioRun) => void }) {
  const [prompt, setPrompt] = useState(
    "Write a warm 2-sentence intro for a creator launching their own AI voice studio.",
  );
  const [selected, setSelected] = useState<string[]>([
    "llama3.1:8b",
    "qwen3.8-flash-next",
    "gpt-oss:20b",
  ]);
  const [imageDataUrl, setImageDataUrl] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [run, setRun] = useState<StudioRun | null>(null);
  const [copiedModel, setCopiedModel] = useState("");
  const [error, setError] = useState("");

  const toggleModel = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImageDataUrl(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selected.length === 0) {
      setError("Pick at least one writing style.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          models: selected,
          imageDataUrl: imageDataUrl || undefined,
        }),
      });
      const data = (await res.json()) as { run?: StudioRun; error?: string };
      if (!res.ok || !data.run) throw new Error(data.error || "Request failed");
      setRun(data.run);
      onRunCreated(data.run);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate scripts");
    } finally {
      setLoading(false);
    }
  };

  const copyText = async (model: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedModel(model);
    setTimeout(() => setCopiedModel(""), 1500);
  };

  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <p className="eyebrow text-emerald-400/90">Multi-Writer Comparison</p>
        <h2 className="display-title mt-1.5 text-3xl font-semibold text-white">Script Lab</h2>
        <p className="mt-1.5 text-sm text-slate-400">
          Compare multiple AI writing styles side-by-side to find the exact tone before turning it
          into speech.
        </p>
      </div>

      <GlassCard className="p-5">
        <form onSubmit={handleRun} className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {WRITER_OPTIONS.map((w) => {
            const active = selected.includes(w.id);
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => toggleModel(w.id)}
                className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                    : "border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-white"
                }`}
              >
                <span>{w.label}</span>
                <span className="text-[10px] opacity-70">· {w.tag}</span>
              </button>
            );
          })}
        </div>

        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="What do you want your script to say?"
          className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500/50 focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3.5 py-1.5 text-xs text-slate-300 hover:bg-white/[0.06]">
            <ImageIcon className="h-3.5 w-3.5 text-slate-400" />
            <span>{imageDataUrl ? "Scene image attached" : "Attach scene image (optional)"}</span>
            <input type="file" accept="image/*" onChange={handleImage} className="hidden" />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-500 px-5 py-2 text-xs font-semibold text-slate-950 shadow-[0_6px_22px_rgba(52,211,153,0.25)] transition hover:brightness-110 disabled:opacity-50"
          >
            {loading ? (
              <ThinkingOrb state="composing" size={20} theme="light" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {loading ? "Writing..." : "Generate Variations"}
          </button>
        </div>

        {error && <p className="text-xs text-rose-400">{error}</p>}
      </form>
      </GlassCard>

      {run && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {run.outputs.map((out) => {
            const meta = WRITER_OPTIONS.find((w) => w.id === out.model);
            return (
              <GlassCard
                key={out.model}
                className="flex flex-col justify-between p-5"
              >
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        {meta?.label || out.model}
                      </h3>
                      <p className="text-[11px] text-slate-400">{meta?.tag || "AI Writer"}</p>
                    </div>
                    {out.ok && out.content ? (
                      <button
                        type="button"
                        onClick={() => copyText(out.model, out.content || "")}
                        className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/[0.08]"
                      >
                        {copiedModel === out.model ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] text-amber-300">
                        Unavailable right now
                      </span>
                    )}
                  </div>
                  {out.ok ? (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                      {out.content}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-400">
                      This writer took too long to respond. Try running again or pick another style.
                    </p>
                  )}
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
