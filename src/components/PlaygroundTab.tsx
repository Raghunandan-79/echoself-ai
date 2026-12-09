"use client";

import { useState } from "react";
import { Cpu, Loader2, Play } from "lucide-react";
import type { StudioRun } from "@/lib/types";

const ALL_DGX_MODELS = [
  "llama3.1:8b",
  "qwen3.8-flash-next",
  "qwen3-vl:8b-instruct",
  "gpt-oss:20b",
];

export default function PlaygroundTab({ onRunCreated }: { onRunCreated: (run: StudioRun) => void }) {
  const [prompt, setPrompt] = useState(
    "Write a 2-sentence natural voiceover introducing an AI voice cloning & video dubbing system.",
  );
  const [selected, setSelected] = useState<string[]>(ALL_DGX_MODELS);
  const [imageDataUrl, setImageDataUrl] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [run, setRun] = useState<StudioRun | null>(null);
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
      setError("Select at least one DGX model.");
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
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleRun}
        className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Cpu className="h-4 w-4 text-violet-400" />
            DGX Multi-Model Arena (Compare All 4 Hosted Models)
          </h2>
          <div className="flex flex-wrap gap-2">
            {ALL_DGX_MODELS.map((id) => {
              const active = selected.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleModel(id)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition ${
                    active
                      ? "border-violet-500 bg-violet-600/20 text-violet-200"
                      : "border-slate-700 bg-slate-950 text-slate-400 hover:text-white"
                  }`}
                >
                  {id}
                </button>
              );
            })}
          </div>
        </div>

        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <label className="text-xs text-slate-400">Optional image (for qwen3-vl):</label>
            <input
              type="file"
              accept="image/*"
              onChange={handleImage}
              className="text-xs text-slate-400 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2 file:py-1 file:text-xs file:text-slate-200"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Run Across Selected Models
          </button>
        </div>

        {error && <p className="text-xs text-rose-400">{error}</p>}
      </form>

      {run && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {run.outputs.map((out) => (
            <div
              key={out.model}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-4"
            >
              <div>
                <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="font-mono text-xs font-semibold text-slate-100">{out.model}</span>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-400">{out.latencyMs} ms</span>
                    {out.tokens !== undefined && (
                      <span className="text-slate-500">{out.tokens} tok</span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] ${
                        out.ok
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-amber-500/15 text-amber-300"
                      }`}
                    >
                      {out.ok ? "Online" : "Timeout/Error"}
                    </span>
                  </div>
                </div>
                {out.ok ? (
                  <p className="whitespace-pre-wrap text-sm text-slate-200">{out.content}</p>
                ) : (
                  <p className="text-xs text-amber-300">{out.error}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
