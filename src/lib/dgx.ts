import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import type {
  DgxModelInfo,
  DgxVoiceClone,
  DgxVoiceCloneLimits,
  DgxVoicePreset,
} from "./types";

const DEFAULT_BASE_URL = "https://ai-services.mietjmu.in/gateway/v1";
const DEFAULT_GATEWAY_URL = "https://ai-services.mietjmu.in/gateway";

/** Remembers the last responsive CDN edge IP per hostname to reuse pooled keep-alive sockets. */
const lastGoodIpByHost = new Map<string, string>();

const dgxHttpsAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 25000,
  maxSockets: 6,
});

interface DgxHttpResponse {
  ok: boolean;
  status: number;
  contentType: string;
  buffer: Buffer;
  text: () => string;
  json: <T>() => T;
}

async function resolveCandidateIps(hostname: string, timeoutMs: number): Promise<string[]> {
  const ips: string[] = [];
  const cached = lastGoodIpByHost.get(hostname);
  if (cached) ips.push(cached);

  try {
    const resolver = new dns.promises.Resolver({ timeout: timeoutMs, tries: 1 });
    const v4 = await resolver.resolve4(hostname);
    for (const ip of v4) {
      if (!ips.includes(ip)) ips.push(ip);
    }
  } catch {
    // The system lookup already ran. Keep any previously known edge.
  }

  return ips.length > 0 ? ips : [hostname];
}

async function serializeBody(
  body: string | Buffer | FormData | undefined,
  headers: Record<string, string>,
): Promise<{ bodyBuf?: Buffer; headers: Record<string, string> }> {
  const outHeaders = { ...headers };
  if (!body) return { headers: outHeaders };

  if (typeof body === "string") {
    const bodyBuf = Buffer.from(body, "utf-8");
    outHeaders["Content-Length"] = String(bodyBuf.length);
    return { bodyBuf, headers: outHeaders };
  }
  if (Buffer.isBuffer(body)) {
    outHeaders["Content-Length"] = String(body.length);
    return { bodyBuf: body, headers: outHeaders };
  }
  const serialized = new Response(body);
  const ct = serialized.headers.get("content-type");
  if (ct && !outHeaders["Content-Type"] && !outHeaders["content-type"]) {
    outHeaders["Content-Type"] = ct;
  }
  const bodyBuf = Buffer.from(await serialized.arrayBuffer());
  outHeaders["Content-Length"] = String(bodyBuf.length);
  return { bodyBuf, headers: outHeaders };
}

function sendHttpRequestOnce(params: {
  url: URL;
  connectHost: string;
  method: string;
  headers: Record<string, string>;
  bodyBuf?: Buffer;
  connectTimeoutMs: number;
  totalTimeoutMs: number;
}): Promise<{ response?: DgxHttpResponse; retryablePreResponseError?: Error }> {
  return new Promise((resolve, reject) => {
    const { url, connectHost, method, headers, bodyBuf, connectTimeoutMs, totalTimeoutMs } = params;
    const isHttps = url.protocol === "https:";
    const mod = isHttps ? https : http;
    let responseStarted = false;
    let settled = false;

    const req = mod.request(
      {
        host: connectHost,
        port: url.port ? Number(url.port) : isHttps ? 443 : 80,
        path: `${url.pathname}${url.search}`,
        method,
        ...(isHttps
          ? {
              agent: dgxHttpsAgent,
              servername: url.hostname,
              minVersion: "TLSv1.2" as const,
            }
          : {}),
        headers: {
          ...headers,
          Host: url.host,
        },
      },
      (res) => {
        responseStarted = true;
        handshakeDone = true;
        clearTimeout(connectTimer);
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          if (settled) return;
          settled = true;
          clearTimeout(totalTimer);
          const buffer = Buffer.concat(chunks);
          const status = res.statusCode ?? 500;
          const ctHeader = res.headers["content-type"];
          const contentType = Array.isArray(ctHeader) ? ctHeader[0] : ctHeader || "";
          lastGoodIpByHost.set(url.hostname, connectHost);
          resolve({
            response: {
              ok: status >= 200 && status < 300,
              status,
              contentType,
              buffer,
              text: () => buffer.toString("utf-8"),
              json: <T>() => JSON.parse(buffer.toString("utf-8")) as T,
            },
          });
        });
        res.on("error", (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(totalTimer);
          reject(err);
        });
      },
    );

    let handshakeDone = false;
    const connectTimer = setTimeout(() => {
      if (!handshakeDone && !settled) {
        settled = true;
        clearTimeout(totalTimer);
        req.destroy(new Error(`Connect/TLS timeout (${connectTimeoutMs}ms) via ${connectHost}`));
        resolve({
          retryablePreResponseError: new Error(
            `Connect/TLS timeout after ${connectTimeoutMs}ms via ${connectHost}`,
          ),
        });
      }
    }, connectTimeoutMs);

    req.on("socket", (socket) => {
      if (!socket.connecting) {
        handshakeDone = true;
        clearTimeout(connectTimer);
        return;
      }
      const readyEvent = isHttps ? "secureConnect" : "connect";
      socket.once(readyEvent, () => {
        handshakeDone = true;
        clearTimeout(connectTimer);
      });
    });

    const totalTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        clearTimeout(connectTimer);
        const err = new Error(`Timed out after ${totalTimeoutMs}ms`);
        req.destroy(err);
        reject(err);
      }
    }, totalTimeoutMs);

    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(connectTimer);
      clearTimeout(totalTimer);
      if (!responseStarted) {
        resolve({ retryablePreResponseError: err });
      } else {
        reject(err);
      }
    });

    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

