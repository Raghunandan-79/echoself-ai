import { callDgxChat, listDgxModels } from "./dgx";

export function callModelPlan(question: string, vision: boolean, live: boolean, preferredModel: string) {
  const defaultModel = process.env.DGX_DEFAULT_MODEL || "llama3.1:8b";
  const reasoningModel = process.env.DGX_REASONING_MODEL || "gpt-oss:20b";
  if (vision) return {
    model: process.env.DGX_VISION_MODEL || "qwen3-vl:8b-instruct",
    maxTokens: live ? 120 : 220,
    timeoutMs: live ? 15000 : 25000,
  };

  const needsReasoning = /\b(solve|calculate|equation|prove|derive|debug|analy[sz]e|compare|reasoning|step[ -]by[ -]step)\b/i.test(question);
  const model = preferredModel || (needsReasoning ? reasoningModel
    : live ? process.env.DGX_FAST_MODEL || "qwen3.8-flash-next" : defaultModel);
  const reasoning = model === reasoningModel || model.startsWith("gpt-oss:");
  return {
    model,
    maxTokens: reasoning ? 768 : live ? 100 : 180,
    timeoutMs: reasoning ? 18000 : live ? 9000 : 18000,
  };
}

export function spokenReply(text: string) {
  return text.replace(/\s*\(\s*\d+(?:\.\d+)?%\s+confidence\s*\)/gi, "")
    .replace(/\s*,?\s+with\s+\d+(?:\.\d+)?%\s+confidence\b/gi, "").trim();
}

export function callIssue(error = "") {
  if (!error) return "The model returned an empty reply. Please try again.";
  if (/DGX_API_KEY/.test(error)) return "The college AI key is missing. Check DGX_API_KEY in .env.local.";
  if (/^HTTP (401|403)\b/.test(error)) return "The college AI gateway denied access. Check the API key and model permissions.";
  if (/^HTTP 429\b/.test(error)) return "The college AI request limit was reached. Try again shortly.";
  if (/^HTTP (400|404|422)\b/.test(error)) return "The gateway rejected the request. Check the selected model and API path.";
  if (/^HTTP \d+/.test(error)) return `The AI gateway returned ${error.split(":")[0].slice(0,8)}. Try again shortly.`;
  if (/ENOTFOUND|EAI_AGAIN/i.test(error)) return "The college AI address could not be resolved. Check DNS and the gateway URL.";
  if (/timeout|timed out/i.test(error)) return "The AI request timed out. Please try again.";
  return "EchoSelf couldn’t complete this AI request. Check the gateway connection.";
}

export async function requestCallReply(
  params: Parameters<typeof callDgxChat>[0], vision: boolean,
  chat = callDgxChat, catalog = listDgxModels,
) {
  const first = await chat(params);
  if (first.content || (first.error && !/^HTTP (400|404|422|502|503)\b/.test(first.error))) return first;
  const started = Date.now();
  const remainingBeforeLookup = (params.timeoutMs ?? 18000) - first.latencyMs;
  if (remainingBeforeLookup < 2000) return first;
  const defaultTextModel = process.env.DGX_DEFAULT_MODEL || "llama3.1:8b";
  let alternate = !vision && params.model !== defaultTextModel ? defaultTextModel : undefined;
  if (!alternate) {
    // Vision requests must keep the image-capable routing on a retry.
    const available = await catalog(Math.min(1500, remainingBeforeLookup - 1500));
    alternate = available.models.find(m => m.id !== params.model &&
      (vision ? m.supportsVision : !m.supportsVision && /^(llm|fast_llm)$/.test(m.role) &&
        !/embed|rerank|tts|whisper|audio|moderation/i.test(m.id)))?.id;
  }
  const remaining = (params.timeoutMs ?? 18000) - first.latencyMs - (Date.now() - started);
  if (!alternate || remaining < 1500) return first;
  const retry = await chat({ ...params, model: alternate, maxTokens: Math.min(params.maxTokens ?? 180, 180), timeoutMs: remaining });
  return { ...retry, latencyMs: first.latencyMs + Date.now() - started };
}
