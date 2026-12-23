import {callDgxChat} from "@/lib/dgx";
import {validSession} from "@/lib/pitch";
import {voiceFor} from "@/lib/pitch-voices";
import {buildPitchAgent} from "@/lib/pitch-agent";

const fast=process.env.DGX_FAST_MODEL || "qwen3.8-flash-next";
const backup=process.env.DGX_DEFAULT_MODEL || "llama3.1:8b";
const agent=buildPitchAgent(async(system,context,final,attempt)=>{
  const model=attempt===0?fast:backup;
  const result=await callDgxChat({model,fastJson:model==="qwen3.8-flash-next",
    temperature:.25,maxTokens:final?1600:150,timeoutMs:final?42000:attempt?14000:8500,
    messages:[{role:"system",content:system},{role:"user",content:context}]});
  if(!result.ok && attempt)throw new Error("Model unavailable");
  // Empty or malformed output uses the graph's single retry on the backup model.
  return result.ok?result.content:"";
});

export async function POST(request:Request){
  const session=await request.json().catch(()=>null);
  const voice=voiceFor(session?.voice??"hf_beta");
  if(!voice||!validSession(session))return Response.json({error:"Invalid interview"},{status:400});
  try{
    const start=Date.now();
    const {turn,attempts}=await agent.invoke({session,language:voice.language},{signal:request.signal});
    if(turn)return Response.json({...turn,source:"DGX · "+(attempts===1?fast:backup),latencyMs:Date.now()-start});
    return Response.json({error:"The model returned an invalid or repeated response."},{status:502});
  }catch{
    return Response.json({error:"The MIET model did not respond."},{status:503});
  }
}