async function dgxFetch(
  urlString: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: string | Buffer | FormData;
    timeoutMs?: number;
  } = {},
): Promise<DgxHttpResponse> {
  const url = new URL(urlString);
  const method = options.method || "GET";
  const totalTimeoutMs = options.timeoutMs ?? 20000;
  // Let Node apply its configured HTTPS proxy and NO_PROXY exclusions.
  if (process.env.NODE_USE_ENV_PROXY === "1" && (process.env.HTTPS_PROXY || process.env.https_proxy)) {
    const res = await fetch(url, {
      method, headers: options.headers,
      body: Buffer.isBuffer(options.body) ? new Uint8Array(options.body) : options.body,
      redirect:"error", cache:"no-store", signal:AbortSignal.timeout(totalTimeoutMs),
    });
    const buffer=Buffer.from(await res.arrayBuffer());
    return {ok:res.ok,status:res.status,contentType:res.headers.get("content-type")||"",buffer,
      text:()=>buffer.toString("utf8"),json:<T>()=>JSON.parse(buffer.toString("utf8")) as T};
  }
  const { bodyBuf, headers } = await serializeBody(options.body, options.headers || {});
  // Use the system resolver first, including campus VPN and split DNS.
  const deadline = Date.now() + totalTimeoutMs;
  const attempts = [url.hostname];
  let lastErr: Error | undefined;

  for (const ip of attempts) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("DGX request timed out");
    const { response, retryablePreResponseError } = await sendHttpRequestOnce({
      url,
      connectHost: ip,
      method,
      headers,
      bodyBuf,
      connectTimeoutMs: Math.min(3500, remaining),
      totalTimeoutMs: remaining,
    });
    if (response) return response;
    if (retryablePreResponseError) {
      lastErr = retryablePreResponseError;
      if (lastGoodIpByHost.get(url.hostname) === ip) {
        lastGoodIpByHost.delete(url.hostname);
      }
      const dnsBudget = Math.min(650, deadline - Date.now());
      if (ip === url.hostname && dnsBudget > 0) {
        const candidates = await resolveCandidateIps(url.hostname, dnsBudget);
        attempts.push(...candidates.filter(candidate => candidate !== ip).slice(0, 2));
      }
    }
  }

  throw lastErr || new Error(`All DGX edge IPs failed for ${url.hostname}`);
}

