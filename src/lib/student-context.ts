import type { Role } from "./guides";
export const profileLabels = {
  programme:"Programme and semester", goals:"Goals and constraints", academics:"Relevant academic results",
  project:"Current project", progress:"Latest milestone and feedback"
};
export type Profile = Partial<Record<keyof typeof profileLabels,string>>;
export function profileFor(input:unknown,role:Role):Profile {
  if(!input || typeof input!=="object" || role==="wellbeing") return {};
  const fields: Array<keyof Profile> = ["programme","goals"];
  if(role==="academic" || role==="study") fields.push("academics");
  if(role==="project" || role==="career") fields.push("project","progress");
  const result:Profile={};
  for(const k of fields) {
    const v=(input as Profile)[k];
    if(typeof v==="string" && v.trim()) result[k]=v.trim().slice(0,500);
  }
  return result;
}
export function scopedStudent(payload:unknown,role:Role,now=Date.now()) {
  if(!payload || typeof payload!=="object") return null;
  const p=payload as {scope?:string;updatedAt?:string;student?:unknown};
  if(p.scope!=="self" || typeof p.updatedAt!=="string") return null;
  const age=now-Date.parse(p.updatedAt);
  const profile=profileFor(p.student,role);
  if(!Number.isFinite(age) || age<0 || age>86400000 || !Object.keys(profile).length) return null;
  return {profile,updatedAt:p.updatedAt};
}
