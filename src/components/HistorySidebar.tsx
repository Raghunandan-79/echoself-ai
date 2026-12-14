"use client";

import { AudioLines, MessageCircle, PanelLeftClose, ScrollText } from "lucide-react";
import { useId } from "react";
import type { AvatarConversationSummary, StudioRun } from "@/lib/types";
import styles from "./HistorySidebar.module.css";

type Props = {
  conversations: AvatarConversationSummary[];
  runs: StudioRun[];
  activeChat: string;
  activeRun: string | undefined;
  error: boolean;
  loading: boolean;
  openChat: (id: string) => void;
  openRun: (id: string) => void;
  close: () => void;
};

export function runKind(mode: StudioRun["mode"]) {
  if (mode === "director") return "Voiceover";
  if (mode === "avatar") return "Avatar";
  return "Script";
}

const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

export default function HistorySidebar({
  conversations, runs, activeChat, activeRun, error, loading, openChat, openRun, close,
}: Props) {
  const headingId = useId();
  return (
    <nav className={styles.sidebar} aria-labelledby={headingId}>
      <div className={styles.heading}>
        <h2 id={headingId}>History</h2>
        <button type="button" onClick={close} aria-label="Hide history" title="Hide history">
          <PanelLeftClose size={19} />
        </button>
      </div>
      <div className={styles.scroll}>
        {loading && <p role="status" className={styles.note}>Loading history…</p>}
        {error && <p role="status" className={styles.note}>Some history couldn’t be loaded.</p>}
        <section aria-label="Conversations">
          <h3>Conversations</h3>
          {!loading && !conversations.length && !error && <p className={styles.note}>No conversations yet.</p>}
          <ul>
            {conversations.map(chat => (
              <li key={chat.avatarId}>
                <button type="button" onClick={() => openChat(chat.avatarId)}
                  aria-current={activeChat === chat.avatarId ? "page" : undefined} title={chat.title}>
                  <MessageCircle size={16} />
                  <span className={styles.entry}>
                    <strong>{chat.title}</strong>
                    <small>{chat.name}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section aria-label="Creations">
          <h3>Creations</h3>
          {!loading && !runs.length && !error && <p className={styles.note}>No saved creations yet.</p>}
          <ul>
            {runs.map(run => (
              <li key={run.id}>
                <button type="button" onClick={() => openRun(run.id)}
                  aria-current={activeRun === run.id ? "page" : undefined} title={run.prompt}>
                  {run.mode === "director" ? <AudioLines size={16} /> : <ScrollText size={16} />}
                  <span className={styles.entry}>
                    <strong>{run.prompt.trim() || runKind(run.mode)}</strong>
                    <small>
                      {runKind(run.mode)}
                      {Number.isFinite(Date.parse(run.createdAt)) && <> · {shortDate.format(new Date(run.createdAt))}</>}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </nav>
  );
}
