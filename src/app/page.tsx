"use client";

import Link from "next/link";
import {useEffect,useState} from "react";
import {ArrowRight,ArrowUpRight,BookOpen,BriefcaseBusiness,CalendarDays,ClipboardCheck,GraduationCap,HeartHandshake,UserRound} from "lucide-react";
import {saved,validBook,stages} from "@/lib/project-stages";
import s from "./home.module.css";

const services=[
  ["study","Study planning","Build a revision schedule around your classes.",CalendarDays,"#ffd18c"],
  ["academic","Academic advising","Compare subjects and prepare for a faculty meeting.",BookOpen,"#accfff"],
  ["career","Career guidance","Explore roles and plan a portfolio project.",BriefcaseBusiness,"#cbb6ff"],
  ["wellbeing","Student well-being","Talk through academic pressure at your own pace.",HeartHandshake,"#ffbfae"],
] as const;

function Campus(){
  return <svg className={s.campus} aria-hidden="true" viewBox="0 0 480 250" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    <circle cx="317" cy="118" r="103" fill="#236354" stroke="none"/>
    <circle cx="317" cy="118" r="89" strokeOpacity=".36"/>
    <path d="M32 210H472M4 221H443M71 232H399M112 243H360M31 101h97M360 70h95M400 84h80M86 90h29" opacity=".5"/>
    <g fill="#143e36">
      <path d="M74 209v-91h322v91zM65 118v-8h340v8z"/>
      {[86,118,326,358].map(x=><g key={x} transform={"translate("+x+" 0)"}><path d="M0 157v-30h19v30zM0 209v-40h19v40zM9 128v28M9 170v38"/></g>)}
      <path d="M235 61V16l35 10-35 9M132 105l103-52 103 52zM154 99l81-39 81 39zM132 105h206v10H132z"/>
      <circle cx="235" cy="83" r="10"/><path d="M235 76v7l5 3"/>
      <path d="M149 115h172v81H149zM218 196v-42a17 17 0 0 1 34 0v42M235 138v58"/>
      {[150,186,269,305].map(x=><path key={x} transform={"translate("+x+" 115)"} d="M0 0h17v6h-3v68h3v7H0v-7h3V6H0zM3 6h11M3 74h11M8 12v56"/>)}
      <path d="M140 196h190v7H140zM131 203h208v7H131zM122 210h226v7H122z"/>
      {[52,423].map(x=><g key={x} transform={"translate("+x+" 0)"}><path d="M0 187C-42 187-9 105 0 95C9 105 42 187 0 187Z"/><path d="M0 211v-75M0 169l11-12M0 157l-9-9"/></g>)}
    </g>
    <path d="M100 49q8-2 14 6q4-9 13-10M139 34q6-1 10 4q4-6 10-6M387 32q-6-2-11 5q-4-7-11-7"/>
  </svg>;
}

export default function HomePage(){
  const [user,setUser]=useState<{name:string;role:string}|null>(null);
  const [project,setProject]=useState<{title:string;done:boolean[]}|null>(null);
  useEffect(()=>{
    let active=true;
    async function load(){
      const res=await fetch("/api/workspace",{cache:"no-store"});
      if(!res.ok||!active)return;
      const {user}=await res.json();
      if(!active)return;
      setUser(user);setProject(null);
      if(user && user.role!=="student")return;
      const key=user?"echoself.user."+user.id+".project":"echoself.mentor.v1";
      const draft=JSON.parse(sessionStorage.getItem(key)||"null");
      if(validBook(draft?.book))setProject({title:typeof draft.brief?.[0]==="string"?draft.brief[0].trim():"",done:draft.book.map(saved)});
    }
    const refresh=()=>void load().catch(()=>{});
    refresh();window.addEventListener("pageshow",refresh);
    return ()=>{active=false;window.removeEventListener("pageshow",refresh);};
  },[]);
  const staff=user && user.role!=="student";
  return <main className={s.page}>
    <header className={s.top}><nav>
      <Link className={s.brand} href="/"><GraduationCap size={32}/>EchoSelf</Link>
      <Link className={s.review} href="/workspace"><ClipboardCheck size={17}/>{staff?"Reviews":"Submissions"}</Link>
      <Link className={s.account} href="/workspace"><UserRound size={16}/>{user?.name||"Sign in"}</Link>
    </nav></header>
    <div className={s.content}>
      <h1>Academic dashboard</h1>
      <section className={s.feature}>
        <Campus/>
        <div className={s.text}>
          <span>Project mentor</span>
          <h2>{project?.title||(project?"Continue your project":"From idea to final presentation")}</h2>
          {project ? <><p>{project.done.filter(Boolean).length} of {stages.length} stages saved in this tab</p>
            <div className={s.track}>{stages.map((stage,i)=><i key={stage.name} title={stage.name} data-done={project.done[i]}/>)}</div></> :
            <p>Find a problem worth solving, develop a proposal and get feedback across eight project stages.</p>}
          <Link href="/mentor?role=project">{project?"Continue project":"Open project mentor"}<ArrowRight size={18}/></Link>
        </div>
      </section>
      <div className={s.heading}><h2>Student guidance</h2><span>Chat or video call</span></div>
      <div className={s.grid}>{services.map(([role,title,description,Icon,color])=>
        <Link key={role} href={"/mentor?role="+role}>
          <Icon size={25} color={color}/>
          <div><h3>{title}</h3><p>{description}</p></div>
          <ArrowUpRight size={18}/>
        </Link>)}</div>
    </div>
  </main>;
}
