import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isRole, type Role } from "./guides";
import {score,vector} from "./material";

type Source = {
  role:Role; title:string; section:string; owner:string; revision:string; reviewer:string;
  effective:string; expires:string; questions:string[]; excerpt:string; approved:boolean;
};
function date(s:string) {
  return /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
}
const normal = (v:string) => v.toLowerCase().trim().replace(/[?.!]+$/, "").replace(/\s+/g," ");
export function lookup(records:unknown,role:Role,q:string,today:string) {
  if (!Array.isArray(records) || role === "wellbeing") return null;
  const query=vector(q);
  const applicable = records.filter((s:Source) => s?.approved === true && isRole(s.role) && s.role === role &&
    [s.title,s.owner,s.reviewer,s.revision,s.section,s.excerpt,s.effective,s.expires].every(t => typeof t === "string" && t.trim() && t.length <= 1200) &&
    date(s.effective) && date(s.expires) && s.effective <= today && today <= s.expires &&
    Array.isArray(s.questions) && s.questions.every(t => typeof t === "string"));
  const exact=applicable.filter((s:Source)=>s.questions.some(t=>normal(t)===normal(q)));
  const hits=exact.length ? exact : applicable.filter((s:Source)=>query.size>=2 && s.questions.some(t=>{
    const candidate=vector(t);
    return candidate.size>=2 && score(query,candidate)>.84 && [...query.keys()].every(k=>candidate.has(k));
  }));
  if(hits.length !== 1) return null;
  const s:Source = hits[0];
  return { reply:s.excerpt, source:[s.title,s.section,s.owner,"Revision "+s.revision,"Valid through "+s.expires].join(" · ") };
}
export async function approvedAnswer(role:Role,q:string) {
  if(role==="wellbeing")return null;
  const records:unknown[]=[];
  try {
    const file = await readFile(join(process.cwd(),"data","guidance-sources.json"),"utf8");
    const items=JSON.parse(file.replace(/^\uFEFF/,""));
    if(Array.isArray(items))records.push(...items);
  } catch { /* optional imported collection */ }
  try { records.push(...(await import("./workspace-db")).published()); } catch { return null; }
  return lookup(records,role,q,new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Kolkata"}));
}
