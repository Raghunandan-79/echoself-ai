"use client";

import {fileFormat, readProject} from "@/lib/project-file";
import AddAvatar from "./AddAvatar";
import VoiceCloning,{type VoiceTools} from "./VoiceCloning";
import {loadPortraits,isCloneId,callVoice,type CustomAvatar} from "@/lib/call-avatar";
import CallLooks,{type CallLook} from "./CallLooks";
import {estimateSpeech,createSpeechClock} from "@/lib/speech-motion";
import MentorCall from "./MentorCall";
import {interviews,starter,validAnswers} from "@/lib/interviews";
import {immediate} from "@/lib/guides";
import {Video} from "lucide-react";
import ShowWork from "./ShowWork";
import AccountPanel from "./AccountPanel";
import DocumentPanel from "./DocumentPanel";
import {retrieve,type Material} from "@/lib/material";
import {StudentDetails} from "./StudentDetails";
import {profileFor, type Profile} from "@/lib/student-context";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUp, Check, Mic, RotateCcw, Square, Volume2 } from "lucide-react";
import GuideFace from "./GuideFace";
import { guides, isRole, roles, localAnswer, type Role } from "@/lib/guides";
import { fields, validReview, type Turn } from "@/lib/mentor";
import s from "./mentor.module.css";

const KabirPreview = dynamic(() => import("./KabirPreview"), { ssr: false });
const LeePreview = dynamic(() => import("./LeePreview"), { ssr: false });
import { checkpoint, newBook, saved as isSaved, stages, validBook, type Entry } from "@/lib/project-stages";

type Message = Turn & { mode?: "guide" | "ai" | "fallback" | "local" | "support" | "source" | "imported"; source?:string; section?: number };
type Recognition = {
  lang: string; start(): void; abort(): void;
  onresult(e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }): void;
  onerror(): void; onend(): void;
};
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const blank = () => fields.map(() => "");


export default function Mentor() {
  const [account,setAccount]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;
    const load=()=>fetch("/api/workspace?guide=project",{cache:"no-store"}).then(r=>r.json()).then(v=>{
      if(active)setAccount(v.user?String(v.user.id):"guest");
    }).catch(()=>{if(active)setAccount("guest");});
    void load();
    window.addEventListener("pageshow",load);
    return ()=>{active=false;window.removeEventListener("pageshow",load);};
  },[]);
  const [role, setRole] = useState<Role>("project");
  const [handoff, setHandoff] = useState("");
  const [destination, setDestination] = useState<Role | null>(null);
  const [summary, setSummary] = useState("");
  useEffect(() => {
    const initial = new URLSearchParams(location.search).get("role");
    if (isRole(initial)) setRole(initial);
  }, []);
  function switchRole(next:Role, draft="") {
    setHandoff(draft); setRole(next); setDestination(null); setSummary("");
    window.history.replaceState(null,"","/mentor?role=" + next);
  }
  return <main className={s.page}>
    <header className={s.nav}>
      <Link href="/"><ArrowLeft size={17}/> Dashboard</Link>
      <Link href="/workspace">Account &amp; reviews →</Link>
    </header>
    <nav className={s.people} aria-label="Choose an AI guide">
      {roles.map(r => <button key={r} aria-pressed={r===role} onClick={() => {
        if (r!==role) switchRole(r);
      }}><GuideFace role={r} size={40}/><span>{guides[r].name}<small>{guides[r].role}</small></span></button>)}
    </nav>
    {account!==null && <Workspace key={role+account} account={account} role={role} initialDraft={handoff}>
    {role !== "wellbeing" && <details className={s.handoff} key={"share"+role}>
      <summary>Prepare a handoff to another guide</summary>
      <p>Write only what you want the next guide to see. You can edit it again before sending. Chat history stays here.</p>
      <select aria-label="Next guide" value={destination ?? ""} onChange={e=>setDestination(isRole(e.target.value) ? e.target.value : null)}>
        <option value="">Choose a guide</option>
        {roles.filter(r=>r!==role).map(r=><option key={r} value={r}>{guides[r].name} · {guides[r].role}</option>)}
      </select>
      <textarea aria-label="Handoff draft" placeholder="My goal and what I need help with…" maxLength={1200} value={summary} onChange={e=>setSummary(e.target.value)}/>
      <button disabled={!destination || !summary.trim()} onClick={()=>destination && switchRole(destination,summary)}>Review with {destination ? guides[destination].name : "next guide"} →</button>
    </details>}
    </Workspace>}
  </main>;
}

