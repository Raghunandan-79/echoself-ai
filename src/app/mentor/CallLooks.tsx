import {callPhoto,type CustomAvatar} from "@/lib/call-avatar";
import {presets} from "@/lib/avatar-presets";
import GuideFace from "./GuideFace";
import type {Role} from "@/lib/guides";
import c from "./call.module.css";

export type CallLook="lee"|"iman"|"preset_meera"|"preset_kabir"|"illustrated"|CustomAvatar["id"];

export default function CallLooks({role,value,choose,custom,disabled=false}:{
  custom:CustomAvatar[];role:Role;value:CallLook;choose:(id:CallLook)=>void;disabled?:boolean;
}){
  return <div role="group" aria-label="Video call avatar" className={c.looks}>
    <button type="button" disabled={disabled} aria-pressed={value==="lee"} onClick={()=>choose("lee")}>
      <img src="/avatars/lee/lee.png" width={40} height={40} alt=""/><span>Lee · 3D scan</span>
    </button>
    <button type="button" disabled={disabled} aria-pressed={value==="iman"} onClick={()=>choose("iman")}>
      <img src="/avatars/iman/iman.png" width={40} height={40} alt=""/><span>Iman · 3D</span>
    </button>
    {[...presets,...custom].map(a=><button type="button" key={a.id} disabled={disabled} aria-pressed={value===a.id}
      onClick={()=>choose(a.id as CallLook)}>
      <img src={callPhoto(a)} width={40} height={40} alt=""/><span>{a.name}</span>
    </button>)}
    <button type="button" disabled={disabled} aria-pressed={value==="illustrated"} onClick={()=>choose("illustrated")}>
      <GuideFace role={role} size={40}/>Illustrated
    </button>
  </div>;
}
