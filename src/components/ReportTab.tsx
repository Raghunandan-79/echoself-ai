"use client";

import { Download, FileText, Trash2 } from "lucide-react";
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
  const buildMarkdownReport = () => {
    const dgxLines =
      snapshot?.dgx.models
        .map((m) => `- \`${m.id}\` (${m.ownedBy}) — status: ${m.status ?? "listed"}`)
        .join("\n") || "- Not loaded";

    const cachedLines =
      snapshot?.localCache.models
        .filter((m) => m.cached)
        .map((m) => `- \`${m.hfRepo}\` (${m.category.toUpperCase()}, ${m.sizeMb} MB)`)
        .join("\n") || "- None";

    return [
      "# Echoself-AI Studio — Full-Stack Build & Readiness Report",
      `Generated: ${new Date().toISOString()}`,
      "",
      "## 1. What Is Made",
      "- Initialized a full-stack Next.js 16 + TypeScript + Tailwind CSS project managed with Bun.",
      "- Implemented server-side College DGX OpenAI-compatible client (`src/lib/dgx.ts`) with `.env.local` secret isolation.",
      "- Built Cross-Modal Director (`/api/director`), Multi-Model Arena (`/api/chat`), Voice & Avatar Profile Manager with PCM WAV acoustic room-noise analysis (`/api/profiles`, `src/lib/wav.ts`), Live Model Fleet Monitor (`/api/models`), and Persistent History (`data/studio.json`).",
      `- Saved Profiles: ${profilesCount} | Saved Pipeline Runs: ${runs.length}`,
      "",
      "## 2. College DGX Models Integrated",
      dgxLines,
      "",
      "## 3. Local Cached Audio/STT Models Detected",
      cachedLines,
      "",
      "## 4. What Is Needed Next",
      "1. Expose or deploy a **Voice Cloning TTS endpoint** (`Qwen3-TTS 1.7B` / `Chatterbox`) and **Whisper STT endpoint** (`whisper-large-v3-turbo`) on DGX—or wire a local Python FastAPI audio worker to use the locally cached weights.",
      "2. Update the laptop **NVIDIA Driver** (`511.65` -> CUDA 12.x driver) so the RTX 3050 4 GB GPU can run local `Qwen3-TTS 0.6B` / `Whisper` without CPU fallback.",
      "3. Add a **Digital Avatar lip-sync renderer endpoint** (`MuseTalk 1.5` or `LatentSync`) on the college DGX (or free Kaggle/Colab GPU) for HD MP4 video output.",
      "4. Implement the Python DSP & alignment modules (`acoustic_match.py`, `viseme_align.py`, `fidelity_verifier.py`, `watermark.py`) and run the 50-clip ablation benchmark (`MCD`, `PESQ`, `WER`, `Cosine Sim`, `LSE-D`).",
    ].join("\n");
  };

  const downloadReport = () => {
    const md = buildMarkdownReport();
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "PROJECT_REPORT.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <FileText className="h-4 w-4 text-blue-400" />
            Project Report: What Is Made &amp; What Is Needed Next
          </h2>
          <button
            type="button"
            onClick={downloadReport}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
          >
            <Download className="h-3.5 w-3.5" />
            Download Markdown Report
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-4 text-xs">
            <h3 className="mb-2 text-sm font-semibold text-emerald-300">What Is Built Right Now</h3>
            <ul className="list-disc space-y-1.5 pl-4 text-slate-300">
              <li>Bun-managed Next.js 16 App Router full-stack web application + Tailwind CSS.</li>
              <li>
                Secure server-side DGX Gateway client (<code>/api/models</code>,{" "}
                <code>/api/chat</code>, <code>/api/director</code>) wired to all 4 DGX models (
                <code>llama3.1:8b</code>, <code>qwen3-vl:8b-instruct</code>,{" "}
                <code>gpt-oss:20b</code>, <code>qwen3.8-flash-next</code>) with automatic fallback.
              </li>
              <li>
                Server-side PCM WAV Acoustic Analyzer (<code>src/lib/wav.ts</code>) extracting RMS
                dB, peak dB, silence ratio, noise floor, and DSP room-matching presets.
              </li>
              <li>
                Persistent Voice &amp; Avatar Profiles (<code>/api/profiles</code>) with live mic
                recording, file uploads, and run history (<code>data/studio.json</code>).
              </li>
              <li>
                Live scanner of locally cached HuggingFace models (<code>Qwen3-TTS 0.6B/1.7B</code>,{" "}
                <code>Chatterbox</code>, <code>Kokoro-82M</code>, <code>Whisper</code>).
              </li>
            </ul>
          </div>

          <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-4 text-xs">
            <h3 className="mb-2 text-sm font-semibold text-amber-300">What Is Needed Next</h3>
            <ul className="list-disc space-y-1.5 pl-4 text-slate-300">
              <li>
                <strong>Voice &amp; Whisper Execution Bridge:</strong> Add a Python audio worker (or
                DGX endpoints) to synthesize audio from the cached <code>Qwen3-TTS</code> /{" "}
                <code>Chatterbox</code> / <code>Kokoro</code> weights and transcribe via{" "}
                <code>Whisper</code>.
              </li>
              <li>
                <strong>Update Laptop NVIDIA Driver:</strong> Upgrade from <code>511.65</code> (CUDA
                11.6) to a CUDA 12.x driver so RTX 3050 4 GB GPU works with PyTorch.
              </li>
              <li>
                <strong>Digital Avatar Lip-Sync Endpoint:</strong> Host or connect{" "}
                <code>MuseTalk 1.5</code> or <code>LatentSync</code> on the DGX (or free
                Kaggle/Colab GPU) for actual MP4 avatar video rendering.
              </li>
              <li>
                <strong>Signal-Processing &amp; Benchmark Suite:</strong> Implement Blind RIR
                convolution, Viseme DTW/WSOLA, Pareto Reranker, and <code>resemble-perth</code>{" "}
                watermarking + run 50-clip evaluation metrics.
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <h3 className="mb-3 text-sm font-semibold text-white">
          Saved Studio Runs ({runs.length})
        </h3>
        {runs.length === 0 ? (
          <p className="text-xs text-slate-400">
            No runs saved yet. Run the Cross-Modal Director or Multi-Model Arena to record runs.
          </p>
        ) : (
          <div className="space-y-2.5">
            {runs.map((r) => (
              <div
                key={r.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-blue-600/20 px-2 py-0.5 text-[11px] font-medium uppercase text-blue-300">
                      {r.mode}
                    </span>
                    <span className="text-slate-400">
                      {new Date(r.createdAt).toLocaleString()}
                    </span>
                    <span className="text-emerald-400">
                      {r.modelsSucceeded.length}/{r.modelsAttempted.length} models succeeded
                    </span>
                  </div>
                  <p className="mt-1 font-medium text-slate-200">{r.prompt}</p>
                  {r.generatedScript && (
                    <p className="mt-1 line-clamp-2 text-slate-400">{r.generatedScript}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteRun(r.id)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
