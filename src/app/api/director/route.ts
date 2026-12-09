import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { addRun, getProfile, getUploadsDir } from "@/lib/db";
import { callDgxChat, synthesizeDgxTts, transcribeDgxStt } from "@/lib/dgx";
import { synthesizeLocalSpeech, transcribeLocalAudio } from "@/lib/local-engine";
import { getLocalClone } from "@/lib/local-voices";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      prompt?: string;
      mode?: "director" | "avatar";
      profileId?: string;
      dgxVoiceId?: string;
      dgxVoiceLabel?: string;
      verifyWithStt?: boolean;
      targetDurationSec?: number;
      language?: string;
      imageDataUrl?: string;
      primaryModel?: string;
      criticModel?: string;
      tryFastDraft?: boolean;
    };

    const prompt = (body.prompt || "").trim();
    if (!prompt) {
      return NextResponse.json({ error: "Prompt is required." }, { status: 400 });
    }

    const mode = body.mode === "avatar" ? "avatar" : "director";
    const profile = body.profileId ? getProfile(body.profileId) : undefined;
    const targetSec = body.targetDurationSec ?? 12;
    const language = body.language || profile?.language || "en";
    const primaryModel = body.primaryModel || "llama3.1:8b";
    const criticModel = body.criticModel || "gpt-oss:20b";

    const outputs: Array<{
      model: string;
      ok: boolean;
      latencyMs: number;
      content?: string;
      tokens?: number;
      error?: string;
    }> = [];
    const modelsAttempted: string[] = [];

    // Stage 1: Optional Vision-Language scene & acoustic analysis via qwen3-vl:8b-instruct
    let visionSummary = "";
    if (body.imageDataUrl) {
      modelsAttempted.push("qwen3-vl:8b-instruct");
      const vlmRes = await callDgxChat({
        model: "qwen3-vl:8b-instruct",
        messages: [
          {
            role: "system",
            content:
              "Analyze this video frame/portrait concisely: describe the physical room environment (acoustics/reverb), speaker emotion, lighting, and framing cues in 3-4 bullet points.",
          },
          {
            role: "user",
            content: [
              { type: "text", text: `Analyze scene for: ${prompt}` },
              { type: "image_url", image_url: { url: body.imageDataUrl } },
            ],
          },
        ],
        temperature: 0.3,
        maxTokens: 320,
        timeoutMs: 18000,
      });
      outputs.push({
        model: "qwen3-vl:8b-instruct",
        ok: vlmRes.ok,
        latencyMs: vlmRes.latencyMs,
        content: vlmRes.content,
        tokens: vlmRes.totalTokens,
        error: vlmRes.error,
      });
      if (vlmRes.ok && vlmRes.content) {
        visionSummary = vlmRes.content;
      } else {
        visionSummary = `Vision model unavailable (${vlmRes.error}); proceeding with text + WAV acoustic context.`;
      }
    }

    // Optional fast draft comparison on qwen3.8-flash-next
    if (body.tryFastDraft) {
      modelsAttempted.push("qwen3.8-flash-next");
      const fastRes = await callDgxChat({
        model: "qwen3.8-flash-next",
        messages: [
          {
            role: "system",
            content: "Write a 1-2 sentence punchy spoken hook for a video.",
          },
          { role: "user", content: prompt },
        ],
        temperature: 0.6,
        maxTokens: 120,
        timeoutMs: 10000,
      });
      outputs.push({
        model: "qwen3.8-flash-next",
        ok: fastRes.ok,
        latencyMs: fastRes.latencyMs,
        content: fastRes.content,
        tokens: fastRes.totalTokens,
        error: fastRes.error,
      });
    }

    // Stage 2: Script, DSP acoustic preset & visual cue timeline generation
    const acousticContext = profile?.wavAnalysis?.isWav
      ? `Profile "${profile.name}" WAV metrics: RMS ${profile.wavAnalysis.rmsDb} dB, noise floor ${profile.wavAnalysis.estimatedNoiseFloorDb} dB, recommended DSP: ${profile.wavAnalysis.recommendedDsp.summary}`
      : "No WAV profile attached; use clean studio acoustic profile.";

    modelsAttempted.push(primaryModel);
    const directorSystem = [
      "You are the Echoself-AI Cross-Modal Director.",
      "Output ONLY valid JSON with exact keys:",
      '{"spoken_script": string, "word_count": number, "estimated_duration_sec": number, "dsp_chain": {"highpass_hz": number, "reverb_room_size": number, "reverb_wet": number, "compressor_db": number, "rationale": string}, "visual_cues": [{"time_sec": number, "action": string, "trigger": string}]}',
      `Target language: ${language}. Target spoken duration: ~${targetSec} seconds (~${Math.round(targetSec * 2.3)} words).`,
      mode === "avatar"
        ? "Optimize spoken_script for a lip-synced talking-avatar presenter video (clear bilabial phrasing, natural pauses)."
        : "Optimize spoken_script for seamless video dubbing/narration with F0-synced visual cue triggers.",
    ].join(" ");

    const directorUser = [
      `User Prompt: ${prompt}`,
      visionSummary ? `Visual Frame Context: ${visionSummary}` : "",
      `Audio Context: ${acousticContext}`,
    ]
      .filter(Boolean)
      .join("\n");

    const scriptRes = await callDgxChat({
      model: primaryModel,
      messages: [
        { role: "system", content: directorSystem },
        { role: "user", content: directorUser },
      ],
      temperature: 0.45,
      maxTokens: 700,
      timeoutMs: 22000,
    });

    outputs.push({
      model: primaryModel,
      ok: scriptRes.ok,
      latencyMs: scriptRes.latencyMs,
      content: scriptRes.content,
      tokens: scriptRes.totalTokens,
      error: scriptRes.error,
    });

    let generatedScript = scriptRes.content || "";
    let dspChainJson = "";
    let visualCuesJson = "";

    try {
      const jsonMatch = generatedScript.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as {
          spoken_script?: string;
          dsp_chain?: unknown;
          visual_cues?: unknown;
        };
        if (parsed.spoken_script) generatedScript = parsed.spoken_script;
        if (parsed.dsp_chain) dspChainJson = JSON.stringify(parsed.dsp_chain, null, 2);
        if (parsed.visual_cues) visualCuesJson = JSON.stringify(parsed.visual_cues, null, 2);
      }
    } catch {
      // Keep raw generatedScript if model returned prose instead of strict JSON
    }

    // Stage 3: Critique & pronunciation refinement (gpt-oss:20b with automatic fallback to llama3.1:8b)
    let critiqueAndRefinement = "";
    if (generatedScript) {
      modelsAttempted.push(criticModel);
      const criticPrompt = `Review this ${targetSec}s spoken script for TTS pronunciation clarity, natural breathing pauses, and timing accuracy. Provide: (1) concise quality feedback, and (2) an improved final speakable version:\n\n${generatedScript}`;
      let criticRes = await callDgxChat({
        model: criticModel,
        messages: [
          {
            role: "system",
            content: "You are a speech synthesis quality critic checking pronunciation, pacing, and TTS naturalness.",
          },
          { role: "user", content: criticPrompt },
        ],
        temperature: 0.3,
        maxTokens: 450,
        timeoutMs: 18000,
      });

      outputs.push({
        model: criticModel,
        ok: criticRes.ok,
        latencyMs: criticRes.latencyMs,
        content: criticRes.content,
        tokens: criticRes.totalTokens,
        error: criticRes.error,
      });

      if (!criticRes.ok && criticModel !== "llama3.1:8b") {
        const fallbackModel = "llama3.1:8b";
        modelsAttempted.push(`${fallbackModel} (critic fallback)`);
        criticRes = await callDgxChat({
          model: fallbackModel,
          messages: [
            {
              role: "system",
              content: "You are a speech synthesis quality critic checking pronunciation, pacing, and TTS naturalness.",
            },
            { role: "user", content: criticPrompt },
          ],
          temperature: 0.3,
          maxTokens: 450,
          timeoutMs: 18000,
        });
        outputs.push({
          model: `${fallbackModel} (critic fallback)`,
          ok: criticRes.ok,
          latencyMs: criticRes.latencyMs,
          content: criticRes.content,
          tokens: criticRes.totalTokens,
          error: criticRes.error,
        });
      }

      if (criticRes.ok) {
        critiqueAndRefinement = criticRes.content;
      }
    }

    // Stage 4: Synthesize real speech on DGX (/gateway/voice/tts) + optional Whisper STT verification
    let synthesizedAudioUrl: string | undefined;
    let synthesizedBytes: number | undefined;
    let ttsLatencyMs: number | undefined;
    let sttTranscript: string | undefined;
    let sttLatencyMs: number | undefined;

    const dgxVoiceId = (body.dgxVoiceId || "").trim();
    if (dgxVoiceId && generatedScript) {
      const ttsInput = generatedScript.slice(0, 1500);

      if (dgxVoiceId.startsWith("local_")) {
        const localClone = getLocalClone(dgxVoiceId);
        const ttsModelLabel = `local-chatterbox (${localClone?.name || dgxVoiceId})`;
        modelsAttempted.push(ttsModelLabel);

        if (!localClone) {
          outputs.push({
            model: ttsModelLabel,
            ok: false,
            latencyMs: 0,
            error: "Local voice clone not found on laptop",
          });
        } else {
          const audioName = `director_local_${Date.now()}_${crypto.randomBytes(3).toString("hex")}.wav`;
          const outputPath = path.join(getUploadsDir(), audioName);
          const voiceAudioPath = path.join(getUploadsDir(), path.basename(localClone.audioFileName));
          const embedPath = path.join(process.cwd(), "data", "local_embeds", `${path.basename(dgxVoiceId)}.npz`);
          const localRes = await synthesizeLocalSpeech({
            text: ttsInput,
            voiceAudioPath,
            embedPath,
            outputPath,
          });
          ttsLatencyMs = localRes.latencyMs ?? 0;
          outputs.push({
            model: ttsModelLabel,
            ok: localRes.ok,
            latencyMs: ttsLatencyMs,
            error: localRes.error,
          });
          if (localRes.ok) {
            synthesizedAudioUrl = `/api/uploads/${audioName}`;
            synthesizedBytes = localRes.bytes;
            if (body.verifyWithStt !== false) {
              const sttLabel = "local-faster-whisper-stt";
              modelsAttempted.push(sttLabel);
              const sttRes = await transcribeLocalAudio({
                audioPath: outputPath,
                language: language === "hi" ? "hi" : "en",
              });
              sttLatencyMs = sttRes.latencyMs;
              sttTranscript = sttRes.text;
              outputs.push({
                model: sttLabel,
                ok: sttRes.ok,
                latencyMs: sttRes.latencyMs ?? 0,
                content: sttRes.text,
                error: sttRes.error,
              });
            }
          }
        }
      } else {
        const isIndic = /^(hi_|doi_|ur_|ks_)/.test(dgxVoiceId);
        const ttsModelLabel = dgxVoiceId.startsWith("vc_")
          ? `qwen3-tts-clone (${dgxVoiceId})`
          : isIndic
            ? `indic-tts (${dgxVoiceId})`
            : `kokoro-tts (${dgxVoiceId})`;

        modelsAttempted.push(ttsModelLabel);
        const ttsRes = await synthesizeDgxTts({
          input: ttsInput,
          voice: dgxVoiceId,
          backend: isIndic ? "indic" : undefined,
          timeoutMs: 95000,
        });

        ttsLatencyMs = ttsRes.latencyMs;
        outputs.push({
          model: ttsModelLabel,
          ok: ttsRes.ok,
          latencyMs: ttsRes.latencyMs,
          error: ttsRes.error,
        });

        if (ttsRes.ok && ttsRes.audioBuffer) {
          const audioName = `director_${Date.now()}_${crypto.randomBytes(3).toString("hex")}.mp3`;
          fs.writeFileSync(path.join(getUploadsDir(), audioName), ttsRes.audioBuffer);
          synthesizedAudioUrl = `/api/uploads/${audioName}`;
          synthesizedBytes = ttsRes.audioBuffer.length;

          if (body.verifyWithStt !== false) {
            const sttModelLabel = isIndic ? `indic-stt (${language})` : "whisper-stt";
            modelsAttempted.push(sttModelLabel);
            const sttRes = await transcribeDgxStt({
              audioBuffer: ttsRes.audioBuffer,
              fileName: audioName,
              mimeType: "audio/mpeg",
              backend: isIndic ? "indic" : "whisper",
              language: isIndic ? language : undefined,
            });
            sttLatencyMs = sttRes.latencyMs;
            sttTranscript = sttRes.text;
            outputs.push({
              model: sttModelLabel,
              ok: sttRes.ok,
              latencyMs: sttRes.latencyMs,
              content: sttRes.text,
              error: sttRes.error,
            });
          }
        }
      }
    }

    const run = addRun({
      id: crypto.randomUUID(),
      mode,
      prompt,
      profileId: profile?.id,
      profileName: profile?.name,
      dgxVoiceId: dgxVoiceId || undefined,
      dgxVoiceLabel: body.dgxVoiceLabel || undefined,
      synthesizedAudioUrl,
      synthesizedBytes,
      ttsLatencyMs,
      sttTranscript,
      sttLatencyMs,
      modelsAttempted,
      modelsSucceeded: outputs.filter((o) => o.ok).map((o) => o.model),
      visionSummary: visionSummary || undefined,
      generatedScript: generatedScript || undefined,
      critiqueAndRefinement: critiqueAndRefinement || undefined,
      dspChainJson: dspChainJson || undefined,
      visualCuesJson: visualCuesJson || undefined,
      outputs,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ run });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Director pipeline failed" },
      { status: 500 },
    );
  }
}
