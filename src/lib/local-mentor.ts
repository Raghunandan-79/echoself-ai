import type {Turn} from "./mentor";

const model="qwen2.5:7b";
const endpoint="http://127.0.0.1:11434/api/chat";
let lastWarm=0;
let warming:Promise<void>|undefined;

// Ask Ollama to load weights only. No student text is sent for warmup.
export function warmLocalMentor(){
  if(warming)return warming;
  if(process.env.DISABLE_LOCAL_MENTOR==="1" || Date.now()-lastWarm<120000)return Promise.resolve();
  lastWarm=Date.now();
  warming=fetch(endpoint,{
    method:"POST",redirect:"error",cache:"no-store",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({model,messages:[],stream:false,keep_alive:"10m",options:{num_ctx:2048}}),
    signal:AbortSignal.timeout(60000)
  }).then(async r=>{await r.text();if(!r.ok)lastWarm=0;}).catch(()=>{lastWarm=0;}).finally(()=>{warming=undefined;});
  return warming;
}

export async function localProjectAnswer(system:string,history:Turn[],question:string,signal:AbortSignal,call=false){
  if(process.env.DISABLE_LOCAL_MENTOR==="1" || signal.aborted) return "";
  try{
    const res=await fetch(endpoint,{
      method:"POST",redirect:"error",cache:"no-store",headers:{"Content-Type":"application/json"},
      signal:AbortSignal.any([signal,AbortSignal.timeout(call?6500:22000)]),
      body:JSON.stringify({
        model,stream:false,keep_alive:"10m",options:{temperature:.25,num_ctx:2048,num_predict:call?80:115},
        messages:[
          {role:"system",content:system.slice(0,2300)+(call?" This is a live call. Give one concrete answer in one or two short spoken sentences, under 25 words.":" Give a complete answer in 50 words or fewer.")},
          ...history.slice(-2).map(({role,content})=>({role,content:content.slice(0,380)})),
          {role:"user",content:question}
        ]
      })
    });
    if(!res.ok)return "";
    const result=await res.json();
    const text=result.message?.content;
    return typeof text==="string" && result.done && result.done_reason!=="length" && text.length<1500 &&
      !/https?:|<think>|\b(approved|rejected|deadline|mandatory|officially|PI360|MIET)\b/i.test(text) ? text.trim() : "";
  }catch{return "";}
}
