import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { synthesizeAvatarSpeechAndVideo } from "@/lib/avatar-speech";
import { appendAvatarMessage, getAvatar } from "@/lib/avatar-store";
import { callDgxChat } from "@/lib/dgx";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      avatarId?: string;
      preview?: boolean;
      cloudVoice?: boolean;
      prompt?: string;
      speakVerbatim?: boolean;
      speed?: number;
      renderVideo?: boolean;
      hqEnhance?: boolean;
    };

    const avatarId = (body.avatarId || "").trim();
    const prompt = (body.prompt || "").trim();
    if (!avatarId || (!prompt && body.preview !== true)) {
      return NextResponse.json(
        { ok: false, error: "avatarId and prompt are required." },
        { status: 400 },
      );
    }

    const avatar = getAvatar(avatarId);
    if (!avatar) {
      return NextResponse.json({ ok: false, error: "Avatar not found." }, { status: 404 });
    }

    if (body.preview === true) {
      const text = `Hi, I'm ${avatar.name}. Can you hear me clearly?`;
      const sample = await synthesizeAvatarSpeechAndVideo({
        avatar, text, renderVideo: false, cloudVoice: body.cloudVoice === true,
      });
      return NextResponse.json({ text, audioUrl: sample.audioUrl });
    }

    let spokenText = prompt;
    if (body.speakVerbatim === false) {
      const llm = await callDgxChat({
        model: "llama3.1:8b",
        messages: [
          {
            role: "system",
            content: `${avatar.personalityPrompt} Rewrite or respond naturally in 1–2 spoken sentences without markdown or stage directions.`,
          },
          { role: "user", content: prompt },
        ],
        temperature: 0.5,
        maxTokens: 160,
        timeoutMs: 18000,
      });
      if (llm.ok && llm.content) {
        spokenText = llm.content;
      }
    }

    const media = await synthesizeAvatarSpeechAndVideo({
      avatar,
      text: spokenText,
      speedOverride: body.speed,
      renderVideo: body.renderVideo !== false,
      hqEnhance: body.hqEnhance,
    });

    if (!media.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: media.error || "Failed to generate talking avatar video.",
          audioUrl: media.audioUrl,
          ttsLatencyMs: media.ttsLatencyMs,
        },
        { status: 500 },
      );
    }

    const message = appendAvatarMessage({
      id: `msg_${crypto.randomBytes(5).toString("hex")}`,
      avatarId: avatar.id,
      role: "assistant",
      mode: "prompt_lipsync",
      text: spokenText,
      audioUrl: media.audioUrl,
      speechCues: media.speechCues,
      videoUrl: media.videoUrl,
      ttsLatencyMs: media.ttsLatencyMs,
      lipSyncLatencyMs: media.lipSyncLatencyMs,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({
      ok: true,
      text: spokenText,
      audioUrl: media.audioUrl,
      speechCues: media.speechCues,
      videoUrl: media.videoUrl,
      ttsLatencyMs: media.ttsLatencyMs,
      lipSyncLatencyMs: media.lipSyncLatencyMs,
      durationSecs: media.durationSecs,
      message,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Avatar generation failed" },
      { status: 500 },
    );
  }
}
