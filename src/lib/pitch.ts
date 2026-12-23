export const durations = [15, 18, 20] as const;
export type Round = { question: string; answer: string };
export type Session = { pitch: string; rounds: Round[] };
export type Interview = Session & {minutes:number; remaining:number; finish:boolean};
export type Action = { task:string; evidence:string };
export type Review = { keep:string; improve:string; next:string; actions:Action[] };
export const reviewSections=(review:Review)=>[
  ["What worked",review.keep],["What to improve",review.improve],["Next pitch",review.next]
] as const;
export type ResponseTurn = { question: string } | { review: Review };

export const timeLeft = (deadline:number, now:number) => Math.max(0,Math.ceil((deadline-now)/1000));
export const isFinal = (v:Interview) => v.finish || v.remaining === 0;

const valid = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
export function validSession(v: Interview): boolean {
  return valid(v?.pitch, 5000) && Array.isArray(v.rounds) &&
    durations.some(d=>v.minutes===d) && typeof v.finish==="boolean" &&
    Number.isInteger(v.remaining) && v.remaining>=0 && v.remaining<=v.minutes*60 &&
    v.rounds.every(r => valid(r?.question, 300) && valid(r?.answer, 5000));
}

export function addAnswer(session:Session,question:string,text:string):Session {
  const answer=text.trim();
  if(!answer)return session;
  return question ? {...session,rounds:[...session.rounds,{question,answer}]} : {pitch:answer,rounds:[]};
}

// Retain the opening and latest answer. Compress older exchanges for longer interviews.
export function modelContext(v:Interview) {
  const recent=v.rounds.slice(-2);
  const older=v.rounds.slice(0,-2);
  const width=Math.floor(6000/Math.max(1,older.length));
  // Only calculate explicit percentage/base pairs. Do not assume unrelated figures share a unit.
  const latest=recent.at(-1)?.answer??v.pitch;
  const calculations=Array.from(latest.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:(?:fee|commission)\s+)?(?:of|on)\s*(?:rs\.?|\u20b9|inr)?\s*(\d[\d,]*(?:\.\d+)?)/gi))
    .slice(0,5).map(([,rate,base])=>{
      const amount=Number(base.replaceAll(",",""));
      return {ratePercent:Number(rate),base:amount,result:Number((Number(rate)*amount/100).toFixed(4))};
    });
  return JSON.stringify({
    calculations,
    secondsLeft:v.remaining, pitch:v.pitch.slice(0,3000),
    earlier:older.slice(-60).map(r=>[r.question.slice(0,width/2),r.answer.slice(0,width/2)]),
    recent:recent.map(r=>({...r,answer:r.answer.length>2400?r.answer.slice(0,1100)+" ... "+r.answer.slice(-1250):r.answer}))
  });
}

function excerpt(text:string){
  const clean=text.replace(/\s+/g," ").trim();
  return clean.length>145 ? clean.slice(0,142)+"..." : clean;
}

// Keep the five-row workbook usable even when a model omits a task.
export function localReview(session:Session):Review {
  const answers=session.rounds;
  const brief=answers.slice().sort((a,b)=>a.answer.length-b.answer.length)[0];
  const claim=answers.find(r=>/\d/.test(r.answer))?.answer ?? session.pitch;
  const opening=excerpt(session.pitch);
  const weak=brief?excerpt(brief.question):"Who needs this most?";
  const numeric=/\d/.test(claim);
  return {
    keep:'You opened with "'+opening+'". Keep the core offer visible in the first sentence. Show one person using it in a specific situation, then describe the outcome they would notice. That gives a listener a way to judge whether the idea improves on their current approach.',
    improve:brief?'One of your shortest exchanges was "'+weak+'" You answered "'+excerpt(brief.answer)+'". Check whether that response gives the listener a reason to believe your claim. Add one observation, its source and a limitation. If you have no evidence yet, describe how you will collect it.':'There are no completed answers to evaluate yet. Explain what your first customer does today, where that approach breaks down and what it costs them. Separate what you have observed from what you still need to test.',
    next:'Test this statement from your pitch or answers: "'+excerpt(claim)+'". '+(numeric?'Show how you calculated the figure and compare it with a measured result.':'Define one observable outcome and a target before testing.')+' Run a small pilot, record every attempt and decide in advance what result would change your plan.',
    actions:[
      {task:"Rewrite the opening in one sentence.",evidence:"Name the customer, current difficulty and expected benefit."},
      {task:"Strengthen your answer to "+weak,evidence:"One example and a clear statement of what remains unknown."},
      {task:numeric?"Check the assumptions behind "+excerpt(claim):"Choose one measurable benefit.",evidence:numeric?"A calculation with units, sources and a lower-demand case.":"A baseline and a target measured in the same units."},
      {task:"Run a pilot with potential users.",evidence:"Record attempts, completions and reasons for dropping out."},
      {task:"Rehearse the revised pitch.",evidence:"A short recording that includes the evidence and the next milestone."}
    ]
  };
}

export function parseTurn(raw: string, session: Interview): ResponseTurn | null {
  const clean = raw.replace(/^.*?<\/think>/s, "").trim();
  if (!isFinal(session)) {
    const q = clean.replace(/^(question\s*\d*:\s*|["“])/i, "").replace(/["”]$/, "");
    if (!/^[^?\u061f\n]{8,299}[?\u061f]$/.test(q) || session.rounds.some(r => r.question.toLowerCase() === q.toLowerCase())) return null;
    return {question:q};
  }
  try {
    const parsed=JSON.parse(clean.slice(clean.indexOf("{"),clean.lastIndexOf("}")+1));
    const data=parsed.review??parsed;
    const paragraphs=[data.keep,data.improve,data.next].map(v=>Array.isArray(v)?v.join(" "):v);
    if(!paragraphs.every(v=>valid(v,1500)&&v.trim().length>=60))return null;
    const [keep,improve,next]=paragraphs;
    const actions:Action[]=[];
    for(const item of [...(Array.isArray(data.actions)?data.actions:[]),...localReview(session).actions]){
      const task=item?.task?.trim?.(), evidence=item?.evidence?.trim?.();
      if(valid(task,250)&&valid(evidence,250)&&!actions.some(a=>a.task.toLowerCase()===task.toLowerCase())){
        actions.push({task,evidence});
      }
      if(actions.length===5)break;
    }
    return {review:{keep,improve,next,actions}};
  } catch { return null; }
  return null;
}

