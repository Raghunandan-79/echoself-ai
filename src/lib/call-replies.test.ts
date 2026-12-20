/// <reference types="bun" />
import { expect, test } from "bun:test";
import { callIssue, callModelPlan, requestCallReply, spokenReply } from "./call-replies";
import { KNOWN_DGX_CATALOG } from "./dgx";

test("voice turns use DGX fast or reasoning models and visual turns use DGX vision", () => {
  const casual = callModelPlan("How are you?", false, true, "");
  const reasoning = callModelPlan("Solve this equation", false, true, "");
  const visual = callModelPlan("What am I holding?", true, true, "");
  expect(casual.model).toBe(process.env.DGX_FAST_MODEL || "qwen3.8-flash-next");
  expect(reasoning.model).toBe(process.env.DGX_REASONING_MODEL || "gpt-oss:20b");
  expect(reasoning.maxTokens).toBeGreaterThan(casual.maxTokens);
  expect(visual.model).toBe(process.env.DGX_VISION_MODEL || "qwen3-vl:8b-instruct");
  expect(callModelPlan("Compare the options", false, true, "llama3.1:8b").model).toBe("llama3.1:8b");
});

test("a nearly exhausted reply budget skips the model catalog", async () => {
  const result = await requestCallReply({model: "missing", messages: [], timeoutMs: 9000}, false,
    async ({model}) => ({ model, ok: false, error: "HTTP 503", content: "", latencyMs: 8500 }),
    async () => { throw Error("unexpected catalog request"); });
  expect(result.error).toBe("HTTP 503");
});

test("an empty live text response retries the configured text model directly", async () => {
  const attempts: Array<{ model: string; timeoutMs?: number }> = [];
  const defaultText = process.env.DGX_DEFAULT_MODEL || "llama3.1:8b";
  const fast = "test-fast-call-model";
  const result = await requestCallReply({model: fast, messages: [], timeoutMs: 9000}, false,
    async ({model, timeoutMs}) => {
      attempts.push({model, timeoutMs});
      return model === fast
        ? {model, ok: true, content: "", latencyMs: 1200}
        : {model, ok: true, content: "That sounds like a lot to carry.", latencyMs: 600};
    },
    async () => { throw Error("text fallback should not wait for the catalog"); });
  expect(attempts.map(call => call.model)).toEqual([fast, defaultText]);
  expect(attempts[1].timeoutMs).toBeLessThanOrEqual(7800);
  expect(result.content).toBe("That sounds like a lot to carry.");
});

test("detector scores stay out of replies while ordinary percentages remain", () => {
  expect(spokenReply("I see a phone (80% confidence).")).toBe("I see a phone.");
  expect(spokenReply("Battery is 80%.")).toBe("Battery is 80%.");
});

test("failed requests give a specific diagnosis without speaking server status or raw errors", () => {
  const cases = ["HTTP 401: private", "HTTP 429", "HTTP 503", "ENOTFOUND", "Timed out", ""];
  const issues = cases.map(callIssue);
  expect(new Set(issues).size).toBe(cases.length);
  expect(issues.join(" ")).not.toMatch(/offline|private/i);
});

test("an unavailable vision model retries only an advertised vision model", async () => {
  const attempts: string[] = [];
  const result = await requestCallReply({ model: "missing", messages: [] }, true,
    async ({model}) => {
      attempts.push(model);
      return model === "missing"
        ? { model, ok: false, error: "HTTP 404", content: "", latencyMs: 2 }
        : { model, ok: true, content: "Hello", latencyMs: 3 };
    },
    async () => ({ ok: true, baseUrl: "", models: Object.values(KNOWN_DGX_CATALOG)
      .map(m => ({ ...m, ownedBy: "test" })) }));
  expect(attempts).toEqual(["missing", "qwen3-vl:8b-instruct"]);
  expect(result.content).toBe("Hello");
});

test("access failures do not trigger model retries", async () => {
  const result = await requestCallReply({model: "test", messages: []}, false,
    async ({model}) => ({ model, ok: false, error: "HTTP 403", content: "", latencyMs: 1 }),
    async () => { throw Error("unexpected catalog request"); });
  expect(result.error).toBe("HTTP 403");
});
