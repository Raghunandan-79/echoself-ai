/// <reference types="bun" />
import { expect, test } from "bun:test";
import { listeningTurnComplete } from "./active-listening";

test("voice capture keeps mid-thought pauses in the same turn", () => {
  expect(listeningTurnComplete(1850, 100, 1000)).toBe(false);
  expect(listeningTurnComplete(2100, 100, 1000)).toBe(true);
});

test("the turn limit starts at speech onset and applies during continuous speech", () => {
  expect(listeningTurnComplete(28999, 4000, 28999)).toBe(false);
  expect(listeningTurnComplete(29000, 4000, 29000)).toBe(true);
});
