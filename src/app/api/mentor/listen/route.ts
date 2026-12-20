import { randomUUID } from "node:crypto";
import { writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { transcribeLocalAudio } from "@/lib/local-engine";

export async function POST(req: Request) {
  const origin=req.headers.get("origin");
  if(origin && new URL(origin).host!==req.headers.get("host"))return new Response(null,{status:403});
  const mime=req.headers.get("content-type")?.split(";")[0];
  const ext=mime==="audio/webm"?"webm":mime==="audio/mp4"?"m4a":mime==="audio/ogg"?"ogg":null;
  const limit=4*1024*1024;
  if(!ext || Number(req.headers.get("content-length"))>limit)return new Response(null,{status:400});
  const bytes=Buffer.from(await req.arrayBuffer());
  if(!bytes.length || bytes.length>limit)return new Response(null,{status:400});
  const audioPath=join(tmpdir(),"mentor-"+randomUUID()+"."+ext);
  try{
    await writeFile(audioPath,bytes,{flag:"wx",mode:0o600});
    const result=await transcribeLocalAudio({audioPath,language:"en"});
    if(result.ok)return Response.json({text:result.text?.trim().slice(0,1200)||""});
  }catch{ /* Keep local paths out of browser errors. */ }
  finally{await unlink(audioPath).catch(()=>{});}
  return new Response(null,{status:503});
}