function splitSpeechChunks(text: string, maxChars = 160): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const sentences = clean.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
  const chunks: string[] = [];
  let cur = "";
  for (const s of sentences) {
    const limit = !chunks.length ? Math.max(maxChars, 170) : maxChars;
    if (s.length > limit) {
      if (cur) { chunks.push(cur); cur = ""; }
      for (const part of s.split(/(?<=[,;:])\s+/).map(p => p.trim()).filter(Boolean)) {
        if (part.length > maxChars) {
          let wbuf = "";
          for (const w of part.split(" ")) {
            const nxt = wbuf ? `${wbuf} ${w}` : w;
            if (nxt.length <= maxChars) wbuf = nxt;
            else { if (wbuf) chunks.push(wbuf); wbuf = w; }
          }
          if (wbuf) chunks.push(wbuf);
        } else if (!cur || `${cur} ${part}`.length <= maxChars) {
          cur = cur ? `${cur} ${part}` : part;
        } else {
          chunks.push(cur); cur = part;
        }
      }
    } else if (!cur || `${cur} ${s}`.length <= limit) {
      cur = cur ? `${cur} ${s}` : s;
    } else {
      chunks.push(cur); cur = s;
    }
  }
  if (cur) chunks.push(cur);
  // Never leave a tiny dangling trailing fragment (<25 chars) when merging slightly fits cleanly.
  if (chunks.length > 1 && chunks[chunks.length - 1].length < 25 && chunks[chunks.length - 2].length <= 150) {
    const tail = chunks.pop()!;
    chunks[chunks.length - 1] = `${chunks[chunks.length - 1]} ${tail}`;
  }
  return chunks.length ? chunks : [clean.slice(0, maxChars)];
}

