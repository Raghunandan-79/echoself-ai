import { NextRequest, NextResponse } from "next/server";
import { clearAvatarMessages, listAvatarMessages } from "@/lib/avatar-store";

export async function GET(req: NextRequest) {
  const avatarId = (req.nextUrl.searchParams.get("avatarId") || "").trim() || undefined;
  return NextResponse.json({ ok: true, messages: listAvatarMessages(avatarId) });
}

export async function DELETE(req: NextRequest) {
  const avatarId = (req.nextUrl.searchParams.get("avatarId") || "").trim() || undefined;
  clearAvatarMessages(avatarId);
  return NextResponse.json({ ok: true });
}
