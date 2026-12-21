import {useState} from "react";
import {alignFace,type CustomAvatar,type Point} from "@/lib/call-avatar";
import VoiceCloning,{type VoiceTools} from "./VoiceCloning";
import {isCloneId} from "@/lib/call-avatar";
import c from "./call.module.css";

const steps=["the eye on the left","the eye on the right","the left corner of the lips","the right corner of the lips"];

export default function AddAvatar({cancel,save,tools}:{tools:VoiceTools;cancel:()=>void;save:(avatar:CustomAvatar)=>boolean}){
  const [name,setName]=useState("");
  const [voice,setVoice]=useState<NonNullable<CustomAvatar["fallbackVoice"]>>("preset_kabir");
  const [clone,setClone]=useState("");
  const [photo,setPhoto]=useState<{url:string;width:number;height:number}>();
  const [points,setPoints]=useState<Point[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const landmarks=photo && alignFace(photo.width,photo.height,points);

  async function select(file:File){
    setPhoto(undefined);setPoints([]);setError("");
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>10*1024*1024)
      return setError("Choose a JPG, PNG or WebP up to 10 MB.");
    setBusy(true);
    try{
      const image=await createImageBitmap(file);
      try {
        if(Math.min(image.width,image.height)<200) return setError("Choose a larger portrait, at least 200 pixels on each side.");
        const scale=Math.min(1,960/Math.max(image.width,image.height));
        const canvas=document.createElement("canvas");
        canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
        const ctx=canvas.getContext("2d")!;
        ctx.fillStyle="#17312b";ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        setPhoto({url:canvas.toDataURL("image/jpeg",.9),width:canvas.width,height:canvas.height});
      } finally {image.close();}
    }catch{setError("Could not read that photo. Try another image.");}
    finally{setBusy(false);}
  }
  return <form noValidate className={c.editor} onSubmit={e=>{
    e.preventDefault();
    if(!photo||!landmarks||!name.trim())return;
    if(!save({id:`custom_${crypto.randomUUID()}`,name:name.trim(),voiceId:isCloneId(clone)?clone:voice,fallbackVoice:voice,portrait:photo.url,landmarks,
      photoFileName:"",approved:false,personalityPrompt:"",speakingSpeed:1,createdAt:new Date().toISOString()}))
      setError("Browser storage unavailable or full. Remove a saved avatar or try a smaller photo.");
  }}>
    <h2>Add avatar</h2>
    <small>Use a front-facing portrait you have permission to use. It stays in this browser.</small>
    <label>Avatar name<input required maxLength={28} value={name} placeholder="e.g. Aarav" onChange={e=>setName(e.target.value)}/></label>
    <label>{clone?"Fallback voice":"Voice preference"}<select value={voice} onChange={e=>setVoice(e.target.value as NonNullable<CustomAvatar["fallbackVoice"]>)}>
      <option value="preset_kabir">Kabir</option><option value="preset_meera">Meera</option>
    </select></label>
    <VoiceCloning tools={tools} value={clone} choose={setClone}/>
    <label>Portrait<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
      onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void select(f);}}/></label>
    {photo && <>
      <div aria-live="polite">{points.length<4 ? `Tap ${steps[points.length]} in the photo (${points.length+1}/4).` :
        landmarks ? "Face aligned." : "Check the points. Mark each pair from left to right."}</div>
      <div className={c.align} onClick={e=>{
        if(points.length>=4)return;
        const r=e.currentTarget.getBoundingClientRect();
        setPoints([...points,[(e.clientX-r.left)*photo.width/r.width,(e.clientY-r.top)*photo.height/r.height]]);
      }}>
        <img src={photo.url} draggable={false} alt="Portrait for aligning the eyes and lips"/>
        {points.map(([x,y],i)=><i key={i} style={{left:x/photo.width*100+"%",top:y/photo.height*100+"%"}}/>)}
      </div>
      <button type="button" disabled={!points.length} onClick={()=>setPoints(points.slice(0,-1))}>Undo point</button>
    </>}
    {error && <div role="alert">{error}</div>}
    <footer><button type="button" onClick={cancel}>Back</button>
      <button type="submit" disabled={!landmarks||!name.trim()||busy}>Save avatar</button></footer>
  </form>;
}