export const QWEN_CLONE_LANGUAGES = [
  "english",
  "chinese",
  "french",
  "german",
  "italian",
  "japanese",
  "korean",
  "portuguese",
  "russian",
  "spanish",
] as const;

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
  const gatewayUrl = (
    process.env.DGX_GATEWAY_URL ||
    baseUrl.replace(/\/v1$/, "") ||
    DEFAULT_GATEWAY_URL
  ).replace(/\/+$/, "");
  const apiKey = process.env.DGX_API_KEY || "";
  return { baseUrl, gatewayUrl, apiKey, hasKey: Boolean(apiKey) };
}

export async function listDgxModels(timeoutMs = 12000): Promise<{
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
    const res = await dgxFetch(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      timeoutMs,
    });

    if (!res.ok) {
      return {
        ok: false,
        baseUrl,
        models: [],
        error: `DGX /models returned HTTP ${res.status}`,
      };
    }

    const json = res.json<{
      data?: Array<{ id: string; owned_by?: string }>;
    }>();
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
  fastJson?: boolean;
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
    const res = await dgxFetch(`${baseUrl}/chat/completions`, {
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
        ...(params.fastJson ? {response_format:{type:"json_object"},chat_template_kwargs:{enable_thinking:false}} : {}),
      }),
      timeoutMs: params.timeoutMs ?? 22000,
    });

    const latencyMs = Date.now() - started;

    if (!res.ok) {
      const errText = res.text();
      return {
        ok: false,
        model: params.model,
        content: "",
        latencyMs,
        error: `HTTP ${res.status}${errText ? `: ${errText.slice(0, 180)}` : ""}`,
      };
    }

    const data = res.json<{
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { total_tokens?: number };
    }>();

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
    const isTimeout = /timeout|timed out|abort/i.test(rawMsg);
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

function parseDgxErrorMessage(raw: string, status: number): string {
  try {
    const parsed = JSON.parse(raw) as { message?: string; error?: string; detail?: string };
    return parsed.message || parsed.error || parsed.detail || `DGX returned HTTP ${status}`;
  } catch {
    return raw ? `HTTP ${status}: ${raw.slice(0, 180)}` : `DGX returned HTTP ${status}`;
  }
}

export async function listDgxClones(): Promise<{
  ok: boolean;
  voices: DgxVoiceClone[];
  limits?: DgxVoiceCloneLimits;
  latencyMs: number;
  error?: string;
}> {
  const { gatewayUrl, apiKey, hasKey } = getDgxConfig();
  const started = Date.now();
  if (!hasKey) {
    return { ok: false, voices: [], latencyMs: 0, error: "DGX_API_KEY missing in .env.local" };
  }
  try {
    const res = await dgxFetch(`${gatewayUrl}/voice/clones`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      timeoutMs: 15000,
    });
    const latencyMs = Date.now() - started;
    const text = res.text();
    if (!res.ok) {
      return { ok: false, voices: [], latencyMs, error: parseDgxErrorMessage(text, res.status) };
    }
    const json = JSON.parse(text) as {
      success?: boolean;
      data?: { voices?: DgxVoiceClone[]; limits?: DgxVoiceCloneLimits };
    };
    return {
      ok: true,
      voices: json.data?.voices ?? [],
      limits: json.data?.limits,
      latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      voices: [],
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "Failed to list DGX voice clones",
    };
  }
}

export async function createDgxClone(formData: FormData): Promise<{
  ok: boolean;
  status: number;
  voice?: DgxVoiceClone;
  latencyMs: number;
  error?: string;
}> {
  const { gatewayUrl, apiKey, hasKey } = getDgxConfig();
  const started = Date.now();
  if (!hasKey) {
    return { ok: false, status: 401, latencyMs: 0, error: "DGX_API_KEY missing in .env.local" };
  }
  try {
    const res = await dgxFetch(`${gatewayUrl}/voice/clones`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: formData,
      timeoutMs: 95000,
    });
    const latencyMs = Date.now() - started;
    const text = res.text();
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        latencyMs,
        error: parseDgxErrorMessage(text, res.status),
      };
    }
    const json = JSON.parse(text) as { success?: boolean; data?: DgxVoiceClone };
    return { ok: true, status: res.status, voice: json.data, latencyMs };
  } catch (err) {
    return {
      ok: false,
      status: 504,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "Voice clone creation failed",
    };
  }
}

