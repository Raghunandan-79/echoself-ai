"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AudioLines, Clock, Mic, ShieldCheck, Sparkles, Wand2 } from "lucide-react";
import type {
  DgxVoiceClone,
  DgxVoiceCloneLimits,
  DgxVoicePreset,
  LocalVoiceClone,
  StudioRun,
  VoiceAvatarProfile,
} from "@/lib/types";
import DirectorTab from "./DirectorTab";
import ModelsTab, { type ModelsSnapshot } from "./ModelsTab";
import PlaygroundTab from "./PlaygroundTab";
import ProfilesTab from "./ProfilesTab";
import ReportTab from "./ReportTab";

type TabId = "profiles" | "director" | "arena" | "report" | "models";

export default function StudioApp() {
  const [tab, setTab] = useState<TabId>("profiles");
  const [profiles, setProfiles] = useState<VoiceAvatarProfile[]>([]);
  const [localClones, setLocalClones] = useState<LocalVoiceClone[]>([]);
  const [dgxClones, setDgxClones] = useState<DgxVoiceClone[]>([]);
  const [dgxLimits, setDgxLimits] = useState<DgxVoiceCloneLimits | undefined>();
  const [dgxPresets, setDgxPresets] = useState<DgxVoicePreset[]>([]);
  const [runs, setRuns] = useState<StudioRun[]>([]);
  const [snapshot, setSnapshot] = useState<ModelsSnapshot | null>(null);

  const loadProfiles = useCallback(async () => {
    const res = await fetch("/api/profiles", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { profiles: VoiceAvatarProfile[] };
      setProfiles(data.profiles || []);
    }
  }, []);

  const loadLocalClones = useCallback(async () => {
    const res = await fetch("/api/local-voice/clones", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { voices?: LocalVoiceClone[] };
      setLocalClones(data.voices || []);
    }
  }, []);

  const loadVoiceClones = useCallback(async () => {
    const res = await fetch("/api/voice/clones", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as {
        voices?: DgxVoiceClone[];
        limits?: DgxVoiceCloneLimits;
        presets?: DgxVoicePreset[];
      };
      setDgxClones(data.voices || []);
      setDgxLimits(data.limits);
      setDgxPresets(data.presets || []);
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
    void loadLocalClones();
    void loadVoiceClones();
    void loadRuns();
    void loadModels(false);
  }, [loadProfiles, loadLocalClones, loadVoiceClones, loadRuns, loadModels]);

  const handleDeleteRun = async (id: string) => {
    await fetch(`/api/runs?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    void loadRuns();
  };

  const navItems: Array<{ id: TabId; label: string; badge?: number; icon: React.ReactNode }> = [
    {
      id: "profiles",
      label: "My Voices",
      badge: localClones.length,
      icon: <Mic className="h-4 w-4" />,
    },
    {
      id: "director",
      label: "Voiceover Studio",
      icon: <Wand2 className="h-4 w-4" />,
    },
    {
      id: "arena",
      label: "Script Lab",
      icon: <Sparkles className="h-4 w-4" />,
    },
    {
      id: "report",
      label: "History",
      badge: runs.length > 0 ? runs.length : undefined,
      icon: <Clock className="h-4 w-4" />,
    },
  ];

  return (
    <div className="min-h-screen text-slate-100">
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#070a12]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-3.5">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950 shadow-lg shadow-emerald-500/20">
              <AudioLines className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">EchoSelf</h1>
                <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-slate-300">
                  Studio
                </span>
              </div>
              <p className="text-[11px] text-slate-400">Private voice cloning &amp; AI speech</p>
            </div>
          </div>

          {/* Primary Pill Navigation */}
          <nav className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] p-1">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-white text-slate-950 shadow-sm"
                      : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                        active ? "bg-slate-900/15 text-slate-900" : "bg-white/10 text-slate-300"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Privacy Status + Discreet System Button */}
          <div className="flex items-center gap-2">
            <div
              title="All your private voice clones stay exclusively on this laptop"
              className="hidden items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-medium text-emerald-300 sm:flex"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              On This Laptop
            </div>
            <button
              type="button"
              onClick={() => setTab("models")}
              title="Engine Status & Diagnostics"
              className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                tab === "models"
                  ? "border-white/30 bg-white text-slate-950"
                  : "border-white/[0.08] bg-white/[0.03] text-slate-400 hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-7">
        {tab === "profiles" && (
          <ProfilesTab
            profiles={profiles}
            localClones={localClones}
            dgxClones={dgxClones}
            dgxLimits={dgxLimits}
            dgxPresets={dgxPresets}
            onChanged={loadProfiles}
            onLocalClonesChanged={loadLocalClones}
            onClonesChanged={loadVoiceClones}
          />
        )}
        {tab === "director" && (
          <DirectorTab
            profiles={profiles}
            localClones={localClones}
            dgxClones={dgxClones}
            dgxPresets={dgxPresets}
            onRunCreated={(r) => setRuns((prev) => [r, ...prev])}
          />
        )}
        {tab === "arena" && (
          <PlaygroundTab onRunCreated={(r) => setRuns((prev) => [r, ...prev])} />
        )}
        {tab === "report" && (
          <ReportTab
            runs={runs}
            snapshot={snapshot}
            profilesCount={profiles.length}
            onDeleteRun={handleDeleteRun}
          />
        )}
        {tab === "models" && <ModelsTab snapshot={snapshot} onRefresh={loadModels} />}
      </main>
    </div>
  );
}
