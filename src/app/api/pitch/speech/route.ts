import {synthesizeDgxTts,transcribeDgxStt} from "@/lib/dgx";
import {voiceFor,sttFor} from "@/lib/pitch-voices";

export async function POST(req:Request){
  const invalid=()=>Response.json({error:"Invalid speech request"},{status:400});
  if(req.headers.get("content-type")?.includes("multipart/form-data")){
    const form=await req.formData();
    const voice=voiceFor(form.get("voice"));
    const audio=form.get("audio_file");
    if(!voice || !(audio instanceof File) || !audio.size || audio.size>32*1024*1024)return invalid();
    const result=await transcribeDgxStt({...sttFor(voice),audioBuffer:Buffer.from(await audio.arrayBuffer()),
      mimeType:audio.type,fileName:audio.name,timeoutMs:40000});
    return result.ok && result.text?.trim()? Response.json({text:result.text.trim()}):
      Response.json({error:"Transcription failed"},{status:502});
  }
  const data=await req.json().catch(()=>null);
  const voice=voiceFor(data?.voice);
  if(!voice||typeof data.input!=="string"||!data.input.trim()||data.input.length>1500)return invalid();
  const result=await synthesizeDgxTts({voice:voice.id,input:data.input,backend:voice.code==="en"?"kokoro":"indic",timeoutMs:30000});
  if(!result.ok||!result.audioBuffer?.length)return Response.json({error:"Speech unavailable"},{status:502});
  return new Response(new Uint8Array(result.audioBuffer),{headers:{"Content-Type":result.contentType||"audio/mpeg","Cache-Control":"no-store"}});
}

