"use client";

import { useCallback, useEffect, useState } from "react";
import { Clapperboard, Cpu, FileText, Server, UserCheck } from "lucide-react";
import type { StudioRun, VoiceAvatarProfile } from "@/lib/types";
import DirectorTab from "./DirectorTab";
import ModelsTab, { type ModelsSnapshot } from "./ModelsTab";
import PlaygroundTab from "./PlaygroundTab";
import ProfilesTab from "./ProfilesTab";
import ReportTab from "./ReportTab";

type TabId = "director" | "arena" | "profiles" | "models" | "report";

export default function StudioApp() {
  const [tab, setTab] = useState<TabId>("director");
  const [profiles, setProfiles] = useState<VoiceAvatarProfile[]>([]);
  const [runs, setRuns] = useState<StudioRun[]>([]);
  const [snapshot, setSnapshot] = useState<ModelsSnapshot | null>(null);

  const loadProfiles = useCallback(async () => {
    const res = await fetch("/api/profiles", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { profiles: VoiceAvatarProfile[] };
      setProfiles(data.profiles || []);
    }
  }, []);

  const loadRuns = useCallback(async () => {
    const res = await fetch("/api/runs", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { runs: StudioRun[] };
      setRuns(data.runs || []);
    }
  }, []);

  const loadModels = useCallback(async (probe = false) => {
    const res = await fetch(`/api/models${probe ? "?probe=1" : ""}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as ModelsSnapshot;
      setSnapshot(data);
    }
  }, []);

  useEffect(() => {
    void loadProfiles();
    void loadRuns();
    void loadModels(false);
  }, [loadProfiles, loadRuns, loadModels]);

  const handleDeleteRun = async (id: string) => {
    await fetch(`/api/runs?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    void loadRuns();
  };

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "director", label: "Cross-Modal Director", icon: <Clapperboard className="h-4 w-4" /> },
    { id: "arena", label: "DGX Multi-Model Arena", icon: <Cpu className="h-4 w-4" /> },
    { id: "profiles", label: `Profiles (${profiles.length})`, icon: <UserCheck className="h-4 w-4" /> },
    { id: "models", label: "Models & Cache", icon: <Server className="h-4 w-4" /> },
    { id: "report", label: "Report & History", icon: <FileText className="h-4 w-4" /> },
  ];

  const cachedCount = snapshot?.localCache.models.filter((m) => m.cached).length ?? 0;
  const dgxCount = snapshot?.dgx.models.length ?? 0;

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100">
      <header className="border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
                E
              </span>
              <h1 className="text-lg font-bold tracking-tight text-white">Echoself-AI Studio</h1>
              <span className="rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-medium text-blue-300">
                Next.js + Bun + College DGX
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Full-stack cross-modal voice, acoustic matching &amp; digital avatar orchestration
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-slate-300">
              DGX Models: <strong className="text-blue-400">{dgxCount}</strong>
            </span>
            <span className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-slate-300">
              Local Cached: <strong className="text-emerald-400">{cachedCount}</strong>
            </span>
          </div>
        </div>

        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-5 pb-2">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                tab === item.id
                  ? "bg-blue-600 text-white"
                  : "text-slate-400 hover:bg-slate-900 hover:text-slate-100"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-6">
        {tab === "director" && (
          <DirectorTab profiles={profiles} onRunCreated={(r) => setRuns((prev) => [r, ...prev])} />
        )}
        {tab === "arena" && (
          <PlaygroundTab onRunCreated={(r) => setRuns((prev) => [r, ...prev])} />
        )}
        {tab === "profiles" && <ProfilesTab profiles={profiles} onChanged={loadProfiles} />}
        {tab === "models" && <ModelsTab snapshot={snapshot} onRefresh={loadModels} />}
        {tab === "report" && (
          <ReportTab
            runs={runs}
            snapshot={snapshot}
            profilesCount={profiles.length}
            onDeleteRun={handleDeleteRun}
          />
        )}
      </main>
    </div>
  );
}
