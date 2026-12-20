import type {Turn} from "./mentor";

export async function localProjectAnswer(system:string,history:Turn[],question:string,signal:AbortSignal){
  if(process.env.DISABLE_LOCAL_MENTOR==="1" || signal.aborted) return "";
  try{
    const res=await fetch("http://127.0.0.1:11434/api/chat",{
      method:"POST",redirect:"error",cache:"no-store",headers:{"Content-Type":"application/json"},
      signal:AbortSignal.any([signal,AbortSignal.timeout(22000)]),
      body:JSON.stringify({
        model:"qwen2.5:7b",stream:false,keep_alive:"3m",options:{temperature:.25,num_ctx:2048,num_predict:115},
        messages:[
          {role:"system",content:system.slice(0,2300)+" Give a complete answer in 50 words or fewer."},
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
