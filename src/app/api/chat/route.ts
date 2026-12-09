import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { addRun } from "@/lib/db";
import { callDgxChat, type ChatMessage } from "@/lib/dgx";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      prompt?: string;
      system?: string;
      models?: string[];
      imageDataUrl?: string;
      temperature?: number;
      maxTokens?: number;
    };

    const prompt = (body.prompt || "").trim();
    if (!prompt) {
      return NextResponse.json({ error: "Prompt is required." }, { status: 400 });
    }

    const models =
      Array.isArray(body.models) && body.models.length > 0
        ? body.models
        : ["llama3.1:8b", "qwen3.8-flash-next", "qwen3-vl:8b-instruct", "gpt-oss:20b"];

    const systemPrompt =
      (body.system || "").trim() ||
      "You are an expert AI audio-video engineer assisting with Echoself-AI voice & avatar workflows. Be concise and practical.";

    const outputs = await Promise.all(
      models.map(async (modelId) => {
        const useImage = Boolean(body.imageDataUrl) && modelId.includes("vl");
        const messages: ChatMessage[] = [
          { role: "system", content: systemPrompt },
          useImage
            ? {
                role: "user",
                content: [
                  { type: "text", text: prompt },
                  { type: "image_url", image_url: { url: body.imageDataUrl! } },
                ],
              }
            : { role: "user", content: prompt },
        ];

        const res = await callDgxChat({
          model: modelId,
          messages,
          temperature: body.temperature ?? 0.5,
          maxTokens: body.maxTokens ?? 500,
          timeoutMs: 22000,
        });

        return {
          model: modelId,
          ok: res.ok,
          latencyMs: res.latencyMs,
          content: res.content,
          tokens: res.totalTokens,
          error: res.error,
        };
      }),
    );

    const run = addRun({
      id: crypto.randomUUID(),
      mode: "playground",
      prompt,
      modelsAttempted: models,
      modelsSucceeded: outputs.filter((o) => o.ok).map((o) => o.model),
      outputs,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ run });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to run playground" },
      { status: 500 },
    );
  }
}
