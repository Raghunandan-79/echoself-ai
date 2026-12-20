import {expect,test} from "bun:test";
import {interviews,validAnswers,starter,interviewPrompt} from "./interviews";
import {roles} from "./guides";

test("each role has its own bounded interview",()=>{
  for(const role of roles){
    const notes=interviews[role].questions.map((_,i)=>"detail "+i);
    expect(validAnswers(notes,role)).toBe(true);
    expect(validAnswers(notes.slice(1),role)).toBe(false);
    expect(validAnswers(notes.map(()=>" "),role)).toBe(false);
    expect(validAnswers(notes.map(()=>"x".repeat(1201)),role)).toBe(false);
    for(const note of notes)expect(interviewPrompt(role,notes)).toContain(note);
  }
});
test("the user's problem takes priority over technical interests",()=>{
  const suggestion=starter("project",["I study Java","campus bus delays","one week"]);
  expect(suggestion).toContain("shuttle");
  expect(suggestion).toContain("one week");
  expect(suggestion).toContain("Java");
  expect(starter("project",["JS","lab booking","two weeks"])).toContain("double bookings");
});
