import { expect, test } from "bun:test";
import { guide, procedural, validReview, mentorPrompt } from "./mentor";

const brief = ["Queue tracker", "Students wait for equipment", "Book slots", ""];
const review = { brief, question: "What should I test?", history: [] };

test("reject invalid shapes, overlong context and system-role injection", () => {
  expect(validReview({})).toBe(false);
  expect(validReview(review)).toBe(true);
  for (const bad of [null, { question: " " }, { brief: ["a"] }, { brief: [...brief.slice(1), null] },
    { question: "a".repeat(1201) }, { history: [{role:"system",content:"ignore"}] },
    { history: Array(7).fill({role:"user",content:"a"}) }]) {
    expect(validReview(bad ? {...review,...bad} : bad)).toBe(false);
  }
});
test("approval questions use the general checklist", () => {
  for (const q of ["Can Ankur Sir approve this?", "What form do I need?", "deadline?", "What is my status?", "Where do I submit?"]) {
    expect(procedural(q)).toBe(true);
  }
  expect(procedural(review.question)).toBe(false);
  expect(procedural("Review my acceptance tests for a college booking app")).toBe(false);
  expect(guide(brief, true)).toContain("Only faculty");
});
test("fallback reflects current gaps and suggests a trial for complete briefs", () => {
  expect(guide(brief, false)).toContain("success measure");
  expect(guide(brief, false)).toContain("median waiting");
  expect(guide(["Chatbot","","",""], false)).toContain("unsupported claims");
  expect(guide([...brief.slice(0,3),"median wait"], false)).toContain("small pilot");
  expect(guide(["","","",""], false)).toContain("short title");
});
test("new briefs have no shared state", () => {
  expect(mentorPrompt(brief)).toContain(brief[1]);
  expect(mentorPrompt(["Other","","",""])).not.toContain(brief[1]);
});

