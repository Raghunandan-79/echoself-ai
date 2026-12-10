import { NextRequest, NextResponse } from "next/server";
import { detectLocalObjects } from "@/lib/local-engine";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      imageBase64?: string;
      confThreshold?: number;
    };
    const img = (body.imageBase64 || "").trim();
    if (!img) {
      return NextResponse.json({ ok: false, error: "imageBase64 required" }, { status: 400 });
    }
    const res = await detectLocalObjects({
      imageBase64: img,
      confThreshold: body.confThreshold ?? 0.28,
    });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error || "YOLOv8 detection failed" },
        { status: 502 },
      );
    }
    return NextResponse.json(res);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Vision detect error" },
      { status: 500 },
    );
  }
}