export async function updateDgxCloneSharing(voiceId: string, shared: boolean): Promise<{
  ok: boolean;
  status: number;
  voice?: DgxVoiceClone;
  latencyMs: number;
  error?: string;
}> {
  const { gatewayUrl, apiKey, hasKey } = getDgxConfig();
  const started = Date.now();
  if (!hasKey) {
    return { ok: false, status: 401, latencyMs: 0, error: "DGX_API_KEY missing in .env.local" };
  }
  try {
    const res = await dgxFetch(`${gatewayUrl}/voice/clones/${encodeURIComponent(voiceId)}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ shared }),
      timeoutMs: 15000,
    });
    const latencyMs = Date.now() - started;
    const text = res.text();
    if (!res.ok) {
      return { ok: false, status: res.status, latencyMs, error: parseDgxErrorMessage(text, res.status) };
    }
    const json = JSON.parse(text) as { data?: DgxVoiceClone };
    return { ok: true, status: res.status, voice: json.data, latencyMs };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "Failed to update clone visibility",
    };
  }
}

export async function deleteDgxClone(voiceId: string): Promise<{
  ok: boolean;
  status: number;
  latencyMs: number;
  error?: string;
}> {
  const { gatewayUrl, apiKey, hasKey } = getDgxConfig();
  const started = Date.now();
  if (!hasKey) {
    return { ok: false, status: 401, latencyMs: 0, error: "DGX_API_KEY missing in .env.local" };
  }
  try {
    const res = await dgxFetch(`${gatewayUrl}/voice/clones/${encodeURIComponent(voiceId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${apiKey}` },
      timeoutMs: 15000,
    });
    const latencyMs = Date.now() - started;
    const text = res.text();
    if (!res.ok) {
      return { ok: false, status: res.status, latencyMs, error: parseDgxErrorMessage(text, res.status) };
    }
    return { ok: true, status: res.status, latencyMs };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "Failed to delete voice clone",
    };
  }
}

export async function getDgxVoiceOptions(): Promise<{
  ok: boolean;
  presets: DgxVoicePreset[];
  sttBackends?: Record<string, unknown>;
  limits?: DgxVoiceCloneLimits;
  latencyMs: number;
  error?: string;
}> {
  const { gatewayUrl, apiKey, hasKey } = getDgxConfig();
  const started = Date.now();
  if (!hasKey) {
    return { ok: false, presets: [], latencyMs: 0, error: "DGX_API_KEY missing in .env.local" };
  }
  try {
    const res = await dgxFetch(`${gatewayUrl}/voice/options`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      timeoutMs: 15000,
    });
    const latencyMs = Date.now() - started;
    const text = res.text();
    if (!res.ok) {
      return { ok: false, presets: [], latencyMs, error: parseDgxErrorMessage(text, res.status) };
    }
    const json = JSON.parse(text) as {
      data?: {
        tts?: {
          backends?: {
            kokoro?: { voices?: Array<Omit<DgxVoicePreset, "backend">> };
            indic?: { voices?: Array<Omit<DgxVoicePreset, "backend">> };
            qwen?: { voices?: Array<Omit<DgxVoicePreset, "backend">> };
          };
        };
        stt?: { backends?: Record<string, unknown> };
        cloned_voices?: { limits?: DgxVoiceCloneLimits };
      };
    };
    const backends = json.data?.tts?.backends;
    const presets: DgxVoicePreset[] = [
      ...(backends?.kokoro?.voices ?? []).map((v) => ({ ...v, backend: "kokoro" as const })),
      ...(backends?.indic?.voices ?? []).map((v) => ({ ...v, backend: "indic" as const })),
      ...(backends?.qwen?.voices ?? []).map((v) => ({ ...v, backend: "qwen" as const })),
    ];
    return {
      ok: true,
      presets,
      sttBackends: json.data?.stt?.backends,
      limits: json.data?.cloned_voices?.limits,
      latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      presets: [],
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "Failed to fetch voice options",
    };
  }
}

export async function synthesizeDgxTts(params: {
  input: string;
  voice: string;
  backend?: "kokoro" | "indic";
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  status: number;
  audioBuffer?: Buffer;
  contentType?: string;
  latencyMs: number;
  error?: string;
}> {
  const { gatewayUrl, apiKey, hasKey } = getDgxConfig();
  const started = Date.now();
  if (!hasKey) {
    return { ok: false, status: 401, latencyMs: 0, error: "DGX_API_KEY missing in .env.local" };
  }
  const cleanInput = params.input.trim();
  if (!cleanInput || cleanInput.length > 1500) {
    return {
      ok: false,
      status: 400,
      latencyMs: 0,
      error: "TTS input must be between 1 and 1500 characters.",
    };
  }

  const isIndicVoice =
    params.backend === "indic" ||
    /^(hi_|doi_|ur_|ks_)/.test(params.voice);

  const payload: Record<string, string> = {
    input: cleanInput,
    voice: params.voice,
  };
  if (isIndicVoice && !params.voice.startsWith("vc_") && !params.voice.startsWith("qwen_")) {
    payload.backend = "indic";
  }

  try {
    const res = await dgxFetch(`${gatewayUrl}/voice/tts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      timeoutMs: params.timeoutMs ?? 95000,
    });
    const latencyMs = Date.now() - started;
    const contentType = res.contentType || "audio/mpeg";
    if (!res.ok) {
      const text = res.text();
      return {
        ok: false,
        status: res.status,
        latencyMs,
        error: parseDgxErrorMessage(text, res.status),
      };
    }
    return {
      ok: true,
      status: res.status,
      audioBuffer: res.buffer,
      contentType,
      latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      status: 504,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "TTS synthesis failed",
    };
  }
}

export async function transcribeDgxStt(params: {
  audioBuffer: Buffer;
  fileName: string;
  mimeType?: string;
  backend?: "whisper" | "indic";
  language?: string;
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  status: number;
  text?: string;
  language?: string;
  raw?: unknown;
  latencyMs: number;
  error?: string;
}> {
  const { gatewayUrl, apiKey, hasKey } = getDgxConfig();
  const started = Date.now();
  if (!hasKey) {
    return { ok: false, status: 401, latencyMs: 0, error: "DGX_API_KEY missing in .env.local" };
  }

  const query = new URLSearchParams();
  if (params.backend === "indic") {
    query.set("backend", "indic");
    query.set("language", params.language || "hi");
  }
  const qs = query.toString();
  const url = `${gatewayUrl}/voice/stt${qs ? `?${qs}` : ""}`;

  const fd = new FormData();
  const blob = new Blob([new Uint8Array(params.audioBuffer)], {
    type: params.mimeType || "audio/mpeg",
  });
  fd.set("audio_file", blob, params.fileName || "audio.mp3");

  try {
    const res = await dgxFetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: fd,
      timeoutMs: params.timeoutMs ?? 45000,
    });
    const latencyMs = Date.now() - started;
    const rawText = res.text();
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        latencyMs,
        error: parseDgxErrorMessage(rawText, res.status),
      };
    }
    const parsed = JSON.parse(rawText) as {
      text?: string;
      transcript?: string;
      language?: string;
      data?: { text?: string; transcript?: string; language?: string };
    };
    const transcript =
      parsed.data?.text ||
      parsed.data?.transcript ||
      parsed.text ||
      parsed.transcript ||
      "";
    const detectedLang = parsed.data?.language || parsed.language;
    return {
      ok: true,
      status: res.status,
      text: transcript,
      language: detectedLang,
      raw: parsed,
      latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "STT request failed",
    };
  }
}

