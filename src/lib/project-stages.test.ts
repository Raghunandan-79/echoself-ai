import { expect, test } from "bun:test";
import { newBook, saved, checkpoint, validBook, stageAdvice, stagePrompt, stages } from "./project-stages";
import { validReview } from "./mentor";

test("all eight stages can be completed, revised and reloaded", () => {
  const book = newBook();
  expect(book).toHaveLength(8);
  for (const [index, e] of book.entries()) {
    expect(checkpoint(e).versions).toHaveLength(0);
    e.notes = stages[index].labels.map(label => "Example " + label);
    book[index] = checkpoint(e);
    expect(checkpoint(book[index]).versions).toHaveLength(1);
  }
  expect(book.every(saved)).toBe(true);
  book[2].notes[2] = "Updated milestone";
  expect(saved(book[2])).toBe(false);
  book[2] = checkpoint(book[2]);
  expect(book[2].versions[0].notes[2]).not.toContain("Updated");
  expect(book[2].versions[1].notes[2]).toBe("Updated milestone");
  expect(validBook(JSON.parse(JSON.stringify(book)))).toBe(true);
});
test("stage guidance uses the correct task and preceding notes", () => {
  const stage = {index:6,notes:["T1","",""],previous:["Pilot completed","",""]};
  expect(stageAdvice(stage)).toContain("baseline");
  expect(stagePrompt(stage)).toContain("Pilot completed");
  const request = {brief:["","","",""],question:"Review",history:[],stage};
  expect(validReview(request)).toBe(true);
  for (const change of [{index:8},{index:-1},{notes:["one"]},{previous:null},{notes:["x".repeat(901),"",""]}]) {
    expect(validReview({...request,stage:{...stage,...change}})).toBe(false);
  }
});
