"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import CompanionPicker from "./CompanionPicker";
import ui from "./Studio.module.css";
import { Activity, AudioLines, Mic, PanelLeft, Sparkles, UserCheck, Wand2 } from "lucide-react";
import type {
  AvatarConversationSummary,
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
import HistorySidebar from "./HistorySidebar";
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
  const [runId, setRunId] = useState("");
  const [historyOpen, setHistoryOpen] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState(false);
  const [conversations, setConversations] = useState<AvatarConversationSummary[]>([]);
  const historyDialog = useRef<HTMLDialogElement>(null);
  const historyToggle = useRef<HTMLButtonElement>(null);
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
    if (!res.ok) throw new Error("Could not load creations");
    const data = (await res.json()) as { runs: StudioRun[] };
    setRuns(data.runs || []);
  }, []);

  const loadConversations = useCallback(async () => {
    const res = await fetch("/api/avatar/conversations?summary=1", { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load conversations");
    const data = (await res.json()) as { conversations: AvatarConversationSummary[] };
    setConversations(data.conversations || []);
  }, []);

  const refreshConversations = useCallback(() => {
    void loadConversations().catch(() => setHistoryError(true));
  }, [loadConversations]);

  useEffect(() => {
    void Promise.allSettled([loadRuns(), loadConversations()]).then(results => {
      setHistoryError(results.some(result => result.status === "rejected"));
      setHistoryLoading(false);
    });
    window.addEventListener("focus", refreshConversations);
    return () => window.removeEventListener("focus", refreshConversations);
  }, [loadRuns, loadConversations, refreshConversations]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 901px)");
    const closeMobileMenu = () => {
      if (desktop.matches) historyDialog.current?.close();
    };
    desktop.addEventListener("change", closeMobileMenu);
    return () => desktop.removeEventListener("change", closeMobileMenu);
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
    void loadModels(false);
  }, [loadProfiles, loadLocalClones, loadVoiceClones, loadModels]);

  const handleDeleteRun = async (id: string) => {
    const response = await fetch(`/api/runs?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!response.ok && response.status !== 404) throw new Error("Could not remove creation");
    setRuns(prev => prev.filter(run => run.id !== id));
  };

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    {
      id: "avatar",
      label: "Companions",
      icon: <UserCheck className="h-3.5 w-3.5" />,
    },
    {
      id: "profiles",
      label: "My Voices",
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
  ];

  const openChat = (id: string) => {
    setTab("avatar");
    setChatId(id);
    historyDialog.current?.close();
  };

  const openRun = (id: string) => {
    switchTab("report");
    setRunId(id);
    historyDialog.current?.close();
  };

  const activeRun = runs.find(run => run.id === runId) ?? runs[0];
  const sidebarProps = {
    conversations, runs, openChat, openRun,
    error: historyError, loading: historyLoading, activeChat: chatId,
    activeRun: tab === "report" ? activeRun?.id : undefined,
  };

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
          <div className={ui.headerActions}>
            <button type="button" className={`${ui.historySwitch} ${ui.desktopHistoryToggle}`} ref={historyToggle}
              aria-expanded={historyOpen} onClick={() => setHistoryOpen(value => !value)}>
              <PanelLeft size={16} /> History
            </button>
            <button type="button" className={`${ui.historySwitch} ${ui.mobileHistoryToggle}`} aria-haspopup="dialog"
              onClick={() => historyDialog.current?.showModal()}>
              <PanelLeft size={16} /> History
            </button>
            <button className={ui.diagnostics} title="Engine diagnostics" aria-label="Engine diagnostics"
              aria-pressed={tab === "models"} onClick={() => switchTab("models")}><Activity size={19}/></button>
          </div>
        </div>
      </header>
      <div className={ui.workspace} data-history={historyOpen}>
        {historyOpen && (
          <aside className={ui.historyRail}>
            <HistorySidebar {...sidebarProps} close={() => {
              setHistoryOpen(false);
              historyToggle.current?.focus();
            }} />
          </aside>
        )}
        <main className={ui.main}>
            {tab === "avatar" && !chatId && <CompanionPicker onChat={setChatId} />}
            {tab === "avatar" && chatId && (
              <AvatarTab key={chatId} initialAvatarId={chatId} onBack={() => setChatId("")}
                onHistoryChanged={refreshConversations}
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
                key={activeRun?.id}
                run={activeRun}
                runs={runs}
                snapshot={snapshot}
                profilesCount={profiles.length}
                onDeleteRun={handleDeleteRun}
              />
            )}
            {tab === "models" && <ModelsTab snapshot={snapshot} onRefresh={loadModels} />}
        </main>
      </div>
      <dialog ref={historyDialog} className={ui.historyDrawer} aria-label="History">
        <HistorySidebar {...sidebarProps} close={() => historyDialog.current?.close()} />
      </dialog>
    </div>
  );
}
