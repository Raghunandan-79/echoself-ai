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
import { detectLocalObjects, transcribeLocalAudio, type YoloDetectedObject } from "@/lib/local-engine";

function formatArticle(noun: string): string {
  return /^[aeiou]/i.test(noun) ? `an ${noun}` : `a ${noun}`;
}

function buildFastYoloReply(held: YoloDetectedObject[], userAsk: string): string {
  const top = held[0];
  const confPct = Math.round(top.confidence * 100);
  if (held.length >= 2 && held[1].confidence >= 0.42 && held[1].label !== top.label) {
    return `You are holding ${formatArticle(top.label)}, and I also spot ${formatArticle(held[1].label)} in view.`;
  }
  if (/hand|holding|hold/i.test(userAsk)) {
    return `You are holding ${formatArticle(top.label)}.`;
  }
  return `I see ${formatArticle(top.label)} right in front of the camera (${confPct}% confidence).`;
}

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
    let yoloObjects: YoloDetectedObject[] = [];
    let yoloHeld: YoloDetectedObject[] = [];
    let yoloLatencyMs: number | undefined;

    if (hasCameraFrame) {
      const yolo = await detectLocalObjects({
        imageBase64: cameraFrameDataUrl,
        confThreshold: 0.28,
      });
      if (yolo.ok) {
        yoloObjects = yolo.objects;
        yoloHeld = yolo.heldObjects;
        yoloLatencyMs = yolo.latencyMs;
      }
    }

    const needsDetailOrText =
      /\b(read|solve|answer|math|calculate|equation|text|written|word|brand|logo|model|company|color|explain|why|how|mean|meaning|count|many|say|written)\b/i.test(
        effectiveText,
      );
    const isObjectIdentifyQuestion =
      /\b(hand|holding|hold|object|objects|see|front of|showing|what is this|what's this|what is that|what's that|identify|detect|anything)\b/i.test(
        effectiveText,
      );

    let replyText = "";
    let modelUsed = preferredModel || "llama3.1:8b";
    let llmLatencyMs = 0;

    // Lightning-fast YOLOv8s path (<200ms) when identifying a clear foreground object without text/brand/math queries
    if (
      !proactiveCheck &&
      hasCameraFrame &&
      isObjectIdentifyQuestion &&
      !needsDetailOrText &&
      yoloHeld.length > 0 &&
      yoloHeld[0].confidence >= 0.4
    ) {
      replyText = buildFastYoloReply(yoloHeld, effectiveText);
      modelUsed = "yolov8s-onnx-local";
      llmLatencyMs = yoloLatencyMs ?? 180;
    } else {
      const targetModel = hasCameraFrame
        ? "qwen3-vl:8b-instruct"
        : preferredModel || "llama3.1:8b";

      const yoloSummary =
        yoloObjects.length > 0
          ? yoloObjects
              .slice(0, 6)
              .map((o) => `${o.label} (${Math.round(o.confidence * 100)}%)`)
              .join(", ")
          : "no high-confidence COCO objects detected";

      const systemPrompt = [
        `You are ${avatar.name}, a smart, observant, and friendly live video-call AI companion.`,
        avatar.personalityPrompt,
        "",
        hasCameraFrame
          ? [
              "LIVE CAMERA VISION ACTIVE:",
              `- Local YOLOv8s object detector saw: ${yoloSummary}.`,
              "- Look directly at the attached live webcam frame together with those YOLOv8 detections.",
              "- If YOLOv8 clearly detected a held object (e.g. cell phone, bottle, cup, book, mouse, remote), confirm it clearly and answer any extra detail requested (brand, text, color, math answer).",
              "- If a question, equation, or text is visible, read it and give the exact correct answer right away.",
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

      replyText = llmRes.content.trim();
      modelUsed = llmRes.model;
      llmLatencyMs = llmRes.latencyMs;
    }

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
      mediaWarning: media.ok ? undefined : media.error,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Conversation failed" },
      { status: 500 },
    );
  }
}
