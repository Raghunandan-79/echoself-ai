import {test,expect} from "bun:test";
import {buildPitchAgent} from "./pitch-agent";
import {voices,voiceFor,sttFor} from "./pitch-voices";
const session={pitch:"CampusStay verifies apartments.",minutes:18,remaining:830,finish:false,
  rounds:[{question:"What will you charge?",answer:"We charge 3% per booking."}]};
test("the graph retries ungrounded output using the current transcript",async()=>{
  let calls=0;
  const agent=buildPitchAgent(async(system,context)=>{
    expect(context).toContain("CampusStay");
    expect(context).toContain("3% per booking");
    expect(system).toContain("Indian English");
    return JSON.stringify({quote:++calls===1?"5%":"3% per booking",question:"How much of the 3% remains after verification?"});
  });
  const result=await agent.invoke({session,language:"Indian English"});
  expect(result.turn).toEqual({question:"How much of the 3% remains after verification?"});
  expect(calls).toBe(2);
});
test("repeated output never turns into a scripted question",async()=>{
  const agent=buildPitchAgent(async()=>JSON.stringify({quote:"3%",question:"What will you charge?"}));
  const result=await agent.invoke({session,language:"Hindi"});
  expect(result.turn).toBeNull();
  expect(result.attempts).toBe(2);
});
test("feedback is generated at expiry",async()=>{
  const review={keep:"Clear offer. ".repeat(12),improve:"Verify costs. ".repeat(12),next:"Time a visit. ".repeat(12),
    actions:Array.from({length:5},(_,i)=>({task:"Interview customer "+i,evidence:"Write a summary"}))};
  const agent=buildPitchAgent(async(_s,_c,final)=>{expect(final).toBe(true);return JSON.stringify(review);});
  expect((await agent.invoke({session:{...session,remaining:0},language:"Indian English"})).turn).toEqual({review});
});
test("all documented voices select the matching speech recognizer",()=>{
  expect(new Set(voices.map(v=>v.id)).size).toBe(37);
  expect(sttFor(voiceFor("hf_beta")!)).toEqual({backend:"whisper"});
  for(const v of voices.filter(v=>v.code!=="en")){
    expect(sttFor(v)).toEqual({backend:"indic",language:v.code as "hi"|"ks"|"ur"|"doi"});
    expect(v.sample).not.toContain("???");
  }
});

