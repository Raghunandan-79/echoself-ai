import fs from "node:fs";
import path from "node:path";
import { getUploadsDir } from "./db";
import { isPreset, presets } from "./avatar-presets";
import type { AvatarMessage, AvatarProfile, PersonalMemory } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const AVATARS_FILE = path.join(DATA_DIR, "avatars.json");
const MEMORIES_FILE = path.join(DATA_DIR, "memories.json");
const CONVERSATIONS_FILE = path.join(DATA_DIR, "avatar_conversations.json");

function readJsonArray<T>(filePath: string): T[] {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonArray<T>(filePath: string, items: T[]): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(items, null, 2), "utf-8");
  fs.renameSync(tmp, filePath);
}

// --- Avatars ---
export function listAvatars(): AvatarProfile[] {
  const saved = readJsonArray<AvatarProfile>(AVATARS_FILE);
  return [
    ...saved.map(avatar => {
      const preset = presets.find(item => item.id === avatar.id);
      return preset ? { ...avatar, personalityPrompt: preset.personalityPrompt } : avatar;
    }),
    ...presets.filter(preset => !saved.some(avatar => avatar.id === preset.id)),
  ];
}

export function getAvatar(id: string): AvatarProfile | undefined {
  return listAvatars().find((a) => a.id === id);
}

export function saveAvatar(avatar: AvatarProfile): AvatarProfile {
  const all = readJsonArray<AvatarProfile>(AVATARS_FILE).filter((a) => a.id !== avatar.id);
  all.unshift(avatar);
  writeJsonArray(AVATARS_FILE, all);
  return avatar;
}

export function deleteAvatar(id: string): boolean {
  if (isPreset(id)) return false;
  const all = readJsonArray<AvatarProfile>(AVATARS_FILE);
  const target = all.find((a) => a.id === id);
  if (!target) return false;

  const files = [target.photoFileName, ...(target.extraPhotoFileNames ?? [])];
  for (const fname of files) {
    if (!fname) continue;
    const fpath = path.join(getUploadsDir(), path.basename(fname));
    if (fs.existsSync(fpath)) fs.unlinkSync(fpath);
  }
  if (target.sampleVideoUrl) {
    const samplePath = path.join(getUploadsDir(), path.basename(target.sampleVideoUrl));
    if (fs.existsSync(samplePath)) fs.unlinkSync(samplePath);
  }
  writeJsonArray(
    AVATARS_FILE,
    all.filter((a) => a.id !== id),
  );
  return true;
}

// --- Personal Memories ---
export function listMemories(): PersonalMemory[] {
  return readJsonArray<PersonalMemory>(MEMORIES_FILE);
}

export function saveMemory(mem: PersonalMemory): PersonalMemory {
  const all = listMemories().filter((m) => m.id !== mem.id);
  all.unshift(mem);
  writeJsonArray(MEMORIES_FILE, all);
  return mem;
}

export function deleteMemory(id: string): boolean {
  const all = listMemories();
  const next = all.filter((m) => m.id !== id);
  if (next.length === all.length) return false;
  writeJsonArray(MEMORIES_FILE, next);
  return true;
}

export function retrieveRelevantMemories(query: string, limit = 5): PersonalMemory[] {
  const memories = listMemories();
  if (memories.length === 0) return [];

  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  const scored = memories.map((mem, idx) => {
    const hay = `${mem.title} ${mem.content} ${mem.tags.join(" ")}`.toLowerCase();
    let score = 0;
    for (const t of tokens) {
      if (hay.includes(t)) score += 1;
    }
    return { mem, score, recencyBias: memories.length - idx };
  });

  const matching = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  if (matching.length > 0) {
    return matching.slice(0, limit).map((s) => s.mem);
  }
  // If user asks general personal context without keyword overlap, pass only top 2 most recent
  return memories.slice(0, Math.min(2, limit));
}

// --- Avatar Conversations ---
export function listAvatarMessages(avatarId?: string): AvatarMessage[] {
  const all = readJsonArray<AvatarMessage>(CONVERSATIONS_FILE);
  if (!avatarId) return all;
  return all.filter((m) => m.avatarId === avatarId);
}

export function appendAvatarMessage(msg: AvatarMessage): AvatarMessage {
  const all = readJsonArray<AvatarMessage>(CONVERSATIONS_FILE);
  all.push(msg);
  // Keep latest 200 messages cleanly
  writeJsonArray(CONVERSATIONS_FILE, all.slice(-200));
  return msg;
}

export function clearAvatarMessages(avatarId?: string): void {
  if (!avatarId) {
    writeJsonArray(CONVERSATIONS_FILE, []);
    return;
  }
  const all = readJsonArray<AvatarMessage>(CONVERSATIONS_FILE);
  writeJsonArray(
    CONVERSATIONS_FILE,
    all.filter((m) => m.avatarId !== avatarId),
  );
}