function Workspace({role,initialDraft,account,children}:{role:Role;initialDraft:string;account:string;children:React.ReactNode}) {
  const [detailsOpen,setDetailsOpen]=useState(false);
  const project = role==="project";
  const key = account==="guest" ? (project ? "echoself.mentor.v1" : "echoself.guide." + role + ".v1") : "echoself.user."+account+"."+role;
  const [doc,setDoc]=useState<Material|null>(null);
  const person = guides[role];
  const [profile,setProfile]=useState<Profile>({});
  const plan=interviews[role];
  const [answers,setAnswers]=useState<string[]|null>(null);
  const [look,setLook]=useState<CallLook>(role==="project"||role==="academic"?"lee":"preset_meera");
  const portraitKey="echoself.call.portraits."+account;
  const [custom,setCustom]=useState(()=>loadPortraits(portraitKey));
  const [pickerOpen,setPickerOpen]=useState(false);
  const [adding,setAdding]=useState(false);
  const [avatarError,setAvatarError]=useState("");
  const selected=custom.find(a=>a.id===look);
  const preferredVoice=selected?.voiceId ?? (look==="iman"||look==="lee"?"preset_kabir":look);
  function updatePortraits(items:CustomAvatar[],next:CallLook){
    try{localStorage.setItem(portraitKey,JSON.stringify(items));}
    catch{return false;}
    setCustom(items);setLook(next);setAdding(false);setAvatarError("");
    return true;
  }
  const chooser=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    if(!pickerOpen)return;
    if(look==="lee"||look==="iman"){
      void import("./Iman").catch(()=>{});
      return;
    }
    if(!look.startsWith("preset_"))return;
    const poses=new Image();
    poses.src=look==="preset_kabir"?"/avatars/kabir-lip-motion.png":"/avatars/meera-native.png";
  },[look,pickerOpen]);
  const pulse=useRef({at:0,cues:estimateSpeech("")});
  const [inCall,setInCall]=useState(false);
  const [photo,setPhoto]=useState("");
  const defaultVoice=role==="project"||role==="academic"?"preset_kabir":"preset_meera";
  const [voice,setVoice]=useState<string>(defaultVoice);
  const [canEnrol,setCanEnrol]=useState(false);
  const approved=useRef(new Set<string>());
  function approve(id:string){
    if(!isCloneId(id))return false;
    if(approved.current.has(id))return true;
    if(!window.confirm("Confirm that the speaker authorised this synthetic voice for the AI mentor."))return false;
    approved.current.add(id);
    return true;
  }
  const [voices,setVoices]=useState<{id:string;name:string}[]>([]);
  const tools:VoiceTools={voices,canEnrol,approve,created:v=>{
    approved.current.add(v.id);
    setVoices(old=>[v,...old.filter(x=>x.id!==v.id)]);
  }};
  const activeClone=isCloneId(preferredVoice)?preferredVoice:isCloneId(voice)?voice:"";
  function chooseVoice(id:string){
    if(selected){
      const next=isCloneId(id)?id:selected.fallbackVoice ?? "preset_kabir";
      if(!updatePortraits(custom.map(a=>a.id===look?{...a,voiceId:next,fallbackVoice:a.fallbackVoice ?? (a.voiceId==="preset_meera"?"preset_meera":"preset_kabir")}:a),look)){
        setAvatarError("Could not save this voice preference.");return;
      }
      setVoice(defaultVoice);
    }else setVoice(id||defaultVoice);
  }
  function allowLook(id:CallLook){
    const saved=custom.find(a=>a.id===id)?.voiceId;
    return !isCloneId(saved) || approve(saved);
  }
  const [autoSpeak,setAutoSpeak]=useState(project);
  const [timed,setTimed]=useState(true);
  const [leeTimed,setLeeTimed]=useState(false);
  const useTimedVoice=look==="lee"?leeTimed:timed;
  const [speechCues,setSpeechCues]=useState<import("@/lib/types").SpeechCue[]>([]);
  const [clipText,setClipText]=useState("");
  const [audio,setAudio]=useState("");
  const audioRef=useRef("");
  audioRef.current=audio;
  const [clipPlaying,setClipPlaying]=useState(false);
  const clipRef=useRef<HTMLAudioElement>(null);
  useEffect(()=>{
    const el=clipRef.current;
    if(!el||!audio)return;
    el.muted=false;
    void el.play().catch(()=>{
      if(clipRef.current===el && !el.error)setNotice("Press play to hear the reply.");
    });
  },[audio]);
  const voiceRequest=useRef<AbortController|null>(null);
  const speechQueue=useRef<{
    controller: AbortController;
    voiceId: string;
    authorised: boolean;
    chunks: string[];
    nextIdx: number;
    prefetched: Promise<{ audioUrl?: string; speechCues?: import("@/lib/types").SpeechCue[] } | null> | null;
  } | null>(null);
  function refreshVoices(){
    void fetch("/api/workspace/voice").then(r=>r.json()).then(v=>setCanEnrol(v.canEnrol===true)).catch(()=>setCanEnrol(false));
    void fetch("/api/mentor/voice").then(r=>r.json()).then(v=>{if(Array.isArray(v))setVoices(v);}).catch(()=>{});
  }
  useEffect(refreshVoices,[]);
  const [word, setWord] = useState("");
  const playback = useRef<SpeechSynthesisUtterance | null>(null);
  const [brief, setBrief] = useState(blank);
  const [book, setBook] = useState(newBook);
  const [index, setIndex] = useState(-1);
  const stage = stages[index];
  const entry = book[index];
  const active = stage ? { index, notes: entry.notes, previous: book[index - 1]?.notes ?? [] } : undefined;
  function updateEntry(next: Entry) {
    setBook(old => old.map((e,i) => i === index ? next : e));
  }
  async function reopen(file:File) {
    try {
      if(file.size>4000000) throw Error();
      const saved=readProject(await file.text());
      if(!window.confirm("Replace the project and conversation in this tab with the selected file? Personal details will be cleared."))return;
      stopAudio();pending.current?.abort();pending.current=null;setBusy(false);
      setAnswers(null);setBook(saved.book);setBrief(saved.brief);setMessages(saved.messages);setIndex(saved.index);
      setDraft("");setProfile({});setPhoto("");setDoc(null);setVoice(defaultVoice);setNotice("Project restored. Imported replies are unverified.");
    } catch {setNotice("Choose an EchoSelf project JSON file under 4 MB.");}
  }
  function exportDraft(backup=false) {
    const lines = ["EchoSelf project notes", ...fields.map(([name],i) => name + "\n" + brief[i])];
    book.forEach((item,i) => {
      lines.push((i+1) + ". " + stages[i].title);
      const section = (notes:string[]) => stages[i].labels.map((label,j) => label + "\n" + (notes[j] || "Pending")).join("\n\n");
      lines.push(section(item.notes));
      item.versions.forEach((v,j) => lines.push("Version " + (j+1) + " · " + new Date(v.saved).toLocaleString(), section(v.notes)));
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([backup ? JSON.stringify({format:fileFormat,brief,book,index,messages}) : lines.join("\n\n")], {type:backup?"application/json":"text/plain;charset=utf-8"}));
    a.download = backup ? "EchoSelf-project.json" : "EchoSelf-project-notes.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState(initialDraft);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [listening, setListening] = useState(false);
  const [reading, setReading] = useState(-1);
  const microphone = useRef<Recognition | null>(null);
  const pending = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const count = brief.filter(value => value.trim()).length;

  function unlockSpeech() {
    try {
      const el = clipRef.current;
      if (el && !audioRef.current) {
        el.muted = true;
        el.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";
        void el.play().then(() => {
          el.pause();
          el.muted = false;
          if (!audioRef.current) el.removeAttribute("src");
        }).catch(() => { el.muted = false; });
      }
    } catch {}
  }

  function stopAudio() {
    speechQueue.current=null;
    voiceRequest.current?.abort();voiceRequest.current=null;
    audioRef.current="";
    clipRef.current?.pause();
    setSpeechCues([]);setAudio("");setClipPlaying(false);
    const active = microphone.current;
    microphone.current = null;
    active?.abort();
    playback.current = null;
    window.speechSynthesis?.cancel();
    setWord("");
    setReading(-1);
    setListening(false);
  }

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || "null");
      if (saved && Array.isArray(saved.messages) && saved.messages.length <= 20 &&
        saved.messages.every((m: Message) => validReview({ brief: saved.brief, history: [m], question: "restore" })) &&
        validReview({ brief: saved.brief, history: [], question: "restore" })) {
        if (project) setBrief(saved.brief);
        setMessages(saved.messages);
        if(Array.isArray(saved.answers) && saved.answers.length<plan.questions.length &&
          saved.answers.every((a:unknown)=>typeof a==="string" && a.length<=1200) &&
          saved.messages.at(-1)?.content===plan.questions[saved.answers.length])setAnswers(saved.answers);
        setProfile(profileFor(saved.profile,role));
        if (project && validBook(saved.book)) {
          setBook(saved.book);
          if (Number.isInteger(saved.index) && stages[saved.index]) setIndex(saved.index);
        }
      }
    } catch { setStorageError(true); }
    setReady(true);
    return () => { pending.current?.abort(); stopAudio(); };
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      if (Object.keys(profile).length || messages.length || brief.some(Boolean) || book.some(e => e.versions.length || e.notes.some(Boolean)))
        sessionStorage.setItem(key, JSON.stringify({ brief, messages, book, index, profile, answers }));
      else sessionStorage.removeItem(key);
    } catch { setStorageError(true); }
  }, [ready, brief, messages, book, index, profile, answers]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = messages.some(m=>(m.section??-1)===index) ? log.current.scrollHeight : 0;
  }, [messages, busy,index,detailsOpen]);

  function reset() {
    if (!window.confirm(project ? "Clear the brief, all stage notes, saved versions and conversation from this tab?" : "Clear this guide’s conversation from this tab?")) return;
    setIndex(-1); setAnswers(null);setBook(newBook()); setPhoto(""); setDoc(null); setProfile({});setVoice(defaultVoice); setAutoSpeak(false);
    pending.current?.abort();
    pending.current = null;
    stopAudio();
    setBrief(blank()); setMessages([]); setDraft(""); setBusy(false); setNotice("");
  }

  function dictate() {
    stopAudio();
    if (listening) return;
    const browser = window as SpeechWindow;
    const Speech = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Speech) return setNotice("Dictation is unavailable in this browser. Type your question below.");
    setNotice("");
    const mic = new Speech();
    microphone.current = mic;
    mic.lang = "en-IN";
    mic.onresult = e => {
      if (microphone.current === mic) setDraft(value => (value + " " + e.results[0][0].transcript).trim().slice(0, 1200));
    };
    mic.onerror = () => {
      if (microphone.current === mic) { stopAudio(); setNotice("Couldn’t hear you. Check microphone access or type instead."); }
    };
    mic.onend = () => {
      if (microphone.current === mic) { microphone.current = null; setListening(false); }
    };
    try { setListening(true); mic.start(); } catch { mic.onerror(); }
  }

  async function fetchVoiceClip(voiceId: string, chunkText: string, authorised: boolean, signal: AbortSignal, timeoutMs: number) {
    const r = await fetch("/api/mentor/voice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: voiceId, text: chunkText, authorized: authorised }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    });
    if (!r.ok) return null;
    return (await r.json()) as { audioUrl?: string; speechCues?: import("@/lib/types").SpeechCue[] };
  }

  async function advanceSpeechQueue() {
    const q = speechQueue.current;
    if (!q || q.controller.signal.aborted || q.nextIdx >= q.chunks.length) {
      stopAudio();
      return;
    }
    const pendingClip = q.prefetched ?? fetchVoiceClip(q.voiceId, q.chunks[q.nextIdx], q.authorised, q.controller.signal, 90000);
    q.prefetched = null;
    const nextClip = await pendingClip.catch(() => null);
    if (speechQueue.current !== q || q.controller.signal.aborted || !nextClip?.audioUrl) {
      if (speechQueue.current === q) stopAudio();
      return;
    }
    q.nextIdx += 1;
    if (q.nextIdx < q.chunks.length) {
      q.prefetched = fetchVoiceClip(q.voiceId, q.chunks[q.nextIdx], q.authorised, q.controller.signal, 90000).catch(() => null);
    }
    setClipText(q.chunks[q.nextIdx-1]);
    setSpeechCues(nextClip.speechCues ?? []);
    setAudio(nextClip.audioUrl);
    setNotice("");
  }

  async function speak(index: number, text=messages[index].content, deviceOnly=false) {
    stopAudio();
    if (reading === index && !deviceOnly && text===messages[index]?.content) return;
    const voiceId = inCall ? callVoice(preferredVoice,voice,useTimedVoice) : voice;
    const cloning=isCloneId(voiceId);
    const authorised=cloning && approved.current.has(voiceId);
    if(voiceId && (!cloning || authorised) && !deviceOnly){
      unlockSpeech();
      const controller=new AbortController();
      voiceRequest.current=controller;
      setReading(index);setNotice(cloning ? "Synthesizing cloned voice…" : "Generating authorised synthetic speech…");
      try{
        const chunks = cloning ? splitSpeechChunks(text, 160) : [text];
        const firstText = chunks[0] || text;
        const clip = await fetchVoiceClip(voiceId, firstText, authorised, controller.signal, cloning ? 90000 : 15000);
        if (!clip?.audioUrl) throw Error();
        if(controller.signal.aborted)return;
        if (cloning && chunks.length > 1) {
          speechQueue.current = {
            controller,
            voiceId,
            authorised,
            chunks,
            nextIdx: 1,
            prefetched: fetchVoiceClip(voiceId, chunks[1], authorised, controller.signal, 90000).catch(() => null),
          };
        }
        setClipText(firstText);setSpeechCues(clip.speechCues ?? []);setAudio(clip.audioUrl);setNotice("");return;
      }catch{
        if(controller.signal.aborted)return;
        setNotice("Local voice unavailable. Using the device voice.");
      }
    } else setNotice("");
    if (!window.speechSynthesis) {setReading(-1);return setNotice("Read-aloud is unavailable in this browser.");}
    const utterance = new SpeechSynthesisUtterance(text);
    if(project||inCall){
      const female=inCall && ((selected?.fallbackVoice ?? preferredVoice)==="preset_meera" || (look==="illustrated" && role!=="project" && role!=="academic"));
      const match=female?/zira|heera|samantha|hazel|susan|aria/i:/david|ravi|mark|daniel/i;
      const preferred=window.speechSynthesis.getVoices().find(v=>v.localService && match.test(v.name));
      if(preferred)utterance.voice=preferred;
    }
    playback.current = utterance;
    utterance.lang = utterance.voice?.lang || "en-IN";
    utterance.rate = role === "wellbeing" ? 0.89 : role === "career" ? 1.03 : 0.96;
    const clock=createSpeechClock(text,utterance.rate);
    function sync(offset:number){
      if(playback.current!==utterance)return;
      const remaining=text.slice(offset);
      if(inCall && look!=="illustrated"){
        pulse.current=clock(offset,performance.now());
      }
      setWord(remaining.trimStart().split(/\s/)[0]);
    }
    utterance.onstart = () => sync(0);
    utterance.onboundary = e => { if (e.name==="word") sync(e.charIndex); };
    utterance.onend = () => { if(playback.current === utterance) { playback.current=null;  setWord(""); setReading(-1); } };
    utterance.onerror = e => {
      if (playback.current === utterance) { setWord(""); setReading(-1); setNotice("Playback failed. Check your browser voice settings."); }
    };
    setReading(index);
    window.speechSynthesis.cancel(); window.speechSynthesis.resume(); window.speechSynthesis.speak(utterance);
  }

  function askNext(notes:string[],answer?:string){
    stopAudio();if(inCall||autoSpeak)unlockSpeech();setNotice("");setAnswers(notes);
    const content=plan.questions[notes.length];
    const turns:Message[]=answer?[{role:"user",content:answer,section:index}]:[];
    turns.push({role:"assistant",content,section:index,mode:"guide"});
    setMessages(prev=>[...prev,...turns].slice(-20));
    if(inCall||autoSpeak)void speak(Math.min(19,messages.length+turns.length-1),content);
  }
  function toggleInterview(){
    if(answers){stopAudio();setAnswers(null);setNotice("Guided questions stopped. Ask anything about your topic.");}
    else askNext([]);
  }
  const interviewLabel=answers?"Stop questions - "+(answers.length+1)+"/"+plan.questions.length:plan.title;

  function retryTurn(position:number){
    const turns=messages.slice(Math.max(0,position-plan.questions.length*2),position);
    const prior=turns.filter(t=>t.role==="user").map(t=>t.content);
    if(validAnswers(prior,role) && plan.questions.every((q,i)=>turns[i*2]?.content===q)){
      void send(prior[prior.length-1],true,"",prior);
    }else void send(messages[position-1].content,true);
  }

  async function send(text: string, retry=false, photoOverride?:string,retryNotes?:string[]) {
    const attachment=answers?"":(photoOverride??photo);
    const question = text.trim() || (attachment ? "Review this project image and suggest one improvement." : "");
    if (!ready || !question || pending.current) return;
    if (!inCall && question === draft.trim()) setDraft("");
    if(!answers && project && !retry && !attachment && !doc && !stage &&
       /^(?:please )?(?:help me (?:find|choose)|suggest|give me|i need|find|i want) (?:a |some |an? good )?project ideas?[.!?]*$/i.test(question)){
      askNext([],question);return;
    }
    const interview=retryNotes??(answers&&!immediate(question)?[...answers,question]:undefined);
    if(interview && interview.length<plan.questions.length){askNext(interview,question);return;}
    setAnswers(null);
    stopAudio(); if(inCall || autoSpeak) unlockSpeech(); setBusy(true); setNotice("");
    const controller = new AbortController();
    pending.current = controller;
    const history = messages.filter(m => (m.section ?? -1) === index).slice(-6).map(({ role, content }) => ({ role, content }));
    setMessages(prev => [...prev.slice(-19), { role: "user", content: question, section: index }]);
    const timer = setTimeout(() => controller.abort(), inCall&&!attachment ? 12000 : interview&&!retry ? 12000 : role==="wellbeing" ? 12000 : 32000);
    let reply = interview?starter(role,interview):localAnswer(role, {brief, question, history, stage:active});
    if(attachment) reply="I couldn’t inspect the image. Keep it attached to retry.";
    let imageReviewed=false;
    let source:string | undefined;
    let mode: Message["mode"] = "fallback";
    try {
      const response = await fetch("/api/mentor", {
        method: "POST", headers: { "Content-Type": "application/json", "X-Mentor-Call":inCall?"1":"0", "X-Guide-Retry": retry ? "1" : "0" },
        body: JSON.stringify({ role, brief, question, history, interview, stage: interview?undefined:active, profile, image:attachment || undefined,material:doc&&!interview?retrieve(doc,question):undefined }), signal: controller.signal,
      });
      if (response.ok) ({ reply, mode, source, imageReviewed } = await response.json());
    } catch { /* Keep the local checklist available during network failures. */ }
    finally { clearTimeout(timer); }
    if (pending.current !== controller) return;
    pending.current = null;
    setMessages(prev => [...prev.slice(-19), { role: "assistant", content: reply, mode, source, section: index }]);
    setBusy(false);
    if(imageReviewed && !inCall)setPhoto("");
    if(inCall || autoSpeak) void speak(Math.min(messages.length+1,19),reply);
  }

  return <>
    {pickerOpen && look==="lee" && <link rel="preload" href="/avatars/lee/lee.glb" as="fetch" crossOrigin="anonymous"/>}
    <dialog className={s.chooser} ref={chooser} onClose={()=>{setPickerOpen(false);setAdding(false);setAvatarError("");}} aria-label={adding?"Add avatar":"Choose a video call avatar"}>
      {adding ? <AddAvatar tools={tools} cancel={()=>setAdding(false)} save={a=>updatePortraits([...custom,a],a.id)}/> : <>
      <small>{person.role}</small>
      <h2>Choose your call avatar</h2>
      <p>Your guidance and chat stay with this subject. You can change avatars during the call.</p>
      <CallLooks custom={custom} role={role} value={look} choose={setLook}/>
      {pickerOpen && look==="lee" && <LeePreview/>}
      {pickerOpen && look==="preset_kabir" && <KabirPreview/>}
      {pickerOpen && look==="iman" && <details>
        <summary>Preview Iman speaking</summary>
        <video controls playsInline preload="none"
          poster="/avatars/iman/iman.png"
          style={{display:"block",width:"min(100%, 32dvh)",margin:"10px auto",borderRadius:14}}
          src="/avatars/iman/Iman.mp4" aria-label="Iman speaking"/>
      </details>}
      <div className={s.avatarActions}>
        <button type="button" onClick={()=>setAdding(true)}>+ Add avatar</button>
        {selected && <button type="button" onClick={()=>{
          if(window.confirm("Remove "+selected.name+" from this browser?") &&
            !updatePortraits(custom.filter(a=>a.id!==look),"preset_kabir"))setAvatarError("Could not remove this avatar.");
        }}>Remove avatar</button>}
      </div>
      {avatarError && <div role="alert">{avatarError}</div>}
      {pickerOpen && <VoiceCloning key={look} tools={tools} value={activeClone} choose={chooseVoice}/>}
      {!activeClone && look!=="illustrated" && <label><input type="checkbox" checked={useTimedVoice}
        onChange={e=>look==="lee"?setLeeTimed(e.target.checked):setTimed(e.target.checked)}/> Timed lip sync with a Windows voice
        <small> Saves spoken replies on the local server. May add a short delay.</small></label>}
      <p>Joining opens your camera preview. Your microphone starts muted.</p>
      <div className={s.row}><button onClick={()=>chooser.current?.close()}>Cancel</button>
        <button className={s.join} onClick={()=>{if(allowLook(look)){unlockSpeech();chooser.current?.close();setInCall(true);}}}><Video size={17}/> Join call</button></div>
    </>}
    </dialog>
    {inCall && <MentorCall clip={clipRef} clipText={clipText} custom={custom} speechCues={speechCues} look={look} choose={id=>{if(allowLook(id))setLook(id);}} pulse={pulse} audio={audio}
      playing={on=>{if(on){setClipPlaying(true);setNotice("");}else if(speechQueue.current && speechQueue.current.nextIdx < speechQueue.current.chunks.length){void advanceSpeechQueue();}else stopAudio();}}
      failed={()=>{if(reading>=0)void speak(reading,messages[reading]?.content,true);}}
      role={role} busy={busy} reading={reading>=0} speaking={clipPlaying||!!word} word={word} notice={notice}
      playback={(look==="illustrated"||look==="iman"||look==="lee") && audio ? <audio ref={clipRef} src={audio} controls
        onPlaying={()=>{setClipPlaying(true);setNotice("");}} onPause={()=>setClipPlaying(false)}
        onEnded={()=>{if(speechQueue.current && speechQueue.current.nextIdx < speechQueue.current.chunks.length){void advanceSpeechQueue();}else stopAudio();}} onError={()=>{if(reading>=0)void speak(reading,messages[reading]?.content,true);}}/> : null}
      interviewLabel={!stage?interviewLabel:undefined} toggleInterview={toggleInterview} interviewing={!!answers}
      documentName={answers?undefined:doc?.name} caption={messages.filter(m=>(m.section??-1)===index).at(-1)}
      send={(text,frame)=>void send(text,false,frame)} stop={stopAudio}
      end={()=>{
        pending.current?.abort();pending.current=null;setBusy(false);
        stopAudio();setInCall(false);setNotice("");
      }}/>}
    <div className={s.actions}>
      <button className={s.videoCall} disabled={busy||!ready} onClick={()=>{stopAudio();setNotice("");refreshVoices();setPickerOpen(true);chooser.current?.showModal();
        void import("./CallPortrait").catch(()=>{});
        window.speechSynthesis?.getVoices();
        if(role!=="wellbeing")void fetch("/api/mentor/warm",{method:"POST",headers:{"X-Mentor-Call":"1"}}).catch(()=>{});}}>
        <Video size={17}/> Video call
      </button>
      {!stage && <button className={s.interview} disabled={busy||!ready} onClick={toggleInterview}>{interviewLabel}</button>}
      <strong>{project ? book.filter(isSaved).length + " of 8 stages saved" : "AI " + person.role.toLowerCase()}</strong>
      {project && <button onClick={()=>exportDraft()} disabled={!ready}>Export notes ↓</button>}
      <button onClick={reset}><RotateCcw size={15}/> Start over</button>
    </div>
    {project && <nav className={s.steps} aria-label="Project stages">
      {["Brief", ...stages.map(x => x.name)].map((name,n) =>
        <button key={name} disabled={!ready || busy} aria-current={index === n-1 ? "step" : undefined}
          onClick={() => { stopAudio(); setAnswers(null);setIndex(n-1);  setNotice(""); }}>
          {n > 0 && (isSaved(book[n-1]) ? <Check size={15} aria-label="Saved"/> : <span>0{n}</span>)}{name}
        </button>)}
    </nav>}
    <div className={s.mobileTabs}>
      <button aria-pressed={!detailsOpen} onClick={()=>setDetailsOpen(false)}>Chat</button>
      <button aria-pressed={detailsOpen} onClick={()=>setDetailsOpen(true)}>{project?"Project details":"Guide details"}</button>
    </div>
    <div className={s.grid} data-details={detailsOpen}>
      <aside className={s.brief}>
        {!inCall && <div className={s.meet}>
          <audio ref={clipRef} src={audio || undefined} controls style={audio ? {width:"100%"} : {display:"none"}}
            onPlaying={()=>{if(audioRef.current){setClipPlaying(true);setNotice("");}}}
            onPause={()=>setClipPlaying(false)}
            onEnded={()=>{if(!audioRef.current)return;if(speechQueue.current && speechQueue.current.nextIdx < speechQueue.current.chunks.length){void advanceSpeechQueue();}else{audioRef.current="";setAudio("");setClipPlaying(false);setReading(-1);}}}
            onError={()=>{if(!audioRef.current)return;if(reading>=0)void speak(reading,messages[reading]?.content,true);}}/>
          {reading>=0 && <button onClick={stopAudio}>Stop audio</button>}
          <label><input type="checkbox" checked={autoSpeak} onChange={e=>setAutoSpeak(e.target.checked)}/> Speak replies automatically</label>
          <label>Mentor voice
            <select value={voice} onChange={e=>{
              const id=e.target.value;
              if(isCloneId(id) && !approve(id))return;
              stopAudio();setVoice(id);
            }}>
              <option value="preset_kabir">Kabir · Local Windows voice</option>
              <option value="preset_meera">Meera · Local Windows voice</option>
              <option value="">Browser speech (fallback)</option>
              {voices.map(v=><option key={v.id} value={v.id}>{v.name} · Local clone</option>)}
            </select>
          </label>
          {voice && <small>Rendered voice clips are stored on the local server.</small>}
        </div>}
        {project && <DocumentPanel doc={doc} change={setDoc} ask={setDraft}/>}
        {role!=="wellbeing" && <AccountPanel guide={role} record={{brief,book,index,profile,messages}} restore={value=>{
          const restored=readProject(JSON.stringify({...value as object,format:fileFormat}));
          stopAudio();pending.current?.abort();pending.current=null;setBusy(false);
          setAnswers(null);setBook(restored.book);setBrief(restored.brief);setMessages(restored.messages);setIndex(restored.index);
          setProfile(profileFor((value as {profile:unknown}).profile,role));setDraft("");setPhoto("");setDoc(null);setVoice(defaultVoice);
        }}/>}
        {role!=="wellbeing" && <StudentDetails role={role} profile={profile} onChange={setProfile}/>}
        {project && <details className={s.student}>
          <summary>Save or reopen a project</summary>
          <p>Keep a private copy of your brief, stage versions and last 20 project messages. Images and optional profile fields are excluded.</p>
          <button disabled={busy || !ready} onClick={()=>exportDraft(true)}>Save project file</button>
          <label>Reopen project<input type="file" accept=".json,application/json" disabled={busy || !ready} onChange={e=>{
            const file=e.target.files?.[0];e.target.value="";if(file)void reopen(file);
          }}/></label>
        </details>}
        <div>
        {!project ? <div className={s.profile}>
          <h1>{person.role}</h1>
          <p>{person.intro}</p>
          <ol>{person.steps.map(step => <li key={step}>{step}</li>)}</ol>
          <p>Only this guide’s conversation is used here. You can clear it with Start over.</p>
        </div> : stage ? <div key={index}>
          <div className={s.row}><h1>{stage.title}</h1><span>{index+1}/8</span></div>
          <p>{stage.question}</p>
          {stage.labels.map((label,i) => <label key={label}>{label}
            <textarea rows={3} maxLength={900} placeholder={stage.tips[i]} value={entry.notes[i]}
              onChange={e => updateEntry({...entry, notes: entry.notes.map((note,j) => i === j ? e.target.value : note)})}/>
          </label>)}
          <button className={s.save} disabled={isSaved(entry) || !entry.notes.every(note => note.trim())}
            onClick={() => updateEntry(checkpoint(entry))}>{isSaved(entry) ? "Version " + entry.versions.length + " saved" : "Save version"}</button>
          {!entry.notes.every(note => note.trim()) && <small>Fill all three fields to save a version.</small>}
          {!!entry.versions.length && <details className={s.history}>
            <summary>Version history ({entry.versions.length})</summary>
            {entry.versions.map((v,i) => <details key={i}>
              <summary>v{i+1} · {new Date(v.saved).toLocaleString()}</summary>
              {v.notes.map((note,j) => <p key={j}><b>{stage.labels[j]}</b><br/>{note}</p>)}
              <button onClick={() => {
                if (isSaved(entry) || window.confirm("Replace your current draft with this version?")) updateEntry({...entry,notes:[...v.notes]});
              }}>Restore draft</button>
            </details>)}
          </details>}
        </div> : <>
        <div className={s.row}><h1>Project brief</h1><span>{count} / 4</span></div>
        <div className={s.meter}>{brief.map((value,i) => <i key={i} className={value.trim() ? s.done : ""}/>)}</div>
        <p>Start with what you know. These prompts help you prepare for a faculty review.</p>
        {fields.map(([label, hint], i) => <label key={label}>
          {label} {brief[i].trim() && <Check size={15} aria-label="Added"/>}
          <textarea rows={i ? 2 : 1} maxLength={600} disabled={!ready} placeholder={hint} value={brief[i]}
            onChange={e => setBrief(brief.map((v,j) => i === j ? e.target.value : v))}/>
        </label>)}
        </>}
        </div>
        <small>{storageError ? "Tab storage unavailable. Export your notes before leaving." : "Saved in this tab only"}</small>
        {children}
      </aside>
      <section className={s.chat} aria-label={person.role}>
        <div className={s.identity}>
          <GuideFace role={role} size={92} talking={clipPlaying||!!word} word={word} listening={listening} thinking={busy}/>
          <div><h2>{person.name} <span>{!project && "AI "}{person.role.toLowerCase()}</span></h2>
          <p>{listening ? "Listening…" : busy ? "Thinking…" : reading>=0 ? "Reading aloud" : project ? "I can help refine your proposal. Faculty decide on approval." : person.intro}</p></div>
        </div>
        <div className={s.log} ref={log} role="log" aria-label="Conversation">
          {!messages.some(m => (m.section ?? -1) === index) && <div className={s.intro}>
            <h3>{stage?.question ?? person.title}</h3>
            <p>{!project ? person.steps[0] : stage ? stage.tips[0] : "Tell me who runs into it and what they do today. We can turn that into a small, testable project."}</p>
          </div>}
          {messages.map((m,i) => (m.section ?? -1) !== index ? null : m.role === "user" ? <div key={i} className={s.mine}>{m.content}</div> :
            <article key={i}>
              <small>{m.mode === "local" ? "Local AI · Qwen 2.5 7B" : m.mode === "ai" ? person.name + " · AI reply" : m.mode === "imported" ? "Imported reply · Unverified" : m.mode === "source" ? "Institutional reference" : m.mode === "support" ? "Immediate support" : m.mode === "fallback" ? "Local guide" : "General guidance"}</small>
              <div className={reading === i ? s.caption : undefined}>{m.content}</div>
              {m.source && <small>Source · {m.source}</small>}
              <button onClick={() => speak(i)}>{reading === i ? <><Square size={14}/> Stop</> : <><Volume2 size={15}/> Read aloud</>}</button>
              {m.mode === "fallback" && messages[i-1]?.role === "user" &&
                <button disabled={busy||!!answers} onClick={() => retryTurn(i)}>Retry AI</button>}
            </article>)}
          {busy && <p role="status">Preparing a reply…</p>}
        </div>
        <div className={s.tools}>
          <div className={s.extras}>
          {answers ? <div className={s.progress}><span>Question {answers.length+1} of {plan.questions.length}</span><button onClick={toggleInterview}>Return to chat</button></div> :
          <div className={s.prompts}>{(stage ? [stage.prompt, "Review this stage"] : person.questions).map(q => <button disabled={busy || !ready} key={q} onClick={() => send(q)}>{q}</button>)}</div>}
          {project && !answers && !inCall && <ShowWork photo={photo} onPhoto={setPhoto}/>}
          {doc && <button onClick={()=>setDoc(null)}>Remove document · {doc.name}</button>}
          </div>
          <form onSubmit={e => { e.preventDefault(); void send(draft); }}>
            <textarea aria-label="Ask your mentor" placeholder={"Message " + person.name + "…"} value={draft} rows={1} maxLength={1200}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {e.preventDefault(); void send(draft);} }}/>
            <button type="button" aria-label={listening ? "Stop dictation" : "Dictate question"} onClick={dictate}>{listening ? <Square size={17}/> : <Mic size={19}/>}</button>
            <button aria-label="Send question" disabled={!ready || busy || (!draft.trim() && (!photo||!!answers))}><ArrowUp size={20}/></button>
          </form>
          <p role="status">{listening ? "Listening… Review your words before sending." : notice}</p>
          <small>{project ? "Campus AI may receive your notes, selected image and recent turns." : "Your message and recent turns in this chat may go to campus AI."} Voice may use browser services. Leave out personal details.</small>
        </div>
      </section>
    </div>
  </>;
}

