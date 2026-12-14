/// <reference types="bun" />
import { expect, test } from "bun:test";
import { asksForObjectLabel, localObjectReply } from "./call-vision";
import type { YoloDetectedObject } from "./local-engine";

function detection(label: string, confidence: number, flags: Partial<YoloDetectedObject> = {}): YoloDetectedObject {
  return { label, confidence, isPerson: false, boxNorm: [0.2, 0.2, 0.4, 0.6], ...flags };
}

test("local fallback never claims a detected item is being held", () => {
  const reply = localObjectReply([detection("cell phone", 0.85)], "What am I holding?");
  expect(reply).toContain("looks like a cell phone");
  expect(reply).toContain("can’t tell whether");
  expect(reply).not.toContain("85%");
});

test("furniture, weak guesses and ambiguous detections stay out of the fallback reply", () => {
  expect(localObjectReply([detection("chair", 0.94, { isBackgroundFurniture: true })], "What is this?")).toBe("");
  expect(localObjectReply([detection("remote", 0.4)], "What is this?")).toBe("");
  expect(localObjectReply([detection("remote", 0.84), detection("cell phone", 0.78)], "What is this?")).toBe("");
});

test("only straightforward object identification can use the fallback", () => {
  expect(asksForObjectLabel("What am I holding?")).toBe(true);
  expect(asksForObjectLabel("What brand is the object in my hand?")).toBe(false);
  expect(asksForObjectLabel("Read what I'm holding")).toBe(false);
});
