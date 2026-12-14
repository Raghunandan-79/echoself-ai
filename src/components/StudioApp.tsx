"use client";

import { useCallback, useEffect, useState } from "react";
import CompanionPicker from "./CompanionPicker";
import ui from "./Studio.module.css";
import { Activity, AudioLines, Clock, Mic, Sparkles, UserCheck, Wand2 } from "lucide-react";
import type {
  DgxVoiceClone,
  DgxVoiceCloneLimits,
  DgxVoicePreset,
  LocalVoiceClone,
  StudioRun,
  VoiceAvatarProfile,
} from "@/lib/types";
import dynamic from "next/dynamic";
import DirectorTab from "./DirectorTab";
import { FlashlightTracker } from "./FlashlightCard";
import ModelsTab, { type ModelsSnapshot } from "./ModelsTab";
import PlaygroundTab from "./PlaygroundTab";
import ProfilesTab from "./ProfilesTab";
import ReportTab from "./ReportTab";

type TabId = "avatar" | "profiles" | "director" | "arena" | "report" | "models";

const AvatarTab = dynamic(() => import("./AvatarTab"), {
  loading: () => <p role="status">Opening chat...</p>,
});

export default function StudioApp() {
  const [tab, setTab] = useState<TabId>("avatar");
  const [chatId, setChatId] = useState("");
  function switchTab(next: TabId) {
    setChatId("");
    setTab(next);
  }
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
      label: "Companions",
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
    <div className={ui.shell}>
      <FlashlightTracker />

      <header className={ui.header}>
        <div className={ui.bar}>
          <button className={ui.brand} onClick={() => switchTab("avatar")} aria-label="EchoSelf home">
            <AudioLines size={29} strokeWidth={2.5} />EchoSelf
          </button>
          <nav className={ui.nav} aria-label="Studio">
            {navItems.map(item => (
              <button key={item.id} onClick={() => switchTab(item.id)}
                aria-current={tab === item.id ? "page" : undefined}>
                {item.icon}{item.label}
              </button>
            ))}
          </nav>
          <button className={ui.diagnostics} title="Engine diagnostics" aria-label="Engine diagnostics"
            aria-pressed={tab === "models"} onClick={() => switchTab("models")}><Activity size={19}/></button>
        </div>
      </header>
      <main className={ui.main}>
            {tab === "avatar" && !chatId && <CompanionPicker onChat={setChatId} />}
            {tab === "avatar" && chatId && (
              <AvatarTab initialAvatarId={chatId} onBack={() => setChatId("")}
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
  );
}
