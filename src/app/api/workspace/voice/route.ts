import {NextRequest} from "next/server";
import {current} from "@/lib/workspace-db";
import {POST as createVoice} from "@/app/api/local-voice/clones/route";

export function GET(req:NextRequest){
  const session=current(req.cookies.get("echo_workspace")?.value||"");
  return Response.json({canEnrol:session?.role==="admin"},{headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(req:NextRequest){
  const session=current(req.cookies.get("echo_workspace")?.value||"");
  const origin=req.headers.get("origin");
  if(session?.role!=="admin" || !origin || new URL(origin).host!==req.headers.get("host"))
    return Response.json({error:"Administrator access required."},{status:403});
  if(Number(req.headers.get("content-length"))>15100000)return Response.json({error:"Recording too large."},{status:413});
  const form=await req.formData();
  if(form.get("permission")!=="on" || !String(form.get("transcript")||"").trim())return Response.json({error:"Permission and transcript required."},{status:400});
  const result=await createVoice(new NextRequest(req.url,{method:"POST",body:form}));
  if(!result.ok)return Response.json({error:"Voice enrolment failed."},{status:result.status});
  const {name,voice_id}= (await result.json()).data;
  return Response.json({name,id:voice_id});
}
