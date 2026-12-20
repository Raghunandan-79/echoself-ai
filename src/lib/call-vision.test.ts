/// <reference types="bun" />
import { expect, test } from "bun:test";
import { asksForObjectLabel, asksOnlyForHeldObject, firstVisualSentence, localObjectReply, needsCallCamera } from "./call-vision";
import type { YoloDetectedObject } from "./local-engine";

test("a fresh held-item question keeps the answer and drops extra scene commentary", () => {
  expect(asksOnlyForHeldObject("What am I holding in my hand?")).toBe(true);
  expect(asksOnlyForHeldObject("What am I holding and what am I wearing?")).toBe(false);
  expect(asksOnlyForHeldObject("Can you read the label on what I'm holding?")).toBe(false);
  expect(firstVisualSentence("You're holding a mouse. You're also wearing a gray jacket."))
    .toBe("You're holding a mouse.");
  expect(firstVisualSentence("Could you hold it closer?")).toBe("Could you hold it closer?");
});

test("casual references and math questions do not attach a webcam frame", () => {
  expect(needsCallCamera("Explain this equation and solve it.")).toBe(false);
  expect(needsCallCamera("What am I holding?")).toBe(true);
  expect(needsCallCamera("What color is it?", "What am I holding?")).toBe(true);
  expect(needsCallCamera("What color is it?", "Tell me about Mars")).toBe(false);
});

test("a camera timetable can inform counselling without taking the one-line object path", () => {
  expect(needsCallCamera("Can you help me plan my week around this timetable?")).toBe(true);
  expect(needsCallCamera("I keep falling behind in two subjects.")).toBe(false);
  expect(asksForObjectLabel("I'm holding this timetable. Help me plan my week.")).toBe(false);
});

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
