import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { synthesizeAvatarSpeechAndVideo } from "@/lib/avatar-speech";
import {
  appendAvatarMessage,
  getAvatar,
  listAvatarMessages,
  retrieveRelevantMemories,
} from "@/lib/avatar-store";
import { getUploadsDir } from "@/lib/db";
import { callDgxChat, transcribeDgxStt } from "@/lib/dgx";
import { transcribeLocalAudio } from "@/lib/local-engine";

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    let avatarId = "";
    let userText = "";
    let mode: "text_chat" | "voice_chat" = "text_chat";
    let renderVideo = true;
    let hqEnhance = false;
    let sttLanguage = "en";
    let sttLatencyMs: number | undefined;

    if (contentType.includes("multipart/form-data")) {
      mode = "voice_chat";
      const fd = await req.formData();
      avatarId = String(fd.get("avatarId") || "").trim();
      renderVideo = String(fd.get("renderVideo") || "true") !== "false";
      hqEnhance = String(fd.get("hqEnhance") || "false") === "true";
      sttLanguage = String(fd.get("language") || "en").trim();
      const audioFile = fd.get("audio_file");
      const textFallback = String(fd.get("message") || "").trim();

      if (audioFile instanceof File && audioFile.size > 0) {
        const tmpName = `conv_in_${crypto.randomBytes(4).toString("hex")}${path.extname(audioFile.name) || ".webm"}`;
        const tmpPath = path.join(getUploadsDir(), tmpName);
        const buf = Buffer.from(await audioFile.arrayBuffer());
        fs.writeFileSync(tmpPath, buf);

        try {
          if (/^(hi|doi|ur|ks|ta|te|bn|mr)$/.test(sttLanguage)) {
            const stt = await transcribeDgxStt({
              audioBuffer: buf,
              fileName: tmpName,
              mimeType: audioFile.type || "audio/webm",
              backend: "indic",
              language: sttLanguage,
            });
            sttLatencyMs = stt.latencyMs;
            userText = (stt.text || "").trim();
          } else {
            const stt = await transcribeLocalAudio({
              audioPath: tmpPath,
              language: sttLanguage === "auto" ? undefined : sttLanguage,
            });
            sttLatencyMs = stt.latencyMs;
            userText = (stt.text || "").trim();
          }
        } finally {
          if (fs.existsSync(/*turbopackIgnore: true*/ tmpPath)) {
            fs.unlinkSync(tmpPath);
          }
        }
      } else {
        userText = textFallback;
      }
    } else {
      const body = (await req.json()) as {
        avatarId?: string;
        message?: string;
        renderVideo?: boolean;
        hqEnhance?: boolean;
      };
      avatarId = (body.avatarId || "").trim();
      userText = (body.message || "").trim();
      renderVideo = body.renderVideo !== false;
      hqEnhance = Boolean(body.hqEnhance);
    }

    if (!avatarId) {
      return NextResponse.json({ ok: false, error: "avatarId is required." }, { status: 400 });
    }
    const avatar = getAvatar(avatarId);
    if (!avatar) {
      return NextResponse.json({ ok: false, error: "Avatar not found." }, { status: 404 });
    }
    if (!userText) {
      return NextResponse.json(
        { ok: false, error: "No message or clear speech detected. Please try again." },
        { status: 400 },
      );
    }

    // Save incoming user turn
    const userMessage = appendAvatarMessage({
      id: `msg_${crypto.randomBytes(5).toString("hex")}`,
      avatarId: avatar.id,
      role: "user",
      mode,
      text: userText,
      createdAt: new Date().toISOString(),
    });

    // Retrieve personal memories strictly without fabrication
    const relevantMemories = retrieveRelevantMemories(userText, 5);
    const memoryContext =
      relevantMemories.length > 0
        ? relevantMemories
            .map((m) => `- ${m.title} [${m.tags.join(", ") || "memory"}]: ${m.content}`)
            .join("\n")
        : "(No stored personal memories match yet.)";

    const historyTurns = listAvatarMessages(avatar.id)
      .slice(-7, -1)
      .map((m) => ({
        role: (m.role === "user" ? "user" : "assistant") as "user" | "assistant",
        content: m.text,
      }));

    const systemPrompt = [
      `You are ${avatar.name}, the user's personal conversational digital twin.`,
      avatar.personalityPrompt,
      "",
      "STRICT MEMORY RULES:",
      "- Ground personal answers ONLY in the Personal Memories listed below.",
      "- NEVER invent personal events, past projects, dates, or claim to remember anything not explicitly present in Personal Memories or this conversation.",
      "- If a question asks about a past memory that is not stored, say honestly that it isn't in your saved memories yet and invite them to add it.",
      "- Keep replies warm, conversational, and concise (1–3 crisp speakable sentences, plain text, no markdown or emojis).",
      "",
      "Personal Memories:",
      memoryContext,
    ].join("\n");

    const llmRes = await callDgxChat({
      model: "llama3.1:8b",
      messages: [
        { role: "system", content: systemPrompt },
        ...historyTurns,
        { role: "user", content: userText },
      ],
      temperature: 0.45,
      maxTokens: 220,
      timeoutMs: 22000,
    });

    if (!llmRes.ok || !llmRes.content) {
      return NextResponse.json(
        { ok: false, error: llmRes.error || "Conversational AI unavailable right now." },
        { status: 502 },
      );
    }

    const replyText = llmRes.content.trim();
    const media = await synthesizeAvatarSpeechAndVideo({
      avatar,
      text: replyText,
      renderVideo,
      hqEnhance,
    });

    const assistantMessage = appendAvatarMessage({
      id: `msg_${crypto.randomBytes(5).toString("hex")}`,
      avatarId: avatar.id,
      role: "assistant",
      mode,
      text: replyText,
      audioUrl: media.audioUrl,
      videoUrl: media.videoUrl,
      memoriesUsed: relevantMemories.map((m) => m.title),
      ttsLatencyMs: media.ttsLatencyMs,
      lipSyncLatencyMs: media.lipSyncLatencyMs,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({
      ok: true,
      userMessage,
      assistantMessage,
      sttLatencyMs,
      llmLatencyMs: llmRes.latencyMs,
      ttsLatencyMs: media.ttsLatencyMs,
      lipSyncLatencyMs: media.lipSyncLatencyMs,
      memoriesUsed: relevantMemories,
      mediaWarning: media.ok ? undefined : media.error,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Conversation failed" },
      { status: 500 },
    );
  }
}
