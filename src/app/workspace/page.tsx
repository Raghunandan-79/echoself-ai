"use client";

import Link from "next/link";
import {useEffect,useState,type FormEvent} from "react";
import {fields} from "@/lib/mentor";
import {stages} from "@/lib/project-stages";
import {guides,roles} from "@/lib/guides";
import s from "./workspace.module.css";

type Member={id:number;name:string;role:string};
type Submission={id:number;studentName:string;facultyName:string;created:number;status:string;feedback:string;reviewed:number;body:{brief:string[];stages:string[][]}};
type Dashboard={user:Member|null;roster:Member[];submissions:Submission[];sources:{id:number;active:number;body:{title:string;section:string;excerpt:string;expires:string}}[]};
const request=(payload?:object)=>fetch("/api/workspace",payload?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)}:{cache:"no-store"});
export default function Dashboard(){
  const [data,setData]=useState<Dashboard>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [register,setRegister]=useState(false);
  const [voiceStatus,setVoiceStatus]=useState("");
  async function enrol(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=e.currentTarget;
    const body=new FormData(form);
    const file=body.get("audio_file");
    if(!(file instanceof File) || file.size>15000000)return setVoiceStatus("Use a recording under 15 MB.");
    setBusy(true);setVoiceStatus("Preparing this voice locally…");
    try {
      const res=await fetch("/api/workspace/voice",{method:"POST",body});
      const result=await res.json();
      if(!res.ok)throw Error();
      setVoiceStatus(result.name+" is ready in the mentor voice selector.");form.reset();
    }catch{setVoiceStatus("Could not prepare that voice. Check the local voice service and the recording.");}
    finally{setBusy(false);}
  }
  const user=data?.user;
  async function run(action?:string,values:object={}){
    setBusy(true);setError("");
    try {
      const res=await request(action?{...values,action,actor:user?.id}:undefined);
      const result=await res.json();
      if(!res.ok){if(res.status===401)setData(undefined);setError(result.error);return false;}
      if(action==="logout" && user) {
        for(const guide of roles)sessionStorage.removeItem("echoself.user."+user.id+"."+guide);
      }
      setData(result);return true;
    }catch{setError("The workspace is unavailable. Try again.");return false;}
    finally{setBusy(false);}
  }
  useEffect(()=>{void run();},[]);
  function submit(action:string,extra:object={}){
    return async(e:FormEvent<HTMLFormElement>)=>{
      e.preventDefault();const form=e.currentTarget;
      if(await run(action,{...Object.fromEntries(new FormData(form)),...extra}))form.reset();
    };
  }
  return <main className={s.page}>
    <header><Link href="/">Dashboard</Link><Link href="/mentor">← Student guidance</Link>
      {user && <button onClick={()=>run("logout")}>Sign out · {user.name}</button>}</header>
    {error && <p role="alert">{error}</p>}
    {!data && !error ? <p>Opening workspace…</p> : !user ?
      <section className={s.login}>
        <small>ECHOSELF / WORKSPACE</small><h1>{register?"Student registration":"Welcome back"}</h1>
        <p>Use a separate password for this local pilot. Campus sign-in is separate.</p>
        <form onSubmit={submit(register?"register":"login")}>
          <label>Username<input name="name" autoComplete="username" required minLength={3} maxLength={48}/></label>
          <label>Password<input name="password" autoComplete={register?"new-password":"current-password"} type="password" required minLength={12} maxLength={128}/></label>
          <small>Use at least 12 characters.</small>
          <button disabled={busy}>{register?"Create student account":"Sign in"}</button>
        </form>
        <button onClick={()=>{setRegister(!register);setError("");}}>{register?"Already registered? Sign in":"Create a student account"}</button>
      </section> : <>
        <div className={s.head}><div><small>{user.role.toUpperCase()} / {user.name}</small>
        <h1>{user.role==="admin"?"Administration":user.role==="faculty"?"Faculty review":"My submissions"}</h1></div>
        <button disabled={busy} onClick={()=>run()}>Refresh</button></div>
        {user.role==="admin"?<>
          <section><h2>Accounts</h2><p>Verify staff identity before granting faculty access. Role changes sign the affected account out.</p>
            {data.roster.map(m=><div key={m.id} className={s.head}><span>{m.name} · {m.role}</span>
              {m.role!=="admin" && <button disabled={busy} onClick={()=>{const role=m.role==="student"?"faculty":"student";
                if(confirm("Change "+m.name+" to "+role+"?"))void run("role",{id:m.id,role});}}>Make {m.role==="student"?"faculty":"student"}</button>}</div>)}
          </section>
          <section><h2>Faculty voice</h2>
            <p>Use a clear recording with a single speaker. The recording and voice profile stay on this server. The clone will be selectable in the local mentor.</p>
            <form onSubmit={enrol}>
              <label>Voice label<input name="name" required maxLength={60}/></label>
              <label>Reference recording<input type="file" name="audio_file" accept="audio/*" required/></label>
              <label>Exact transcript<textarea name="transcript" required maxLength={1800}/></label>
              <label><input type="checkbox" name="permission" required/> The speaker authorised this recording and synthetic voice for the AI mentor.</label>
              <button disabled={busy}>Prepare local voice</button>
            </form><p role="status">{voiceStatus}</p>
          </section>
          <section><h2>Institutional knowledge</h2>
            <p>Publish reviewed passages only. Students see the text with its document, section and validity date.</p>
            <form onSubmit={submit("publish")} className={s.source}>
              <label>Guide<select name="role">{roles.filter(r=>r!=="wellbeing").map(r=><option key={r} value={r}>{guides[r].role}</option>)}</select></label>
              {["title","owner","section","revision","effective","expires"].map(n=><label key={n}>{n}<input required name={n} type={["effective","expires"].includes(n)?"date":"text"} maxLength={150}/></label>)}
              <label>Questions, one per line<textarea name="question" required maxLength={1200}/></label>
              <label>Reviewed excerpt<textarea name="excerpt" required maxLength={1200}/></label>
              <label><input type="checkbox" required/> I verified this passage against the current source.</label>
              <button disabled={busy}>Publish passage</button>
            </form>
            {data.sources.map(r=><article key={r.id}><h3>{r.body.title} · {r.body.section}</h3><p>{r.body.excerpt}</p>
              <small>{r.active?"Published through "+r.body.expires:"Revoked"}</small>
              {!!r.active && <button onClick={()=>run("revoke",{id:r.id})} disabled={busy}>Revoke</button>}</article>)}
          </section>
        </>:<>
          <p>{user.role==="student"?"Open Project mentor to submit your current draft.":"Only submissions addressed to you appear here."} Decisions stay in this pilot.</p>
          {!data.submissions.length && <section>No submissions yet.</section>}
          {data.submissions.map(r=><section key={r.id}><div className={s.head}><h2>{r.body.brief[0]}</h2><strong>{r.status}</strong></div>
            <small>#{r.id} · {r.studentName} → {r.facultyName} · {new Date(r.created).toLocaleString()}</small>
            {fields.slice(1).map(([label],i)=><article key={label}><h3>{label}</h3><p>{r.body.brief[i+1]}</p></article>)}
            <details><summary>Project stage notes</summary>{r.body.stages.map((notes,i)=><article key={i}><h3>{stages[i].title}</h3>{notes.map((n,j)=><p key={j}>{stages[i].labels[j]} — {n||"Pending"}</p>)}</article>)}</details>
            {r.feedback && <article><h3>Faculty feedback · {new Date(r.reviewed).toLocaleDateString()}</h3><p>{r.feedback}</p></article>}
            {r.status==="Pending" && user.role==="faculty" && <form onSubmit={submit("decide",{id:r.id})}>
              <label>Decision<select name="status"><option>Changes requested</option><option>Approved</option><option>Declined</option></select></label>
              <label>Feedback<textarea name="feedback" required maxLength={2000}/></label>
              <button disabled={busy}>Record final decision for this version</button></form>}
          </section>)}
        </>}
      </>}
  </main>;
}
