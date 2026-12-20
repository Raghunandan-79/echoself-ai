import {writeFileSync,readFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
const url="http://127.0.0.1:"+ (process.env.MENTOR_PORT||"3000")+"/api/mentor";
const brief=["Lab booking","Students double book a slot","A booking calendar","Conflicting bookings"];
const questions=["How do I prepare for approval?","Which form is required?","What is the deadline?","Who can approve my project?","Is my project approved?"];
const rows=[];
async function ask(question,type,image){
  const start=performance.now();
  try{
    const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role:"project",brief,question,history:[],image}),signal:AbortSignal.timeout(35000)});
    const result=await r.json();
    const pass=r.ok && (type==="procedure"?result.mode==="guide" && /faculty|department/i.test(result.reply) :
      type==="image"?!!result.imageReviewed || /couldn.t inspect/i.test(result.reply):["local","ai"].includes(result.mode));
    rows.push({type,mode:result.mode,ms:Math.round(performance.now()-start),pass});
  }catch{rows.push({type,mode:"error",ms:Math.round(performance.now()-start),pass:false});}
}
for(let i=0;i<30;i++)await ask(questions[i%questions.length],"procedure");
for (const q of ["How do I prevent two users reserving the same slot?","Suggest a test for simultaneous requests.","What is a fair baseline for this project?"])await ask(q,"reasoning");
if(process.env.MENTOR_TEST_IMAGE)await ask("What is shown here?","image","data:image/jpeg;base64,"+readFileSync(process.env.MENTOR_TEST_IMAGE).toString("base64"));
const summaries=[...new Set(rows.map(r=>r.type))].map(type=>{
  const group=rows.filter(r=>r.type===type).sort((a,b)=>a.ms-b.ms);
  const pct=p=>group[Math.ceil(group.length*p)-1].ms;
  return {type,count:group.length,passed:group.filter(r=>r.pass).length,medianMs:pct(.5),p95Ms:pct(.95),modes:[...new Set(group.map(r=>r.mode))]};
});
console.log(summaries);
writeFileSync("data/mentor-benchmarks.json",JSON.stringify({run:new Date().toISOString(),summaries,rows},null,2));
