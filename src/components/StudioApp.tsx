"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AudioLines, Clock, Mic, ShieldCheck, Sparkles, UserCheck, Wand2 } from "lucide-react";
import type {
  DgxVoiceClone,
  DgxVoiceCloneLimits,
  DgxVoicePreset,
  LocalVoiceClone,
  StudioRun,
  VoiceAvatarProfile,
} from "@/lib/types";
import AvatarTab from "./AvatarTab";
import DirectorTab from "./DirectorTab";
import { FlashlightTracker } from "./FlashlightCard";
import ModelsTab, { type ModelsSnapshot } from "./ModelsTab";
import PlaygroundTab from "./PlaygroundTab";
import ProfilesTab from "./ProfilesTab";
import ReportTab from "./ReportTab";

type TabId = "avatar" | "profiles" | "director" | "arena" | "report" | "models";

export default function StudioApp() {
  const [tab, setTab] = useState<TabId>("avatar");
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
      id: "avatar",
      label: "Digital Avatar",
      icon: <UserCheck className="h-3.5 w-3.5" />,
    },
    {
      id: "profiles",
      label: "My Voices",
      badge: localClones.length,
      icon: <Mic className="h-3.5 w-3.5" />,
    },
    {
      id: "director",
      label: "Voiceover Studio",
      icon: <Wand2 className="h-3.5 w-3.5" />,
    },
    {
      id: "arena",
      label: "Script Lab",
      icon: <Sparkles className="h-3.5 w-3.5" />,
    },
    {
      id: "report",
      label: "History",
      badge: runs.length > 0 ? runs.length : undefined,
      icon: <Clock className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div className="min-h-screen text-slate-100">
      <FlashlightTracker />

      {/* Frosted floating top header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#05080f]/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-3">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-300 via-emerald-400 to-teal-600 text-slate-950 shadow-[0_0_24px_rgba(52,211,153,0.28)]">
              <AudioLines className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold tracking-tight text-white">EchoSelf</h1>
                <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-slate-300">
                  Studio
                </span>
              </div>
              <p className="text-[11px] text-slate-400">Private AI Voice Workspace</p>
            </div>
          </div>

          {/* Frosted Pill Navigation */}
          <nav
            aria-label="Primary sections"
            className="glass-pill flex items-center gap-1 rounded-full border border-white/[0.09] p-1"
          >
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
                      : "text-slate-300 hover:bg-white/[0.07] hover:text-white"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-full px-1.5 text-[10px] font-semibold ${
                        active ? "bg-slate-950/15 text-slate-900" : "bg-white/10 text-slate-300"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Local Privacy Indicator + Diagnostics Icon */}
          <div className="flex items-center gap-2">
            <div
              title="All private voice clones are stored and generated exclusively on this laptop"
              className="hidden items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-medium text-emerald-300 sm:flex"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              On This Laptop
            </div>
            <button
              type="button"
              onClick={() => setTab("models")}
              title="Engine Diagnostics"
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

      {/* Architectural nested-container workspace shell */}
      <div className="mx-auto max-w-6xl px-3 sm:px-5">
        <div className="rail-frame min-h-[calc(100vh-64px)] border-x border-white/[0.05] px-4 py-8 sm:px-7">
          {/* Subtle top corner ticks */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -left-[1px] top-0 h-2.5 w-2.5 border-l border-t border-emerald-400/40"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-[1px] top-0 h-2.5 w-2.5 border-r border-t border-emerald-400/40"
          />

          <main>
            {tab === "avatar" && (
              <AvatarTab
                localClones={localClones}
                dgxClones={dgxClones}
                dgxPresets={dgxPresets}
              />
            )}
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
      </div>
    </div>
  );
}
