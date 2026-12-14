"use client";

import { Download, Trash2 } from "lucide-react";
import type { StudioRun } from "@/lib/types";
import { GlassCard } from "./FlashlightCard";
import { useState } from "react";
import { runKind } from "./HistorySidebar";
import type { ModelsSnapshot } from "./ModelsTab";

export default function ReportTab({
  run,
  runs,
  snapshot,
  profilesCount,
  onDeleteRun,
}: {
  run?: StudioRun;
  runs: StudioRun[];
  snapshot: ModelsSnapshot | null;
  profilesCount: number;
  onDeleteRun: (id: string) => Promise<void>;
}) {
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");

  const downloadSummary = () => {
    const lines = [
      "# EchoSelf Studio — Activity Summary",
      `Exported: ${new Date().toLocaleString()}`,
      `Total Voiceovers & Scripts: ${runs.length}`,
      `Room Profiles: ${profilesCount}`,
      `Cloud Models Connected: ${snapshot?.dgx.models.length ?? 0}`,
      "",
      ...runs.map(
        (r) =>
          `- [${new Date(r.createdAt).toLocaleString()}] (${r.mode}) ${r.prompt}${
            r.generatedScript ? `\n  Script: ${r.generatedScript}` : ""
          }`,
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "echoself-history.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  async function remove() {
    if (!run || removing) return;
    setRemoving(true);
    setError("");
    try {
      await onDeleteRun(run.id);
    } catch {
      setError("Could not remove this entry. Try again.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl space-y-5" aria-label="Creation details">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm font-medium text-emerald-300">Creations</p>
        {!!runs.length && (
          <button type="button" onClick={downloadSummary}
            className="flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-200 hover:bg-white/10">
            <Download size={15} /> Export log
          </button>
        )}
      </div>

      {run ? (
        <GlassCard className="p-5 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-slate-400">
                {runKind(run.mode)} · {new Date(run.createdAt).toLocaleString()}
              </p>
              <h1 className="mt-3 wrap-anywhere text-xl font-semibold leading-snug text-white sm:text-2xl">
                {run.prompt.trim() || runKind(run.mode)}
              </h1>
              {run.dgxVoiceLabel && <p className="mt-2 text-sm text-slate-400">{run.dgxVoiceLabel}</p>}
            </div>
            <button type="button" onClick={() => void remove()} disabled={removing} aria-label="Remove creation"
              title="Remove creation" className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300">
              <Trash2 size={17} />
            </button>
          </div>
          {error && <p className="mt-3 text-sm text-rose-300" role="alert">{error}</p>}
          {run.generatedScript && <p className="mt-5 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">{run.generatedScript}</p>}
          {run.synthesizedAudioUrl && (
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-white/10 pt-5">
              <audio controls preload="none" src={run.synthesizedAudioUrl} className="w-full max-w-sm" />
              <a href={run.synthesizedAudioUrl} download
                className="flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs text-white hover:bg-white/10">
                <Download size={15} /> Save audio
              </a>
            </div>
          )}
        </GlassCard>
      ) : <p className="text-sm text-slate-400">Select a creation from History to open it.</p>}
    </section>
  );
}
