import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { deleteMemory, listMemories, saveMemory } from "@/lib/avatar-store";

export async function GET() {
  return NextResponse.json({ ok: true, memories: listMemories() });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      title?: string;
      content?: string;
      tags?: string[] | string;
    };
    const title = (body.title || "").trim();
    const content = (body.content || "").trim();
    if (!title || !content) {
      return NextResponse.json(
        { ok: false, error: "Title and content are required." },
        { status: 400 },
      );
    }

    const tags = Array.isArray(body.tags)
      ? body.tags.map((t) => String(t).trim()).filter(Boolean)
      : String(body.tags || "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);

    const memory = saveMemory({
      id: `mem_${crypto.randomBytes(5).toString("hex")}`,
      title,
      content,
      tags,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ ok: true, memory }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to save memory" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const id = (req.nextUrl.searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ ok: false, error: "?id= required" }, { status: 400 });
  }
  const ok = deleteMemory(id);
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}
