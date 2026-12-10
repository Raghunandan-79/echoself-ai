import { NextRequest, NextResponse } from "next/server";
import { getDgxVoiceAgentIceConfig, postDgxVoiceAgentOffer } from "@/lib/dgx";

export async function GET(req: NextRequest) {
  const token = (req.nextUrl.searchParams.get("token") || "").trim();
  if (!token) {
    return NextResponse.json({ ok: false, error: "Query param ?token=... required" }, { status: 400 });
  }
  const res = await getDgxVoiceAgentIceConfig(token);
  if (!res.ok || !res.iceConfig) {
    return NextResponse.json({ ok: false, error: res.error || "ICE config failed" }, { status: 502 });
  }
  return NextResponse.json({ ok: true, iceConfig: res.iceConfig });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      token?: string;
      sdp?: string;
      type?: string;
      pc_id?: string | null;
      restart_pc?: boolean;
    };
    const token = (body.token || "").trim();
    const sdp = body.sdp || "";
    if (!token || !sdp) {
      return NextResponse.json(
        { ok: false, error: "token and sdp are required." },
        { status: 400 },
      );
    }

    const res = await postDgxVoiceAgentOffer(token, {
      sdp,
      type: body.type || "offer",
      pc_id: body.pc_id ?? null,
      restart_pc: body.restart_pc ?? false,
    });

    if (!res.ok || !res.answer) {
      return NextResponse.json(
        { ok: false, error: res.error || "WebRTC offer exchange failed" },
        { status: 502 },
      );
    }

    return NextResponse.json({ ok: true, answer: res.answer });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "WebRTC signaling failed" },
      { status: 500 },
    );
  }
}
