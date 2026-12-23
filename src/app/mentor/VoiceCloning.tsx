import {useEffect,useRef,useState} from "react";
import {AudioLines,Play} from "lucide-react";
import {isCloneId,type CloneOption} from "@/lib/call-avatar";
import c from "./call.module.css";

export type VoiceTools={
  voices:CloneOption[];
  created:(v:CloneOption)=>void;
  canEnrol:boolean;
  approve:(id:string)=>boolean;
};

export default function VoiceCloning({tools,value,choose}:{
  tools:VoiceTools;value:string;choose:(id:string)=>void;
}){
  const [editing,setEditing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const [preview,setPreview]=useState("");
  const fields=useRef<HTMLFieldSetElement>(null);
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  const selected=tools.voices.find(v=>v.id===value);

  async function prepare(sample:boolean){
    if(busy)return;
    setStatus("");setPreview("");
    const form=new FormData();
    if(sample){
      if(!selected || !tools.approve(value))return;
    }else{
      if(!fields.current)return;
      for(const input of fields.current.querySelectorAll("input,textarea")){
        const field=input as HTMLInputElement|HTMLTextAreaElement;
        if(!field.reportValidity())return;
        if(field instanceof HTMLInputElement && field.type==="file"){
          const file=field.files?.[0];
          if(!file || !file.size || file.size>15000000)return setStatus("Choose an audio file under 15 MB.");
          form.set(field.name,file);
        }else{
          if(!field.value.trim())return setStatus("Enter a voice name and the exact words in the recording.");
          form.set(field.name,field.value.trim());
        }
      }
    }
    const controller=new AbortController();
    request.current=controller;
    setBusy(true);setStatus(sample?"Preparing a short preview…":"Creating the voice locally. The first run may take a few minutes.");
    try{
      const result=await fetch(sample?"/api/mentor/voice":"/api/workspace/voice",{
        method:"POST",signal:controller.signal,
        ...(sample?{headers:{"Content-Type":"application/json"},body:JSON.stringify({
          id:value,authorized:true,text:"Hello, I am your AI mentor."
        })}:{body:form})
      });
      if(!result.ok)throw Error();
      const data=await result.json();
      if(controller.signal.aborted)return;
      if(sample && data.audioUrl){setPreview(data.audioUrl);setStatus("");}
      else if(!sample && isCloneId(data.id)){
        tools.created(data);choose(data.id);setEditing(false);setStatus("Voice created and selected.");
      }else throw Error();
    }catch{
      if(!controller.signal.aborted)setStatus(sample?"Preview unavailable. Check the local speech service.":"Could not create the voice. Check your admin session, recording and local speech service.");
    }finally{if(!controller.signal.aborted)setBusy(false);}
  }

  return <section className={c.cloning} aria-label="Voice cloning">
    <div className={c.cloneTitle}><AudioLines size={18}/> Voice cloning</div>
    <select aria-label="Cloned voice" disabled={busy} value={value} onChange={e=>{
      const id=e.target.value;
      if(id && !tools.approve(id))return;
      setPreview("");setStatus("");choose(id);
    }}>
      <option value="">Use default voice</option>
      {value && !selected && <option disabled value={value}>Saved voice unavailable</option>}
      {tools.voices.map(v=><option key={v.id} value={v.id}>{v.name} · Local clone</option>)}
    </select>
    {selected && <button type="button" disabled={busy} onClick={()=>void prepare(true)}><Play size={14}/> Preview voice</button>}
    {preview && <audio controls src={preview} aria-label="Synthetic voice preview"/>}
    {tools.canEnrol ? <>
      <button type="button" disabled={busy} aria-expanded={editing} onClick={()=>{setEditing(!editing);setStatus("");setPreview("");}}>
        {editing?"Cancel new voice":"+ Clone a voice"}
      </button>
      {editing && <fieldset ref={fields} disabled={busy}>
        <label>Voice name<input name="name" maxLength={60} required/></label>
        <label>One clear speaker · up to 15 MB<input type="file" name="audio_file" accept=".wav,.mp3,.m4a,.ogg,.webm,.flac,.opus,.aac" required/></label>
        <label>Exact words in the recording<textarea name="transcript" maxLength={1800} rows={2} required/></label>
        <label className={c.permission}><input name="permission" type="checkbox" required/> The speaker authorised cloning and use of this voice for AI mentoring.</label>
        <small>The recording and voice profile stay on this server. Other local mentors can select the voice.</small>
        <button type="button" onClick={()=>void prepare(false)}>Create local clone</button>
      </fieldset>}
    </> : <small>To clone a new voice, <a href="/workspace" target="_blank" rel="noopener">sign in as an administrator</a> and open Faculty voice. Reopen the call picker to refresh.</small>}
    {value && <small>Cloned replies synthesize locally per sentence in a few seconds. Synthetic clips are saved on this server.</small>}
    {status && <div role="status">{status}</div>}
  </section>;
}