export interface DgxVoiceAgentSession {
  session_id: string;
  call_id: string;
  join_url: string;
  join_token: string;
  expires_in: number;
  qrDataUri?: string;
  display?: {
    agent_name?: string;
    subtitle?: string;
    show_result?: boolean;
  };
  metadata?: Record<string, unknown>;
  status?: string;
  result?: {
    transcript?: string;
    score?: number | null;
    score_100?: number | null;
    breakdown?: {
      clarity?: number;
      fluency?: number;
      confidence?: number;
      relevance?: number;
      [k: string]: number | undefined;
    };
    rationale?: string;
  };
}

export async function createDgxVoiceAgentSession(params: {
  system_prompt: string;
  first_message?: string;
  voice?: string;
  llm_model?: string;
  stt?: { backend: "whisper" | "indic_conformer"; language?: string; hint?: string };
  max_duration_secs?: number;
  scoring?: boolean;
  display?: { agent_name?: string; subtitle?: string; title?: string; description?: string; show_result?: boolean };
  metadata?: Record<string, unknown>;
  qr?: boolean;
}): Promise<{ ok: boolean; data?: DgxVoiceAgentSession; latencyMs: number; error?: string }> {
  const { gatewayUrl, apiKey, hasKey } = getDgxConfig();
  const started = Date.now();
  if (!hasKey) {
    return { ok: false, latencyMs: 0, error: "DGX_API_KEY missing in .env.local" };
  }
  try {
    const res = await dgxFetch(`${gatewayUrl}/voice-agent/sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(params),
      timeoutMs: 25000,
    });
    const latencyMs = Date.now() - started;
    const raw = res.text();
    if (!res.ok) {
      return { ok: false, latencyMs, error: parseDgxErrorMessage(raw, res.status) };
    }
    const json = JSON.parse(raw) as { data?: DgxVoiceAgentSession };
    return { ok: true, data: json.data, latencyMs };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "Failed to create voice agent session",
    };
  }
}

export async function getDgxVoiceAgentSession(sessionId: string): Promise<{
  ok: boolean;
  data?: DgxVoiceAgentSession;
  latencyMs: number;
  error?: string;
}> {
  const { gatewayUrl, apiKey, hasKey } = getDgxConfig();
  const started = Date.now();
  if (!hasKey) {
    return { ok: false, latencyMs: 0, error: "DGX_API_KEY missing in .env.local" };
  }
  try {
    const res = await dgxFetch(`${gatewayUrl}/voice-agent/sessions/${encodeURIComponent(sessionId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      timeoutMs: 15000,
    });
    const latencyMs = Date.now() - started;
    const raw = res.text();
    if (!res.ok) {
      return { ok: false, latencyMs, error: parseDgxErrorMessage(raw, res.status) };
    }
    const json = JSON.parse(raw) as { data?: DgxVoiceAgentSession };
    return { ok: true, data: json.data, latencyMs };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "Failed to inspect voice agent session",
    };
  }
}

