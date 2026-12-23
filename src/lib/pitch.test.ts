import {expect,test} from "bun:test";
import {addAnswer, durations, isFinal, modelContext, parseTurn,timeLeft,validSession,type Interview} from "./pitch";

const session=():Interview=>({pitch:"Help students find lab rooms.",rounds:[],minutes:18,remaining:1080,finish:false});
test("preserve final paragraphs when tasks are missing, duplicated or malformed",()=>{
  const keep="Your pitch explains why first-year students struggle to find their lab rooms.";
  const task={task:"Test the campus map.",evidence:"Record the time to reach the lab."};
  for(const actions of [undefined,[null,task,task,{task:42}]]){
    const raw=JSON.stringify({review:{keep:[keep],improve:keep,next:keep,actions}});
    const result=parseTurn(raw,{...session(),finish:true});
    if(!result || !("review" in result))throw Error("Lost report");
    expect(result.review.keep).toBe(keep);
    expect(new Set(result.review.actions.map(a=>a.task)).size).toBe(5);
    if(actions)expect(result.review.actions[0]).toEqual(task);
  }
});
for(const minutes of durations)test(minutes+" minute interview continues until the deadline",()=>{
  const deadline=minutes*60000;
  const s={...session(),minutes};
  for(let now=0;now<deadline;now+=30000){
    s.remaining=timeLeft(deadline,now);
    const turn={question:"Which result supports claim "+now+"?"};
    if(!("question" in turn))throw Error("Premature feedback");
    expect(parseTurn(turn.question,s)).toEqual(turn);
    s.rounds.push({...turn,answer:"From 10 minutes to 3 minutes"});
    expect(validSession(s)).toBe(true);
  }
  expect(new Set(s.rounds.map(r=>r.question)).size).toBe(minutes*2);
  s.remaining=timeLeft(deadline,deadline);
  expect(isFinal(s)).toBe(true);
  expect(parseTurn('{"keep":"A","improve":"B","next":"C"}',s)).toBeNull();
  expect(parseTurn('{"keep":"A"}',s)).toBeNull();
});
test("early finish works with just a pitch and skips an unanswered question",()=>{
  const s={...session(),finish:true};
  expect(isFinal(s)).toBe(true);
  expect(parseTurn("Another question?",s)).toBeNull();
  expect(addAnswer(s,"Why now?"," ")).toEqual(s);
  expect(timeLeft(50,51)).toBe(0);
  expect(timeLeft(50,49)).toBe(1);
});
test("reject invalid timing or repeated questions",()=>{
  const s=session();
  expect(parseTurn("What problem? Who cares?",s)).toBeNull();
  const question="How would you test that?";
  expect(parseTurn(question,s)).toEqual({question});
  s.rounds.push({question,answer:"With a pilot"});
  expect(parseTurn(question,s)).toBeNull();
  expect(validSession(s)).toBe(true);
  expect(validSession({...s,pitch:" "})).toBe(false);
  expect(validSession({...s,remaining:1081})).toBe(false);
  expect(validSession({...s,minutes:1})).toBe(false);
});
test("latest answer informs the next question and survives context compression",()=>{
  const s=session();
  s.rounds=Array.from({length:35},(_,i)=>({question:"Question "+i+"?",answer:"a".repeat(4500)}));
  s.rounds.push({question:"You mentioned students. Where does the current approach fail them?",answer:"We charge a monthly subscription"});
  expect(modelContext(s)).toContain("monthly subscription");
  expect(modelContext(s).length).toBeLessThan(15000);
});
test("calculate only an explicitly stated percentage base",()=>{
  const s=session();
  s.pitch="A visit costs 500. We charge a 3% fee on 8,000 rupees of rent.";
  expect(JSON.parse(modelContext(s)).calculations).toEqual([{ratePercent:3,base:8000,result:240}]);
  s.pitch="We charge 3%. We have 8000 visitors.";
  expect(JSON.parse(modelContext(s)).calculations).toEqual([]);
});
