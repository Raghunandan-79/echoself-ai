const synonyms=[
  "approval approve approved permission authorisation authorization clearance",
  "submit submission submitting submissions file filing send",
  "documents document paperwork attachments forms form",
  "required require requirements need needed mandatory",
  "deadline deadlines due date dates cutoff",
  "proposal synopsis proposals",
  "method methods approach methodology technique algorithm",
  "measure measurement metric metrics accuracy precision performance",
  "validation validate testing tests test evaluation evaluate",
  "outcome outcomes results findings result",
  "limitations weakness weaknesses risks risk constraints",
  "problem motivation challenge objective objectives purpose",
  "architecture design implementation components",
  "attendance presence", "credits credit", "project projects", "mentor supervisor guide adviser advisor",
  "where location portal", "who person contact", "when timing"
];
const dictionary=new Map(synonyms.flatMap(g=>g.split(" ").map(w=>[w,g.split(" ")[0]] as const)));
const stop=new Set("a an the what are is to how do does for can would should my me of in that by and have which please tell about your i we with this on show explain you our".split(" "));
export function vector(text:string){
  const counts=new Map<string,number>();
  for(const t of text.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]){
    if(stop.has(t))continue;
    const key=dictionary.get(t)||t;
    counts.set(key,Math.min(3,(counts.get(key)||0)+1));
  }
  return counts;
}
export function score(a:Map<string,number>,b:Map<string,number>){
  let dot=0,x=0,y=0;
  for(const [k,n] of a){x+=n*n;dot+=n*(b.get(k)||0);}
  for(const n of b.values())y+=n*n;
  return dot/Math.sqrt(x*y||1);
}
const checks:[string,RegExp,string][]=[
  ["Problem",/problem|objective|motivation|purpose/i,"Describe who experiences the problem and how often."],
  ["Requirements",/shall|functional requirement|user stor|must support/i,"Add a measurable requirement and assign it an ID."],
  ["Method",/method|architectur|algorithm|approach/i,"Explain why the chosen method fits better than an alternative."],
  ["Evidence",/benchmark|dataset|baseline|test case|validation|evaluation/i,"Include a baseline and a repeatable test."],
  ["Results",/results?|accuracy|latency|findings/i,"Show an observed result and explain how it was measured."],
  ["Limitations",/limitation|constraint|threats to validity|failure mode/i,"Record a known failure and how it affects the conclusion."]
];
export function reviewDocument(pages:string[]){
  return checks.map(([label,pattern,tip])=>({label,page:pages.findIndex(p=>pattern.test(p))+1,tip}));
}
export type Material={name:string;pages:string[];unit:string;review:ReturnType<typeof reviewDocument>};
export function retrieve(doc:Material,q:string){
  const query=vector(q);
  const ranked=doc.pages.flatMap((text,i)=>{
    const parts=[];
    for(let k=0;k<text.length;k+=490){
      const part=text.slice(k,k+570);
      parts.push({page:i+1,text:part,score:score(query,vector(part))});
    }
    return parts;
  }).sort((a,b)=>b.score-a.score);
  const general=/review|improve|summary|summari[sz]e|missing|gaps?|analyse|analyze/i.test(q);
  const hits=ranked.filter(r=>r.score>0 || general).slice(0,2);
  return {name:doc.name,unit:doc.unit,passages:hits.map(({page,text})=>({page,text})),missing:doc.review.filter(x=>!x.page).map(x=>x.label)};
}
export function validEvidence(x:unknown):x is ReturnType<typeof retrieve>{
  const v=x as ReturnType<typeof retrieve>;
  return !!v && typeof v.name==="string" && v.name.length<=150 && ["page","section"].includes(v.unit) &&
    Array.isArray(v.passages) && v.passages.length<=2 && v.passages.every(t=>t && Number.isInteger(t.page) && t.page>0 && t.page<=100 && typeof t.text==="string" && t.text.length<=570) &&
    Array.isArray(v.missing) && v.missing.length<=checks.length && v.missing.every(t=>checks.some(([name])=>name===t));
}
