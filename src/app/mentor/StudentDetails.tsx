import {useState} from "react";
import { profileLabels,profileFor,type Profile } from "@/lib/student-context";
import type {Role} from "@/lib/guides";
import s from "./mentor.module.css";

export function StudentDetails({role,profile,onChange}:{role:Role;profile:Profile;onChange:(next:Profile)=>void}) {
  const [status,setStatus]=useState("");
  const [candidate,setCandidate]=useState<Profile>({});
  const [loading,setLoading]=useState(false);
  const allowed=Object.keys(profileFor(profileLabels,role)) as (keyof Profile)[];
  async function load(){
    setLoading(true);setCandidate({});
    try{
      const response=await fetch("/api/mentor/context?role="+role,{cache:"no-store"});
      const result=await response.json();
      if(!response.ok){setStatus(result.error);return;}
      setStatus("PI360 preview · updated "+new Date(result.updatedAt).toLocaleString());
      setCandidate(result.profile);
    }catch{setStatus("PI360 is unavailable.");}
    finally{setLoading(false);}
  }
  return <details className={s.student}>
    <summary>Personalise guidance {Object.keys(profileFor(profile,role)).length>0 ? "· active" : ""}</summary>
    <p>Optional context for this guide in this tab. Entered details are sent with your questions. Leave out student IDs and private information.</p>
    <button disabled={loading} onClick={load}>{loading?"Checking…":"Preview my PI360 details"}</button>
    <small role="status">{status}</small>
    {!!Object.keys(candidate).length && <div>
      {allowed.map(k=>candidate[k] && <p key={k}>{profileLabels[k]} — {candidate[k]}</p>)}
      <button onClick={()=>{onChange(candidate);setCandidate({});setStatus("Copied to your editable notes. These are not official records.");}}>Use these details</button>
      <button onClick={()=>{setCandidate({});setStatus("");}}>Dismiss</button>
    </div>}
    {allowed.map(k=><label key={k}>{profileLabels[k]}<textarea rows={2} maxLength={500} value={profile[k]||""} onChange={e=>onChange({...profile,[k]:e.target.value})}/></label>)}
    <button onClick={()=>{onChange({});setCandidate({});setStatus("");}}>Clear details</button>
  </details>;
}
