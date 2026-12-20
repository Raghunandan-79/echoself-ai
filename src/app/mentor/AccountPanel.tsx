import Link from "next/link";
import {useEffect,useState} from "react";
import type {Role} from "@/lib/guides";
import type {Entry} from "@/lib/project-stages";
import {fields} from "@/lib/mentor";
import s from "./mentor.module.css";

type Account={id:number;name:string;role:string};
export default function AccountPanel({guide,record,restore}:{guide:Role;record:{brief:string[];book:Entry[];index:number;profile:object;messages:unknown[]};restore:(value:unknown)=>void}){
  const [user,setUser]=useState<Account|null>(null);
  const [staff,setStaff]=useState<Account[]>([]);
  const [reviewer,setReviewer]=useState("");
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(0);
  const [feedback,setFeedback]=useState("");
  useEffect(()=>{
    let active=true;
    Promise.all(["","?guide="+guide].map(path=>fetch("/api/workspace"+path,{cache:"no-store"}).then(r=>r.json()))).then(([view,memory])=>{
      if(!active)return;
      setUser(view.user);setSaved(memory.updated||0);
      if(view.user?.role==="student"){
        setStaff(view.roster);
        if(guide==="project" && view.submissions.length){
          const latest=view.submissions[0];
          setFeedback(latest.body.brief[0]+" · "+latest.status+(latest.feedback?" — "+latest.feedback:""));
        }
      }
    }).catch(()=>setStatus("Account service unavailable."));
    return ()=>{active=false;};
  },[guide]);
  async function act(action:string){
    if(!user)return;
    if(action==="restore" && !confirm("Replace this tab’s draft and chat with your saved copy?"))return;
    if(action==="forget" && !confirm("Remove the saved copy from your account?"))return;
    if(action==="submit" && !confirm("Send the current brief and all eight stages of notes to "+staff.find(m=>m.id===Number(reviewer))?.name+"? Chats, files and profile fields are excluded."))return;
    setBusy(true);setStatus("");
    try{
      const r=action==="restore"?await fetch("/api/workspace?guide="+guide,{cache:"no-store"}):await fetch("/api/workspace",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action,actor:user.id,guide,...(action==="save"?{record}:action==="submit"?{faculty:Number(reviewer),brief:record.brief,book:record.book}:{})})});
      const result=await r.json();
      if(!r.ok)return setStatus(result.error);
      if(action==="restore"){
        if(!result.record || result.user?.id!==user.id)return setStatus("No saved copy for this account.");
        restore(result.record);
      }
      if(action==="save")setSaved(Date.now());
      if(action==="forget")setSaved(0);
      if(action==="submit")setFeedback(record.brief[0]+" · Pending");
      setStatus(action==="submit"?"Sent for faculty review.":action==="restore"?"Restored.":action==="save"?"Saved to your account.":"Account copy removed.");
    }catch{setStatus("Unable to complete this action.");}finally{setBusy(false);}
  }
  return <details className={s.student}>
    <summary>{user?.role==="student"?"Account · "+user.name:"Save across sessions"}{guide==="project"?" and faculty review":""}</summary>
    {user?.role!=="student"?<p><Link href="/workspace">Sign in as a student</Link> to save a private copy or submit a proposal.</p>:<>
      <p>Save a snapshot of this guide’s notes, profile and recent chat. Restore it when you sign in again.</p>
      <button disabled={busy} onClick={()=>act("save")}>Save to account</button>
      {!!saved && <><small>Saved {new Date(saved).toLocaleString()}</small><button disabled={busy} onClick={()=>act("restore")}>Restore account copy</button><button disabled={busy} onClick={()=>act("forget")}>Delete saved copy</button></>}
      {guide==="project" && <>
        {feedback && <p>Latest review · {feedback}</p>}
        <Link href="/workspace">View submissions and feedback →</Link>
        {staff.length?<><label>Faculty reviewer<select value={reviewer} onChange={e=>setReviewer(e.target.value)}><option value="">Select reviewer</option>{staff.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          <p>{fields.filter((_,i)=>!record.brief[i].trim()).map(([k])=>k).join(", ")||"All brief fields filled."}</p>
          <button disabled={busy || !reviewer || record.brief.some(v=>!v.trim())} onClick={()=>act("submit")}>Submit for review</button></>:<p>No faculty accounts available yet.</p>}
      </>}
    </>}
    <small role="status">{status}</small>
  </details>;
}
