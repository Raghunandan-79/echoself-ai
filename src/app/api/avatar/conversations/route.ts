import { NextRequest, NextResponse } from "next/server";
import { clearAvatarMessages, listAvatarMessages, listAvatars } from "@/lib/avatar-store";
import type { AvatarConversationSummary } from "@/lib/types";

export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.has("summary")) {
    const summaries = new Map<string, AvatarConversationSummary>();
    const names = new Map(listAvatars().map(avatar => [avatar.id, avatar.name]));
    for (const message of listAvatarMessages()) {
      const name = names.get(message.avatarId);
      if (!name) continue;
      const previous = summaries.get(message.avatarId);
      const title = message.role === "user" && message.text.trim()
        ? message.text.trim().replace(/\s+/g, " ").slice(0, 100)
        : previous?.title || `Chat with ${name}`;
      summaries.set(message.avatarId, {
        avatarId: message.avatarId, name, title, updatedAt: message.createdAt,
      });
    }
    const conversations = [...summaries.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return NextResponse.json({ ok: true, conversations });
  }
  const avatarId = (req.nextUrl.searchParams.get("avatarId") || "").trim() || undefined;
  return NextResponse.json({ ok: true, messages: listAvatarMessages(avatarId) });
}

export async function DELETE(req: NextRequest) {
  const avatarId = (req.nextUrl.searchParams.get("avatarId") || "").trim() || undefined;
  clearAvatarMessages(avatarId);
  return NextResponse.json({ ok: true });
}