export async function getDgxVoiceAgentIceConfig(joinToken: string): Promise<{
  ok: boolean;
  iceConfig?: Record<string, unknown>;
  error?: string;
}> {
  const { gatewayUrl } = getDgxConfig();
  try {
    const res = await dgxFetch(
      `${gatewayUrl}/voice-agent/demo/api/ice-config?token=${encodeURIComponent(joinToken)}`,
      { timeoutMs: 12000 },
    );
    const raw = res.text();
    if (!res.ok) {
      return { ok: false, error: parseDgxErrorMessage(raw, res.status) };
    }
    return { ok: true, iceConfig: JSON.parse(raw) as Record<string, unknown> };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "ICE config fetch failed" };
  }
}

export async function postDgxVoiceAgentOffer(
  joinToken: string,
  offer: { sdp: string; type: string; pc_id?: string | null; restart_pc?: boolean },
): Promise<{
  ok: boolean;
  answer?: { sdp: string; type: RTCSdpType; pc_id?: string };
  error?: string;
}> {
  const { gatewayUrl } = getDgxConfig();
  try {
    const res = await dgxFetch(
      `${gatewayUrl}/voice-agent/demo/api/offer?token=${encodeURIComponent(joinToken)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sdp: offer.sdp,
          type: offer.type || "offer",
          pc_id: offer.pc_id ?? null,
          restart_pc: offer.restart_pc ?? false,
        }),
        timeoutMs: 20000,
      },
    );
    const raw = res.text();
    if (!res.ok) {
      return { ok: false, error: parseDgxErrorMessage(raw, res.status) };
    }
    return {
      ok: true,
      answer: JSON.parse(raw) as { sdp: string; type: RTCSdpType; pc_id?: string },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "WebRTC offer failed" };
  }
}
