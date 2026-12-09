import type { DgxModelInfo } from "./types";

const DEFAULT_BASE_URL = "https://ai-services.mietjmu.in/gateway/v1";

export const KNOWN_DGX_CATALOG: Record<string, Omit<DgxModelInfo, "ownedBy">> = {
  "llama3.1:8b": {
    id: "llama3.1:8b",
    role: "llm",
    description: "Primary fast 8B instruction LLM for script generation, dubbing & DSP JSON planning.",
    supportsVision: false,
  },
  "qwen3-vl:8b-instruct": {
    id: "qwen3-vl:8b-instruct",
    role: "vision",
    description: "8B Vision-Language model for analyzing video frames, room acoustics & speaker context.",
    supportsVision: true,
  },
  "gpt-oss:20b": {
    id: "gpt-oss:20b",
    role: "reasoning",
    description: "20B reasoning LLM for script critique, pronunciation clarity & multilingual translation.",
    supportsVision: false,
  },
  "qwen3.8-flash-next": {
    id: "qwen3.8-flash-next",
    role: "fast_llm",
    description: "vLLM-hosted fast draft LLM for low-latency prompt expansion & multi-model comparison.",
    supportsVision: false,
  },
};

export function getDgxConfig() {
  const baseUrl = (process.env.DGX_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const apiKey = process.env.DGX_API_KEY || "";
  return { baseUrl, apiKey, hasKey: Boolean(apiKey) };
}

export async function listDgxModels(): Promise<{
  ok: boolean;
  baseUrl: string;
  models: DgxModelInfo[];
  error?: string;
}> {
  const { baseUrl, apiKey, hasKey } = getDgxConfig();
  if (!hasKey) {
    return {
      ok: false,
      baseUrl,
      models: [],
      error: "DGX_API_KEY is not configured in .env.local",
    };
  }

  try {
    const res = await fetch(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        ok: false,
        baseUrl,
        models: [],
        error: `DGX /models returned HTTP ${res.status}`,
      };
    }

    const json = (await res.json()) as {
      data?: Array<{ id: string; owned_by?: string }>;
    };
    const items = json.data ?? [];
    const models: DgxModelInfo[] = items.map((item) => {
      const meta = KNOWN_DGX_CATALOG[item.id];
      return {
        id: item.id,
        ownedBy: item.owned_by || "dgx",
        role: meta?.role ?? "llm",
        description: meta?.description ?? "Hosted OpenAI-compatible model on college DGX.",
        supportsVision: meta?.supportsVision ?? item.id.includes("vl"),
        status: "unknown",
      };
    });

    return { ok: true, baseUrl, models };
  } catch (err) {
    return {
      ok: false,
      baseUrl,
      models: [],
      error: err instanceof Error ? err.message : "Failed to reach DGX /models",
    };
  }
}

export type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | ChatContentPart[];
}

export async function callDgxChat(params: {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  model: string;
  content: string;
  latencyMs: number;
  totalTokens?: number;
  error?: string;
}> {
  const { baseUrl, apiKey, hasKey } = getDgxConfig();
  const started = Date.now();

  if (!hasKey) {
    return {
      ok: false,
      model: params.model,
      content: "",
      latencyMs: 0,
      error: "DGX_API_KEY missing in .env.local",
    };
  }

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: params.model,
        messages: params.messages,
        temperature: params.temperature ?? 0.5,
        max_tokens: params.maxTokens ?? 700,
      }),
      signal: AbortSignal.timeout(params.timeoutMs ?? 22000),
      cache: "no-store",
    });

    const latencyMs = Date.now() - started;

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        ok: false,
        model: params.model,
        content: "",
        latencyMs,
        error: `HTTP ${res.status}${errText ? `: ${errText.slice(0, 180)}` : ""}`,
      };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { total_tokens?: number };
    };

    const content = data.choices?.[0]?.message?.content?.trim() ?? "";
    return {
      ok: true,
      model: params.model,
      content,
      latencyMs,
      totalTokens: data.usage?.total_tokens,
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const rawMsg = err instanceof Error ? err.message : "Request failed";
    const isTimeout = rawMsg.toLowerCase().includes("timeout") || rawMsg.toLowerCase().includes("abort");
    return {
      ok: false,
      model: params.model,
      content: "",
      latencyMs,
      error: isTimeout ? `Timed out after ${Math.round((params.timeoutMs ?? 22000) / 1000)}s (model cold/busy on DGX)` : rawMsg,
    };
  }
}

export async function probeDgxModel(modelId: string, timeoutMs = 12000): Promise<DgxModelInfo> {
  const meta = KNOWN_DGX_CATALOG[modelId];
  const result = await callDgxChat({
    model: modelId,
    messages: [{ role: "user", content: "Reply with OK only." }],
    temperature: 0,
    maxTokens: 8,
    timeoutMs,
  });

  const status: DgxModelInfo["status"] = result.ok
    ? "online"
    : result.error?.toLowerCase().includes("timed out")
      ? "timeout"
      : "error";

  return {
    id: modelId,
    ownedBy: meta?.role === "fast_llm" ? "dgx-vllm" : "dgx-local",
    role: meta?.role ?? "llm",
    description: meta?.description ?? "Hosted OpenAI-compatible DGX model.",
    supportsVision: meta?.supportsVision ?? modelId.includes("vl"),
    status,
    latencyMs: result.latencyMs,
    error: result.error,
  };
}
