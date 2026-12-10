import { NextRequest, NextResponse } from "next/server";
import { createDgxVoiceAgentSession, getDgxVoiceAgentSession } from "@/lib/dgx";

export async function GET(req: NextRequest) {
  const sessionId = (req.nextUrl.searchParams.get("sessionId") || "").trim();
  if (!sessionId) {
    return NextResponse.json(
      { ok: false, error: "Query param ?sessionId=... required" },
      { status: 400 },
    );
  }
  const res = await getDgxVoiceAgentSession(sessionId);
  if (!res.ok) {
    return NextResponse.json({ ok: false, error: res.error, latencyMs: res.latencyMs }, { status: 502 });
  }
  return NextResponse.json({ ok: true, data: res.data, latencyMs: res.latencyMs });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      system_prompt?: string;
      first_message?: string;
      voice?: string;
      llm_model?: string;
      stt?: { backend: "whisper" | "indic_conformer"; language?: string; hint?: string };
      max_duration_secs?: number;
      scoring?: boolean;
      display?: { agent_name?: string; subtitle?: string; title?: string; description?: string; show_result?: boolean };
      metadata?: Record<string, unknown>;
      qr?: boolean;
    };

    const res = await createDgxVoiceAgentSession({
      system_prompt:
        body.system_prompt ||
        "You are an EchoSelf AI voice twin. Keep every spoken answer warm and concise (2 short sentences). When the caller says goodbye, thank them and write [[END_CALL]].",
      first_message: body.first_message,
      voice: body.voice || "hf_beta",
      llm_model: body.llm_model || "llama3.1:8b",
      stt: body.stt,
      max_duration_secs: body.max_duration_secs ?? 180,
      scoring: body.scoring ?? false,
      display: body.display,
      metadata: body.metadata,
      qr: body.qr ?? true,
    });

    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error, latencyMs: res.latencyMs },
        { status: 502 },
      );
    }

    return NextResponse.json({ ok: true, data: res.data, latencyMs: res.latencyMs }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Voice agent session error" },
      { status: 500 },
    );
  }
}
