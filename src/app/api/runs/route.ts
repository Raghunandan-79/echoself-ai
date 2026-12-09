import { NextRequest, NextResponse } from "next/server";
import { deleteRun, listRuns } from "@/lib/db";

export async function GET() {
  return NextResponse.json({ runs: listRuns() });
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing run id" }, { status: 400 });
  }
  const ok = deleteRun(id);
  if (!ok) {
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
