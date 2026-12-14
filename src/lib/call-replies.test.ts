/// <reference types="bun" />
import { expect, test } from "bun:test";
import { callIssue, requestCallReply, spokenReply } from "./call-replies";
import { KNOWN_DGX_CATALOG } from "./dgx";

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
