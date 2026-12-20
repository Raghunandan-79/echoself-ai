import {presets,portraitUrl} from "@/lib/avatar-presets";
import GuideFace from "./GuideFace";
import type {Role} from "@/lib/guides";
import c from "./call.module.css";

export type CallLook="preset_meera"|"preset_kabir"|"illustrated";

export default function CallLooks({role,value,choose,disabled=false}:{
  role:Role;value:CallLook;choose:(id:CallLook)=>void;disabled?:boolean;
}){
  return <div role="group" aria-label="Video call avatar" className={c.looks}>
    {presets.map(a=><button type="button" key={a.id} disabled={disabled} aria-pressed={value===a.id}
      onClick={()=>choose(a.id as CallLook)}>
      <img src={portraitUrl(a)} width={40} height={40} alt=""/>{a.name}
    </button>)}
    <button type="button" disabled={disabled} aria-pressed={value==="illustrated"} onClick={()=>choose("illustrated")}>
      <GuideFace role={role} size={40}/>Illustrated
    </button>
  </div>;
}
