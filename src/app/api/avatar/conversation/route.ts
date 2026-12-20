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
import { activeListeningPrompt, requestsSavedCounsellingContext } from "@/lib/active-listening";
import { callIssue, callModelPlan, requestCallReply, spokenReply } from "@/lib/call-replies";
import { asksForObjectLabel, asksOnlyForHeldObject, firstVisualSentence, localObjectReply, needsCallCamera } from "@/lib/call-vision";
import { type ChatContentPart, transcribeDgxStt } from "@/lib/dgx";
import { detectLocalObjects, transcribeLocalAudio, type YoloDetectedObject } from "@/lib/local-engine";

export async function POST(req: NextRequest) {
  const started = performance.now();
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
              timeoutMs: renderVideo ? undefined : 12000,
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

    // Counselling turns use the transcript by default. Saved personal notes are opt-in per request.
    const relevantMemories = !proactiveCheck && requestsSavedCounsellingContext(userText)
      ? retrieveRelevantMemories(userText, 5)
      : [];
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

    // Explicit text-chat attachments and proactive observations still use vision.
    const previousQuestion = historyTurns.findLast(turn => turn.role === "user")?.content;
    const hasCameraFrame = cameraFrameDataUrl.startsWith("data:image/") &&
      (mode !== "voice_chat" || proactiveCheck || needsCallCamera(effectiveText, previousQuestion));
    const heldObjectOnly = hasCameraFrame && !proactiveCheck && asksOnlyForHeldObject(effectiveText);
    let yoloObjects: YoloDetectedObject[] = [];
    let yoloHeld: YoloDetectedObject[] = [];
    let yoloLatencyMs: number | undefined;

    const live = !renderVideo && (mode === "voice_chat" || proactiveCheck);
    const plan = callModelPlan(effectiveText, hasCameraFrame, live, preferredModel);

    const systemPrompt = [
      activeListeningPrompt(avatar.name, avatar.personalityPrompt),
      "",
      hasCameraFrame
        ? [
            "LIVE CAMERA VISION ACTIVE:",
            "- Use the current webcam frame as evidence. Earlier camera replies describe earlier frames.",
            "- If the student shows a timetable or assignment, describe only legible details that help with the concern. Ask what is unclear before guessing.",
            "- Use visual details relevant to the student's question. Mention clothing, appearance, signs, or the background only when asked about them.",
            "- For 'what am I holding', focus on the item visibly in the person's hand.",
            heldObjectOnly ? "- Give exactly one short sentence that names the held item or asks for a clearer view. Leave out the rest of the scene." : "",
            "- For questions about text, brands, or details, describe only what is legible or visible.",
            "- If the item is unclear or out of frame, briefly ask the user to hold it closer or turn it toward the camera.",
            "- Keep visual replies concise and useful for the student's question.",
          ].join("\n")
        : "",
      "",
      "MEMORY & STYLE RULES:",
      "- Ground personal memory claims ONLY in the Personal Memories listed below; never fabricate memories.",
      "- Address the latest request. Leave out unrelated observations from past camera turns.",
      live
        ? "- Speak in 1 to 3 short sentences, using plain text with no markdown or emojis."
        : "- Keep the answer concise. Use plain text with no markdown or emojis.",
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
      ...plan,
      messages: [
        { role: "system", content: systemPrompt },
        ...(heldObjectOnly ? [] : historyTurns),
        { role: "user", content: userContent },
      ],
      temperature: hasCameraFrame ? 0.25 : 0.45,
    }, hasCameraFrame);

    let replyText = llmRes.ok ? spokenReply(llmRes.content) : "";
    if (heldObjectOnly) replyText = firstVisualSentence(replyText);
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
      voiceTimeoutMs: live ? (cloudVoice ? 3200 : 1800) : undefined,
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

    const timing = [
      ["stt", sttLatencyMs],
      ["dgx", llmLatencyMs],
      ["tts", media.ttsLatencyMs],
      ["total", performance.now() - started],
    ].flatMap(([name, ms]) => typeof ms === "number" ? [`${name};dur=${Math.round(ms)}`] : []);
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
    }, { headers: { "Server-Timing": timing.join(", ") } });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Conversation failed" },
      { status: 500 },
    );
  }
}
