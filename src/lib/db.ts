import fs from "node:fs";
import path from "node:path";
import type { StudioRun, VoiceAvatarProfile } from "./types";

interface StudioDatabase {
  profiles: VoiceAvatarProfile[];
  runs: StudioRun[];
}

const DATA_DIR = path.join(process.cwd(), "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "studio.json");

function ensureDirs() {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function readDb(): StudioDatabase {
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) {
    return { profiles: [], runs: [] };
  }
  try {
    const raw = fs.readFileSync(DB_FILE, "utf-8");
    const parsed = JSON.parse(raw) as Partial<StudioDatabase>;
    return {
      profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
      runs: Array.isArray(parsed.runs) ? parsed.runs : [],
    };
  } catch {
    return { profiles: [], runs: [] };
  }
}

function writeDb(db: StudioDatabase) {
  ensureDirs();
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), "utf-8");
  fs.renameSync(tmp, DB_FILE);
}

export function getUploadsDir(): string {
  ensureDirs();
  return UPLOADS_DIR;
}

export function listProfiles(): VoiceAvatarProfile[] {
  return readDb().profiles;
}

export function getProfile(id: string): VoiceAvatarProfile | undefined {
  return readDb().profiles.find((p) => p.id === id);
}

export function createProfile(profile: VoiceAvatarProfile): VoiceAvatarProfile {
  const db = readDb();
  db.profiles.unshift(profile);
  writeDb(db);
  return profile;
}

export function deleteProfile(id: string): boolean {
  const db = readDb();
  const target = db.profiles.find((p) => p.id === id);
  if (!target) return false;
  for (const fname of [target.audioFileName, target.avatarFileName]) {
    if (fname) {
      const fpath = path.join(UPLOADS_DIR, path.basename(fname));
      if (fs.existsSync(fpath)) fs.unlinkSync(fpath);
    }
  }
  db.profiles = db.profiles.filter((p) => p.id !== id);
  writeDb(db);
  return true;
}

export function listRuns(): StudioRun[] {
  return readDb().runs;
}

export function addRun(run: StudioRun): StudioRun {
  const db = readDb();
  db.runs.unshift(run);
  db.runs = db.runs.slice(0, 100);
  writeDb(db);
  return run;
}

export function deleteRun(id: string): boolean {
  const db = readDb();
  const before = db.runs.length;
  db.runs = db.runs.filter((r) => r.id !== id);
  if (db.runs.length === before) return false;
  writeDb(db);
  return true;
}
