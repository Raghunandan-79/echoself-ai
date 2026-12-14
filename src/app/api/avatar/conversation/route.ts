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
import { callIssue, requestCallReply, spokenReply } from "@/lib/call-replies";
import { asksForObjectLabel, localObjectReply } from "@/lib/call-vision";
import { type ChatContentPart, transcribeDgxStt } from "@/lib/dgx";
import { detectLocalObjects, transcribeLocalAudio, type YoloDetectedObject } from "@/lib/local-engine";

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    let avatarId = "";
    let userText = "";
    let mode: "text_chat" | "voice_chat" = "text_chat";
    let cloudVoice = false;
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
      cloudVoice = fd.get("cloudVoice") === "true";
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
        cloudVoice?: boolean;
        renderVideo?: boolean;
        hqEnhance?: boolean;
        cameraFrameDataUrl?: string;
        model?: string;
        proactiveCheck?: boolean;
      };
      avatarId = (body.avatarId || "").trim();
      userText = (body.message || "").trim();
      cloudVoice = body.cloudVoice === true;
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
      .filter(m => m.role !== "assistant" || !m.text.startsWith("The college AI server is temporarily offline"))
      .map((m) => ({
        role: (m.role === "user" ? "user" : "assistant") as "user" | "assistant",
        content: m.role === "assistant" ? spokenReply(m.text) : m.text,
      }));

    // Keep visual follow-ups on the vision model, but skip image analysis for
    // ordinary speech. Explicit text-chat image attachments always use vision.
    const visualCue = /\b(see|look|watch|show\w*|holding|hold|held|wear\w*|hand\w*|face|appear\w*|camera|screen|room|background|behind|front|object\w*|identify|detect|recognize|read|written|visible|colo[u]?r|brand|logo|gesture|finger\w*|doing|this|that|these|those|picture|image|photo|here|count|how many|what about now)\b/i;
    const visualFollowUp = /\b(it|its|they|them|now|again|and)\b/i.test(effectiveText) &&
      historyTurns.some((turn) => turn.role === "user" && visualCue.test(turn.content));
    const hasCameraFrame = cameraFrameDataUrl.startsWith("data:image/") &&
      (mode !== "voice_chat" || proactiveCheck || visualCue.test(effectiveText) ||
        visualFollowUp || sttLanguage !== "en" || /[^\x00-\x7F]/.test(effectiveText));
    let yoloObjects: YoloDetectedObject[] = [];
    let yoloHeld: YoloDetectedObject[] = [];
    let yoloLatencyMs: number | undefined;

    const targetModel = hasCameraFrame
      ? process.env.DGX_VISION_MODEL || "qwen3-vl:8b-instruct"
      : preferredModel || process.env.DGX_DEFAULT_MODEL || "llama3.1:8b";

    const systemPrompt = [
      `You are ${avatar.name}, a smart, observant, and friendly live video-call AI companion.`,
      avatar.personalityPrompt,
      "",
      hasCameraFrame
        ? [
            "LIVE CAMERA VISION ACTIVE:",
            "- Ground visual answers in the current webcam frame. The user may have changed objects since the last turn.",
            "- For 'what am I holding', look for an object visibly in the person's hand and ignore objects on furniture or in the background.",
            "- For questions about text, brands, or details, describe only what is legible or visible.",
            "- If the item is unclear or out of frame, briefly ask the user to hold it closer or turn it toward the camera.",
            "- Keep replies concise and natural (1–2 crisp spoken sentences, plain text only).",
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

    const llmRes = await requestCallReply({
      model: targetModel,
      messages: [
        { role: "system", content: systemPrompt },
        ...historyTurns,
        { role: "user", content: userContent },
      ],
      temperature: hasCameraFrame ? 0.25 : 0.45,
      maxTokens: mode === "voice_chat" || proactiveCheck ? 85 : hasCameraFrame ? 105 : 180,
      timeoutMs: hasCameraFrame ? 25000 : 18000,
    }, hasCameraFrame);

    let replyText = llmRes.ok ? spokenReply(llmRes.content) : "";
    let modelUsed = llmRes.model;
    const llmLatencyMs = llmRes.latencyMs;
    if (!replyText) {
      const issue = callIssue(llmRes.error);
      console.warn("[avatar] %s: %s", modelUsed, issue);
      if (proactiveCheck) return NextResponse.json({ ok: true, skipped: true });

      if (hasCameraFrame && asksForObjectLabel(effectiveText)) {
        const yolo = await detectLocalObjects({ imageBase64: cameraFrameDataUrl });
        if (yolo.ok) {
          yoloObjects = yolo.objects;
          yoloHeld = yolo.heldObjects;
          yoloLatencyMs = yolo.latencyMs;
          replyText = localObjectReply(yoloHeld, effectiveText);
          if (replyText) modelUsed = "yolov8s-onnx-local";
        }
      }
      if (!replyText) {
        return NextResponse.json({ ok: false, callIssue: issue, modelUsed }, { status: 502 });
      }
    }

    const media = await synthesizeAvatarSpeechAndVideo({
      avatar,
      text: replyText,
      cloudVoice,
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
      speechCues: media.speechCues,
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
      modelUsed,
      sawCamera: hasCameraFrame,
      yoloDetections: yoloObjects,
      yoloHeldObjects: yoloHeld,
      yoloLatencyMs,
      sttLatencyMs,
      llmLatencyMs,
      ttsLatencyMs: media.ttsLatencyMs,
      lipSyncLatencyMs: media.lipSyncLatencyMs,
      memoriesUsed: relevantMemories,
      mediaWarning: media.ok ? undefined : media.audioUrl ? "Video unavailable" : "Use device speech",
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Conversation failed" },
      { status: 500 },
    );
  }
}
