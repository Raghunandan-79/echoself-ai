import { test, expect } from "bun:test";
import { roles, isRole, localAnswer, urgent, needsSource } from "./guides";
import { lookup } from "./guide-sources";
import { POST } from "../app/api/mentor/route";

const record = { role:"academic", approved:true, title:"Test handbook", owner:"Test office", reviewer:"Reviewer",
  effective:"2026-02-01", expires:"2026-12-31", revision:"3", section:"2", questions:["What credits?"], excerpt:"Example only" };
test("sources require current dates, reviewer, exact question and scope",()=>{
  const run = (items:unknown[]) => lookup(items,"academic","WHAT CREDITS","2026-06-01");
  expect(run([record])?.source).toContain("Test handbook");
  expect(run([record,record])).toBeNull();
  for (const change of [{role:"study"},{reviewer:""},{effective:"2027-01-01"},{expires:"2026-05-01"},{expires:"2026-02-30"},{approved:false},{questions:["Something else"]}]) {
    expect(run([{...record,...change}])).toBeNull();
  }
  expect(lookup([record],"wellbeing","What credits?","2026-06-01")).toBeNull();
});
const base = {brief:["","","",""],question:"What should I do next?",history:[]};
test("distinct fallback for each role and urgent routing",()=>{
  expect(new Set(roles.map(role=>localAnswer(role,base))).size).toBe(5);
  for (const role of roles) expect(localAnswer(role,{...base,question:"I might hurt myself"})).toBe(urgent);
  expect(isRole("constructor")).toBe(false);
  expect(needsSource("How many credits are required?")).toBe(true);
});
const submit = (data:unknown) => POST(new Request("http://localhost/api/mentor",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}));
test("API rejects invalid identities and cross-role project data",async()=>{
  expect((await submit({...base,role:"admin"})).status).toBe(400);
  expect((await submit({...base,role:"career",brief:["Secret","","",""]})).status).toBe(400);
  expect((await submit({...base,role:"wellbeing",stage:{index:0,previous:[],notes:["","",""]}})).status).toBe(400);
  const reply=await (await submit({...base,role:"academic",question:"Is my attendance eligible?"})).json();
  expect(reply.mode).toBe("guide");
  expect(reply.source).toBeUndefined();
});
