/// <reference types="bun" />
import { expect, test } from "bun:test";
import { createConversationMotion } from "./conversation-motion";

test("a response to listening starts after a pause and settles before the next nod", () => {
  const move = createConversationMotion();
  const rest = move(0, "listening").pitch;
  expect(move(.5, "listening").pitch).toBe(rest);
  move(.62, "listening");
  expect(move(.81, "listening").pitch - rest).toBeGreaterThan(.08);
  expect(move(1.2, "listening").pitch).toBe(rest);
  move(4.45, "listening");
  expect(move(4.64, "listening").pitch).toBeGreaterThan(rest);
});

test("speech stresses do not cause repeated nods within a single beat", () => {
  const move = createConversationMotion();
  move(0, "speaking", true);
  expect(move(.2, "speaking", true).pitch).toBeGreaterThan(.04);
  expect(move(.7, "speaking", true).pitch).toBe(0);
  move(.95, "speaking", true);
  expect(move(1.15, "speaking").pitch).toBeGreaterThan(.04);
});
