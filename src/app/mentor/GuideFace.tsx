import { guides, type Role } from "@/lib/guides";
import s from "./mentor.module.css";

export default function GuideFace({role, talking=false, word="", listening=false, thinking=false, size=52}:
  {role:Role; talking?:boolean; word?:string; listening?:boolean; thinking?:boolean; size?:number}) {
  const color = guides[role].color;
  const skin = { project:"#cc885b",study:"#ebb488",academic:"#b66f49",career:"#cf815a",wellbeing:"#e5a278" }[role];
  const hair = role === "study" ? "#633831" : "#29212a";
  const long = role === "career" || role === "wellbeing";
  const round = /[ou]/i.test(word);
  return <svg aria-hidden="true" viewBox="0 0 100 100" width={size} height={size} className={s.face} style={{background:color}}>
    {role === "study" && <circle cx="50" cy="19" r="17" fill={hair}/>}
    {long && <rect x="16" y="10" width="68" height="84" rx="33" fill={hair}/>}
    <path d="M6 110Q9 77 50 77T94 110" fill={role === "project" ? "#24395b" : "#274540"}/>
    <path d="M37 69V80Q50 96 63 80V69" fill={skin}/>
    <g transform={listening ? "rotate(-6 50 65)" : thinking ? "rotate(4 50 65)" : undefined}>
      <path d="M22 46Q16 8 50 9Q88 9 78 50" fill={hair}/>
      <circle cx="23" cy="52" r="7" fill={skin}/><circle cx="77" cy="52" r="7" fill={skin}/>
      <rect x="24" y="16" width="52" height="62" rx="25" fill={skin}/>
      <path fill={hair} d={role === "project" ? "M22 47Q7 19 33 12Q59 -3 77 12L69 15Q86 20 76 45L69 28Q47 37 29 29Z" :
        role === "wellbeing" ? "M22 46Q9 9 50 9Q87 7 78 47Q64 40 50 22Q39 40 22 46" :
        "M21 45Q11 15 45 9Q79 3 79 44L63 24Q51 38 26 38Z"}/>
      {role==="project" && <>
        <path d="M24 53Q27 79 50 80Q73 79 76 53L70 60Q68 68 62 69L58 62H42L38 69Q31 68 24 53" fill="#583a34"/>
        <path d="M40 64Q50 60 60 64L58 70Q50 75 42 70Z" fill={skin}/>
        <path d="M24 40Q28 29 34 28M71 31L76 41" stroke="#bba6a0" strokeWidth="3" fill="none"/>
      </>}
      {role==="study" && <path d="M25 32Q46 8 75 32" fill="none" stroke="#985632" strokeWidth="4"/>}
      {role==="career" && <g fill="#fbe4a4"><circle cx="22" cy="60" r="3"/><circle cx="78" cy="60" r="3"/></g>}
      <path d="M32 42q6 -4 12 -1M56 41q6 -3 12 1" stroke={hair} strokeWidth="2.5" strokeLinecap="round" fill="none" transform={listening || talking ? "translate(0 -2)" : undefined}/>
      <g fill={hair} className={size>70 ? s.blink : undefined}>
        <ellipse cx="38" cy="49" rx="3" ry="3.8"/><ellipse cx="62" cy="49" rx="3" ry="3.8"/>
      </g>
      {(role === "academic" || role === "career") && <g fill="none" stroke={hair} strokeWidth="2"><circle cx="38" cy="49" r="10"/><circle cx="62" cy="49" r="10"/><path d="M48 48h4"/></g>}
      <path d="M50 50l-2 7h4" fill="none" stroke="#8d503b" strokeWidth="1.5" strokeLinecap="round"/>
      {talking ? <g key={word} className={s.talk}><ellipse cx="50" cy="65" rx={round?5:9} ry="5" fill="#532533"/><path d="M46 67q4 -3 8 0q-4 4 -8 0" fill="#f59494"/></g> :
        <path d={thinking ? "M45 64h10" : "M42 63q8 8 16 0"} fill="none" stroke="#703335" strokeWidth="2.3" strokeLinecap="round"/>}
    </g>
  </svg>;
}
