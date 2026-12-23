import type { Interview, Review } from "./pitch";

export type Progress = {
  done: boolean;
  work?: boolean;
  proof?: boolean;
  note: string;
};
export type Entry = {
  id: string;
  payload: Interview;
  voice: string;
  question?: string;
  review?: Review;
  progress: Progress[];
  source?: string;
  local?: boolean;
};
export type RecordEntry = Entry & {
  created: number;
  updated: number;
  events: { time: number; label: string }[];
};

let connection: Promise<IDBDatabase> | undefined;
function database() {
  return (connection ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("EchoSelf-Pitch", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("sessions", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
export async function historyList(): Promise<RecordEntry[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const request = db.transaction("sessions").objectStore("sessions").getAll();
    request.onsuccess = () =>
      resolve(request.result.sort((a, b) => b.updated - a.updated));
    request.onerror = () => reject(request.error);
  });
}
// Serialize the snapshot and its activity in one read-modify-write transaction.
export async function archive(entry: Entry | string) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("sessions", "readwrite"),
      store = tx.objectStore("sessions");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    if (typeof entry === "string") {
      store.delete(entry);
      return;
    }
    const request = store.get(entry.id);
    request.onsuccess = () => {
      const prev: RecordEntry | undefined = request.result,
        time = Date.now();
      const events = prev?.events ?? [];
      const add = (label: string) => events.push({ label, time });
      if (!prev) add("Pitch saved");
      if (entry.payload.rounds.length > (prev?.payload.rounds.length ?? 0))
        add("Answer " + entry.payload.rounds.length + " saved");
      if (entry.question && entry.question !== prev?.question)
        add("Question " + (entry.payload.rounds.length + 1) + " received");
      if (entry.review && (!prev?.review || prev.local !== entry.local))
        add(entry.local ? "Local review saved" : "AI feedback received");
      else if (entry.review)
        entry.progress.forEach((p, i) => {
          const old = prev?.progress[i];
          if (old?.done !== p.done)
            add("Task " + (i + 1) + (p.done ? " completed" : " reopened"));
          else if (old?.work !== p.work || old?.proof !== p.proof)
            add("Task " + (i + 1) + " progress changed");
          else if (
            old.note !== p.note &&
            events.at(-1)?.label !== "Task " + (i + 1) + " note edited"
          )
            add("Task " + (i + 1) + " note edited");
        });
      store.put({
        ...entry,
        events,
        created: prev?.created ?? time,
        updated: Math.max(time, (prev?.updated ?? 0) + 1),
      });
    };
  });
}

export async function remote(method: string, body?: unknown) {
  const name = "studio.history.key";
  const key = localStorage.getItem(name) || crypto.randomUUID();
  localStorage.setItem(name, key);
  const response = await fetch("/api/pitch/history", {
    method,
    headers: { "x-studio-key": key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw Error((await response.json().catch(()=>null))?.error||"History unavailable");
  return response.json();
}
const pending = "studio.delete.";
export async function removePitch(id: string) {
  localStorage.setItem(pending + id, "1");
  await archive(id);
}
let syncing: Promise<unknown> = Promise.resolve();
export function mergeHistory() {
  const next = syncing.then(syncOnce, syncOnce);
  syncing = next;
  return next;
}
async function syncOnce() {
  for (const key of Object.keys(localStorage).filter((k) =>
    k.startsWith(pending),
  )) {
    const id = key.slice(pending.length);
    await archive(id);
    await remote("DELETE", { id });
    localStorage.removeItem(key);
  }
  const rows: RecordEntry[] = await remote("GET");
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("sessions", "readwrite"),
      store = tx.objectStore("sessions");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    for (const row of rows) {
      if (localStorage.getItem(pending + row.id)) continue;
      const request = store.get(row.id);
      request.onsuccess = () => {
        if (!request.result || request.result.updated < row.updated)
          store.put(row);
      };
    }
  });
  const local = await historyList();
  for (const row of local)
    if (
      !localStorage.getItem(pending + row.id) &&
      !rows.some((r) => r.id === row.id && r.updated >= row.updated)
    )
      await remote("PUT", row);
  return local;
}
