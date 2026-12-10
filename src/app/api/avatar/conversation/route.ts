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
import { callDgxChat, type ChatContentPart, transcribeDgxStt } from "@/lib/dgx";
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
    let cameraFrameDataUrl = "";
    let preferredModel = "";
    let proactiveCheck = false;
    let ignoreEmptySpeech = false;
    let sttLatencyMs: number | undefined;

    if (contentType.includes("multipart/form-data")) {
      mode = "voice_chat";
      const fd = await req.formData();
      avatarId = String(fd.get("avatarId") || "").trim();
      renderVideo = String(fd.get("renderVideo") || "true") !== "false";
      hqEnhance = String(fd.get("hqEnhance") || "false") === "true";
      sttLanguage = String(fd.get("language") || "en").trim();
      cameraFrameDataUrl = String(fd.get("cameraFrameDataUrl") || "").trim();
      preferredModel = String(fd.get("model") || "").trim();
      proactiveCheck = String(fd.get("proactiveCheck") || "false") === "true";
      ignoreEmptySpeech = String(fd.get("ignoreEmptySpeech") || "false") === "true";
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
        cameraFrameDataUrl?: string;
        model?: string;
        proactiveCheck?: boolean;
      };
      avatarId = (body.avatarId || "").trim();
      userText = (body.message || "").trim();
      renderVideo = body.renderVideo !== false;
      hqEnhance = Boolean(body.hqEnhance);
      cameraFrameDataUrl = (body.cameraFrameDataUrl || "").trim();
      preferredModel = (body.model || "").trim();
      proactiveCheck = Boolean(body.proactiveCheck);
    }

    if (!avatarId) {
      return NextResponse.json({ ok: false, error: "avatarId is required." }, { status: 400 });
    }
    const avatar = getAvatar(avatarId);
    if (!avatar) {
      return NextResponse.json({ ok: false, error: "Avatar not found." }, { status: 404 });
    }
    if (!userText && !proactiveCheck) {
      if (ignoreEmptySpeech) {
        return NextResponse.json({ ok: true, emptySpeech: true, sttLatencyMs });
      }
      return NextResponse.json(
        { ok: false, error: "No message or clear speech detected. Please try again." },
        { status: 400 },
      );
    }

    const effectiveText = proactiveCheck
      ? "Look naturally at the user's live camera right now and say one friendly, helpful observation or response in 1–2 short spoken sentences (mention what they're holding, doing, or the scene)."
      : userText;

    // Save incoming user turn (skip saving synthetic silence check-ins)
    const userMessage = proactiveCheck
      ? undefined
      : appendAvatarMessage({
          id: `msg_${crypto.randomBytes(5).toString("hex")}`,
          avatarId: avatar.id,
          role: "user",
          mode,
          text: userText,
          createdAt: new Date().toISOString(),
        });

    // Retrieve personal memories strictly without fabrication
    const relevantMemories = retrieveRelevantMemories(effectiveText, 5);
    const memoryContext =
      relevantMemories.length > 0
        ? relevantMemories
            .map((m) => `- ${m.title} [${m.tags.join(", ") || "memory"}]: ${m.content}`)
            .join("\n")
        : "(No stored personal memories match yet.)";

    const historyTurns = listAvatarMessages(avatar.id)
      .slice(proactiveCheck ? -6 : -7, proactiveCheck ? undefined : -1)
      .map((m) => ({
        role: (m.role === "user" ? "user" : "assistant") as "user" | "assistant",
        content: m.text,
      }));

    const hasCameraFrame = cameraFrameDataUrl.startsWith("data:image/");
    const targetModel = hasCameraFrame
      ? "qwen3-vl:8b-instruct"
      : preferredModel || "llama3.1:8b";

    const systemPrompt = [
      `You are ${avatar.name}, a smart, observant, and friendly live video-call AI companion.`,
      avatar.personalityPrompt,
      "",
      hasCameraFrame
        ? [
            "LIVE CAMERA VISION ACTIVE:",
            "- You can SEE the attached live webcam frame from the user right now.",
            "- Answer directly and concisely about what is in their hand (phone, case, pen, bottle, book, etc.), gesture, or room.",
            "- If you see a question, math problem, text, or code, read it and give the exact correct answer right away.",
            "- Keep replies natural and conversational (1–2 crisp sentences like a live video call). Do NOT ask interview questions.",
          ].join("\n")
        : "Be a warm, natural conversational assistant in 1–2 crisp sentences. Do NOT interview the user.",
      "",
      "MEMORY & STYLE RULES:",
      "- Ground personal memory claims ONLY in the Personal Memories listed below; never fabricate memories.",
      "- Plain speakable text only (no markdown bullets, asterisks, or emojis).",
      "",
      "Personal Memories:",
      memoryContext,
    ].join("\n");

    const userContent: string | ChatContentPart[] = hasCameraFrame
      ? [
          { type: "text", text: effectiveText },
          { type: "image_url", image_url: { url: cameraFrameDataUrl } },
        ]
      : effectiveText;

    const llmRes = await callDgxChat({
      model: targetModel,
      messages: [
        { role: "system", content: systemPrompt },
        ...historyTurns,
        { role: "user", content: userContent },
      ],
      temperature: hasCameraFrame ? 0.25 : 0.45,
      maxTokens: hasCameraFrame ? 105 : 180,
      timeoutMs: hasCameraFrame ? 25000 : 18000,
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
      modelUsed: llmRes.model,
      sawCamera: hasCameraFrame,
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
