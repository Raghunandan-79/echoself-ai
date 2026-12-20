import {useState} from "react";
import type {Material} from "@/lib/material";
import s from "./mentor.module.css";

export default function DocumentPanel({doc,change,ask}:{doc:Material|null;change:(v:Material|null)=>void;ask:(q:string)=>void}){
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  async function attach(file:File){
    if(file.size>8000000)return setStatus("Choose a file smaller than 8 MB.");
    setBusy(true);setStatus("Extracting readable text…");
    const kind=file.name.split(".").pop()?.toLowerCase();
    try{
      const r=await fetch("/api/material?kind="+kind,{method:"POST",body:file,headers:{"Content-Type":"application/octet-stream"}});
      const data=await r.json();
      if(!r.ok)return setStatus(data.error);
      change({...data,name:file.name.slice(0,150),unit:kind==="pdf"?"page":"section"});setStatus("");
    }catch{setStatus("File review is unavailable.");}finally{setBusy(false);}
  }
  return <details className={s.student}>
    <summary>{doc?"Review · "+doc.name:"Analyse an SRS or paper"}</summary>
    <p>The local server extracts text. Up to two relevant passages go with each project question until you remove the file. Use a redacted copy.</p>
    {!doc && <label>PDF, DOCX, TXT or Markdown<input type="file" disabled={busy} accept=".pdf,.docx,.txt,.md" onChange={e=>{
      const f=e.target.files?.[0];e.target.value="";if(f)void attach(f);
    }}/></label>}
    <small role="status">{status}</small>
    {doc && <>
      <p>Keyword checks across {doc.pages.length} {doc.unit}(s). A match does not establish quality.</p>
      {doc.review.map(r=><details key={r.label}><summary>{r.label} · {r.page?doc.unit+" "+r.page:"Check missing evidence"}</summary>
        <p>{r.page?doc.pages[r.page-1].slice(0,420):r.tip}</p></details>)}
      <button onClick={()=>ask("Review this document. Identify the strongest evidence and the most important gap.")}>Draft a review question</button>
      <button onClick={()=>change(null)}>Remove document</button>
    </>}
  </details>;
}
