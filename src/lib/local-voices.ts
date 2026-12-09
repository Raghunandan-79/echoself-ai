import fs from "node:fs";
import path from "node:path";
import { getUploadsDir } from "./db";
import type { LocalVoiceClone } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const LOCAL_CLONES_FILE = path.join(DATA_DIR, "local_clones.json");

function ensureFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(LOCAL_CLONES_FILE)) {
    fs.writeFileSync(LOCAL_CLONES_FILE, "[]", "utf-8");
  }
}

export function listLocalClones(): LocalVoiceClone[] {
  ensureFile();
  try {
    const raw = fs.readFileSync(LOCAL_CLONES_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalVoiceClone[]) : [];
  } catch {
    return [];
  }
}

export function getLocalClone(voiceId: string): LocalVoiceClone | undefined {
  return listLocalClones().find((v) => v.voice_id === voiceId);
}

export function saveLocalClone(clone: LocalVoiceClone): LocalVoiceClone {
  ensureFile();
  const all = listLocalClones().filter((v) => v.voice_id !== clone.voice_id);
  all.unshift(clone);
  const tmp = `${LOCAL_CLONES_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(all, null, 2), "utf-8");
  fs.renameSync(tmp, LOCAL_CLONES_FILE);
  return clone;
}

export function deleteLocalClone(voiceId: string): boolean {
  ensureFile();
  const all = listLocalClones();
  const target = all.find((v) => v.voice_id === voiceId);
  if (!target) return false;

  if (target.audioFileName) {
    const audioPath = path.join(getUploadsDir(), path.basename(target.audioFileName));
    if (fs.existsSync(audioPath)) {
      fs.unlinkSync(audioPath);
    }
  }
  const next = all.filter((v) => v.voice_id !== voiceId);
  const tmp = `${LOCAL_CLONES_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), "utf-8");
  fs.renameSync(tmp, LOCAL_CLONES_FILE);
  return true;
}
