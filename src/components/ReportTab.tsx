"use client";

import { Download, Trash2 } from "lucide-react";
import type { StudioRun } from "@/lib/types";
import type { ModelsSnapshot } from "./ModelsTab";

export default function ReportTab({
  runs,
  snapshot,
  profilesCount,
  onDeleteRun,
}: {
  runs: StudioRun[];
  snapshot: ModelsSnapshot | null;
  profilesCount: number;
  onDeleteRun: (id: string) => void;
}) {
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">History</h2>
          <p className="mt-1 text-sm text-slate-400">
            Replay past voiceovers, download audio clips, or review generated scripts.
          </p>
        </div>
        {runs.length > 0 && (
          <button
            type="button"
            onClick={downloadSummary}
            className="flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.08]"
          >
            <Download className="h-3.5 w-3.5" /> Export Log
          </button>
        )}
      </div>

      {runs.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-12 text-center text-sm text-slate-400">
          No creations yet. Head to <strong>Voiceover Studio</strong> or{" "}
          <strong>Script Lab</strong> to generate your first piece.
        </div>
      ) : (
        <div className="space-y-3">
          {runs.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 transition hover:border-white/[0.14]"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium capitalize text-emerald-300">
                      {r.mode === "director"
                        ? "Voiceover"
                        : r.mode === "avatar"
                          ? "Avatar"
                          : "Script Lab"}
                    </span>
                    {r.dgxVoiceLabel && (
                      <span className="rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11px] text-slate-300">
                        {r.dgxVoiceLabel}
                      </span>
                    )}
                    <span className="text-slate-500">
                      {new Date(r.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-white">{r.prompt}</p>
                  {r.generatedScript && (
                    <p className="text-xs leading-relaxed text-slate-300">{r.generatedScript}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteRun(r.id)}
                  title="Remove from history"
                  className="rounded-full p-2 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {r.synthesizedAudioUrl && (
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.06] bg-black/25 p-2.5">
                  <audio controls src={r.synthesizedAudioUrl} className="h-8 flex-1" />
                  <a
                    href={r.synthesizedAudioUrl}
                    download
                    className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-[11px] text-white hover:bg-white/20"
                  >
                    <Download className="h-3 w-3" /> Save
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
