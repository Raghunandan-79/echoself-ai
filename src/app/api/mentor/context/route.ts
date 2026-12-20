import { NextRequest } from "next/server";
import { isRole } from "@/lib/guides";
import { scopedStudent } from "@/lib/student-context";

// Optional campus-managed adapter. Identity is resolved by PI360 from an opaque SSO session.
export async function GET(request:NextRequest) {
  const role=request.nextUrl.searchParams.get("role");
  const result=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
  if(!isRole(role)||role==="wellbeing" || Array.from(request.nextUrl.searchParams.keys()).some(k=>k!=="role"))
    return result({error:"Unsupported scope"},400);
  const endpoint=process.env.PI360_SELF_ADAPTER;
  if(!endpoint) return result({error:"PI360 is not configured. You can enter your own details."},503);
  const session=request.cookies.get("__Host-pi360-session")?.value;
  if(!session || !/^[a-zA-Z0-9._~-]{12,4096}$/.test(session)) return result({error:"Sign in through the campus portal first."},401);
  try {
    const url=new URL(endpoint);
    if(url.protocol!=="https:" || url.username || url.password) throw Error();
    const response=await fetch(url,{headers:{Authorization:"Bearer "+session,"X-Guidance-Role":role},
      cache:"no-store",redirect:"error",signal:AbortSignal.timeout(4000)});
    if(!response.ok) throw Error();
    const record=scopedStudent(await response.json(),role);
    if(record) return result(record);
  } catch { /* keep upstream details private */ }
  return result({error:"A current PI360 record could not be verified. Use manual entry."},502);
}
