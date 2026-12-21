import { expect, test } from "bun:test";
import { avatarCommand } from "./avatar-command";

test("preserves cue positions, closures and pauses",()=>{
  const c=avatarCommand("Who uses this?", "/a.wav", [[0,80,21],[80,90,2],[170,40,0]]);
  expect(c.visemes.map(v=>v.shape)).toEqual(["MBP","AA","silence"]);
  expect(c.visemes[1].startMs).toBe(80);
  expect(c.emotion).toBe("curious");
});
test("uncued audio stays uncued",()=>{
  const c=avatarCommand("That sounds difficult. What happened?", "/b.wav");
  expect(c.emotion).toBe("concerned");
  expect(c.visemes).toEqual([]);
});
