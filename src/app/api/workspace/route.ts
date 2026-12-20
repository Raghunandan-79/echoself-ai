import { NextRequest,NextResponse } from "next/server";
import { authenticate,current,db,digest,InputError,requireValue,type Member } from "@/lib/workspace-db";
import { isRole } from "@/lib/guides";
import { validReview } from "@/lib/mentor";
import { validBook } from "@/lib/project-stages";
import { profileFor } from "@/lib/student-context";

const cookie="echo_workspace";
function reply(body:object,status=200){
  return NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
}
function view(user:Member|null|undefined){
  if(!user)return {user:null};
  const sql=db();
  const submissions=user.role==="admin"?[]:sql.prepare(`
    SELECT s.*,a.name AS studentName,b.name AS facultyName FROM submissions s
    JOIN members a ON a.id=s.student JOIN members b ON b.id=s.faculty
    WHERE ${user.role==="student"?"s.student":"s.faculty"}=? ORDER BY s.id DESC LIMIT 100
  `).all(user.id).map(r=>({...r,body:JSON.parse(String(r.body))}));
  const roster=user.role==="admin"?sql.prepare("SELECT id,name,role FROM members ORDER BY name").all():
    user.role==="student"?sql.prepare("SELECT id,name FROM members WHERE role='faculty' ORDER BY name").all():[];
  const sources=user.role==="admin"?sql.prepare("SELECT id,active,body FROM sources ORDER BY id DESC").all().map(s=>({...s,body:JSON.parse(String(s.body))})):[];
  return {user,submissions,roster,sources};
}
export function GET(req:NextRequest){
  const user=current(req.cookies.get(cookie)?.value||"");
  const guide=req.nextUrl.searchParams.get("guide");
  if(guide){
    if(!user || user.role!=="student" || !isRole(guide) || guide==="wellbeing")return reply({user:null});
    const row=db().prepare("SELECT body,updated FROM notes WHERE member=? AND guide=?").get(user.id,guide);
    return reply({user,record:row?JSON.parse(String(row.body)):null,updated:row?.updated});
  }
  return reply(view(user));
}
export async function POST(req:NextRequest){
  const origin=req.headers.get("origin");
  if((origin && new URL(origin).host!==req.headers.get("host")) || !req.headers.get("content-type")?.startsWith("application/json") ||
      Number(req.headers.get("content-length"))>4000000)return reply({error:"Invalid request."},403);
  try{
    const b=await req.json().catch(()=>null);
    requireValue(b && typeof b.action==="string","Missing action.");
    const existing=req.cookies.get(cookie)?.value||"";
    const sql=db();
    if(["register","login","logout"].includes(b.action)){
      const session=b.action==="logout"?"":await authenticate(b.name,b.password,b.action==="register");
      if(existing)sql.prepare("DELETE FROM sessions WHERE hash=?").run(digest(existing));
      const res=reply(view(current(session)));
      res.cookies.set(cookie,session,{httpOnly:true,sameSite:"strict",secure:req.nextUrl.protocol==="https:",path:"/",maxAge:session?28800:0});
      return res;
    }
    const user=current(existing);
    if(!user || user.id!==b.actor)return reply({error:"Sign in again to continue."},401);
    const student=user.role==="student",admin=user.role==="admin";
    if(student && (b.action==="save" || b.action==="forget")){
      requireValue(isRole(b.guide)&&b.guide!=="wellbeing","Invalid guide.");
      if(b.action==="forget")sql.prepare("DELETE FROM notes WHERE member=? AND guide=?").run(user.id,b.guide);
      else {
        const {brief,book,index,profile,messages}=b.record||{};
        requireValue(validBook(book) && Number.isInteger(index) && index>=-1 && index<8 && validReview({brief,question:"save",history:[]}) &&
          Array.isArray(messages) && messages.length<=20 && messages.every(m=>validReview({brief,question:"save",history:[m]})),"Check the project format.");
        const clean=messages.map(({role,content,section})=>({role,content,section:Number.isInteger(section)?section:-1,mode:"imported"}));
        const body=JSON.stringify({brief,book,index,profile:profileFor(profile,b.guide),messages:clean});
        requireValue(body.length<3000000,"Export a smaller project first.");
        sql.prepare("INSERT OR REPLACE INTO notes VALUES(?,?,?,?)").run(user.id,b.guide,body,Date.now());
      }
      return reply({ok:true});
    }
    if(student && b.action==="submit"){
      requireValue(validReview({brief:b.brief,history:[],question:"submit"}) && b.brief.every((v:string)=>v.trim()) && validBook(b.book),"Complete all four brief fields before submitting.");
      requireValue(Number.isInteger(b.faculty) && sql.prepare("SELECT id FROM members WHERE id=? AND role='faculty'").get(b.faculty),"Choose an assigned reviewer.");
      const body=JSON.stringify({brief:b.brief,stages:b.book.map((e:{notes:string[]})=>e.notes)});
      const result=sql.prepare("INSERT INTO submissions(student,faculty,body,status,created) SELECT ?,?,?,'Pending',? WHERE NOT EXISTS (SELECT 1 FROM submissions WHERE student=? AND faculty=? AND body=? AND status='Pending')").run(user.id,b.faculty,body,Date.now(),user.id,b.faculty,body);
      requireValue(result.changes,"This version is already awaiting review.");
    }else if(user.role==="faculty" && b.action==="decide"){
      requireValue(["Approved","Changes requested","Declined"].includes(b.status) && typeof b.feedback==="string" && b.feedback.trim() && b.feedback.length<=2000,"A decision and feedback are required.");
      const r=sql.prepare("UPDATE submissions SET status=?,feedback=?,reviewed=? WHERE id=? AND faculty=? AND status='Pending'").run(b.status,b.feedback.trim(),Date.now(),b.id,user.id);
      requireValue(r.changes,"No pending review assigned to you.");
    }else if(admin && b.action==="role"){
      requireValue(["student","faculty"].includes(b.role) && b.id!==user.id,"Invalid role.");
      requireValue(!sql.prepare("SELECT 1 FROM submissions WHERE faculty=? AND status='Pending'").get(b.id),"Resolve pending assignments before changing this role.");
      requireValue(sql.prepare("UPDATE members SET role=? WHERE id=? AND role!='admin'").run(b.role,b.id).changes,"Unknown account.");
      sql.prepare("DELETE FROM sessions WHERE member=?").run(b.id);
    }else if(admin && b.action==="publish"){
      const {role,title,owner,section,revision,question,excerpt,effective,expires}=b;
      requireValue(isRole(role) && role!=="wellbeing" && [title,owner,section,revision,question,excerpt].every(t=>typeof t==="string" && t.trim() && t.length<=1200) &&
        [effective,expires].every(d=>typeof d==="string" && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d) && effective<=expires,"Check the source, excerpt and validity dates.");
      const record={role,title,owner,section,revision,questions:question.split("\n").filter((q:string)=>q.trim()),excerpt,effective,expires,reviewer:user.name,approved:true};
      sql.prepare("INSERT INTO sources(body,active,author,created) VALUES(?,1,?,?)").run(JSON.stringify(record),user.id,Date.now());
    }else if(admin && b.action==="revoke"){
      sql.prepare("UPDATE sources SET active=0 WHERE id=?").run(b.id);
    }else return reply({error:"This role cannot perform that action."},403);
    return reply(view(user));
  }catch(err){
    return err instanceof InputError?reply({error:err.message},400):reply({error:"Unable to complete the request."},500);
  }
}
