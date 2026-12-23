import {useEffect,useRef,useState} from "react";
import {Mic,MicOff,Video,VideoOff,PhoneOff,ArrowUp,Camera,VolumeX} from "lucide-react";
import {cameraIssue,openVisionCamera} from "@/lib/vision-camera";
import {guides,type Role} from "@/lib/guides";
import dynamic from "next/dynamic";
import {callPhoto,type CustomAvatar} from "@/lib/call-avatar";
import {presets} from "@/lib/avatar-presets";
import type {SpeechCue} from "@/lib/types";
import CallLooks,{type CallLook} from "./CallLooks";
import GuideFace from "./GuideFace";
import c from "./call.module.css";

const Iman=dynamic(()=>import("./Iman"),{ssr:false});
const CallPortrait=dynamic(()=>import("./CallPortrait"),{ssr:false});

type Props={
  clip:React.RefObject<HTMLAudioElement|null>;clipText:string;
  custom:CustomAvatar[];look:CallLook;choose:(id:CallLook)=>void;audio:string;playing:(on:boolean)=>void;failed:()=>void;
  speechCues:SpeechCue[];
  pulse:React.RefObject<{at:number;cues:SpeechCue[]}>;
  role:Role; playback:React.ReactNode; speaking:boolean; busy:boolean; reading:boolean; word:string; notice:string;
  interviewLabel?:string;toggleInterview:()=>void;interviewing:boolean;
  caption?:{role:string;content:string}; documentName?:string;
  send:(question:string,frame:string)=>void; stop:()=>void; end:()=>void;
};

export default function MentorCall(p:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const video=useRef<HTMLVideoElement>(null);
  const [camera,setCamera]=useState(true);
  const [visible,setVisible]=useState(false);
  const [issue,setIssue]=useState("");
  const [muted,setMuted]=useState(true);
  const [micError,setMicError]=useState("");
  const [heard,setHeard]=useState(false);
  const [live,setLive]=useState(false);
  const [processing,setProcessing]=useState(false);
  const [draft,setDraft]=useState("");
  const [frame,setFrame]=useState("");
  const [seconds,setSeconds]=useState(0);
  const latest=useRef({p,frame});
  useEffect(()=>{latest.current={p,frame};});
  const person=guides[p.role];
  const avatar=[...presets,...p.custom].find(a=>a.id===p.look);
  const name=p.look==="lee"?"Lee":p.look==="iman"?"Iman":avatar?.name??person.name;
  const locked=p.busy||p.reading||processing;
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    const start=Date.now();
    const timer=setInterval(()=>setSeconds(Math.floor((Date.now()-start)/1000)),1000);
    const leave=()=>latest.current.p.end();
    window.addEventListener("pagehide",leave);
    return ()=>{window.removeEventListener("pagehide",leave);clearInterval(timer);el.close();};
  },[]);
  useEffect(()=>{
    if(!camera)return;
    const ctl=new AbortController(),el=video.current;
    if(!el)return;
    let stream:MediaStream|null=null;
    setIssue("");
    openVisionCamera(navigator.mediaDevices,ctl.signal).then(value=>{
      if(!value||ctl.signal.aborted){value?.getTracks().forEach(t=>t.stop());return;}
      stream=value;
      el.muted=true;
      el.srcObject=value;
      void el.play().then(()=>{if(!ctl.signal.aborted)setVisible(true);}).catch(()=>{});
      const track=value.getVideoTracks()[0];
      if(track)track.onended=()=>{setCamera(false);setIssue("Camera disconnected. Turn it on to retry.");};
    }).catch(err=>{if(!ctl.signal.aborted){setCamera(false);setIssue(cameraIssue(err));}});
    return ()=>{ctl.abort();stream?.getTracks().forEach(t=>t.stop());el.srcObject=null;setVisible(false);};
  },[camera]);

  function submit(text:string){
    const {p,frame}=latest.current;
    if(!text.trim()||p.busy||p.reading)return;
    p.send(text.trim(),frame);
    setFrame("");setMicError("");
  }
  useEffect(()=>{
    if(muted)return;
    const ctl=new AbortController();
    const cancelled=()=>ctl.signal.aborted;
    let stream:MediaStream|undefined,context:AudioContext|undefined,rec:MediaRecorder|undefined;
    let timer:number|undefined;
    function fail(){
      if(cancelled())return;
      setMicError("Microphone unavailable. Check site permissions, or type a question.");
      setMuted(true);
    }
    async function transcribe(blob:Blob){
      setProcessing(true);
      try{
        const res=await fetch("/api/mentor/listen",{method:"POST",body:blob,signal:AbortSignal.any([ctl.signal,AbortSignal.timeout(12000)])});
        if(!res.ok)throw Error();
        const {text}=await res.json();
        if(cancelled())return;
        if(text)submit(text);
        else setMicError("I missed that. Please say it again.");
      }catch{
        if(!cancelled()){setMuted(true);setMicError("Transcription unavailable. Type a question or unmute to retry.");}
      }finally{if(!cancelled())setProcessing(false);}
    }
    async function start(){
      context=new AudioContext();
      await context.resume();
      if(cancelled())return;
      stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if(cancelled()){stream.getTracks().forEach(t=>t.stop());return;}
      stream.getAudioTracks()[0].onended=fail;
      const meter=context.createAnalyser();
      meter.fftSize=1024;
      context.createMediaStreamSource(stream).connect(meter);
      const samples=new Float32Array(meter.fftSize);
      let started=0,last=0,voiced=0,waiting=false,resumeAt=0;
      setLive(true);
      // Keep the beginning of the first word. Discard silent clips on this device.
      timer=window.setInterval(()=>{
        if(!stream||cancelled())return;
        const now=performance.now(),{p}=latest.current;
        const pause=p.busy||p.reading||waiting;
        stream.getAudioTracks()[0].enabled=!pause;
        if(pause){
          resumeAt=now+200;
          if(rec?.state==="recording"){rec.ondataavailable=null;rec.stop();setHeard(false);}
          return;
        }
        if(now<resumeAt)return;
        if(!rec||rec.state==="inactive"){
          try{
            rec=new MediaRecorder(stream,{audioBitsPerSecond:64000});
            rec.onerror=fail;
            rec.start();
          }catch{fail();return;}
          started=now;last=0;voiced=0;
        }
        meter.getFloatTimeDomainData(samples);
        let power=0;
        for(const x of samples)power+=x*x;
        if(power/samples.length>.00036){
          last=now;
          if(++voiced===3)setHeard(true);
        }
        if(voiced>=3 && (now-last>(voiced>14?540:440)||now-started>28000)){
          waiting=true;setHeard(false);
          rec.ondataavailable=e=>{
            if(!cancelled())void transcribe(e.data).finally(()=>{waiting=false;});
          };
          rec.stop();
        }else if(voiced<3 && now-started>1800 && now-last>400)rec.stop();
      },60);
    }
    void start().catch(fail);
    return ()=>{
      ctl.abort();clearInterval(timer);
      if(rec?.state==="recording"){rec.ondataavailable=null;rec.stop();}
      stream?.getTracks().forEach(t=>t.stop());
      void context?.close();
      setLive(false);setHeard(false);setProcessing(false);
    };
  },[muted]);
  function snapshot(){
    const v=video.current!;
    if(!v.videoWidth)return;
    const canvas=document.createElement("canvas");
    canvas.width=Math.min(960,v.videoWidth);
    canvas.height=Math.round(canvas.width*v.videoHeight/v.videoWidth);
    canvas.getContext("2d")!.drawImage(v,0,0,canvas.width,canvas.height);
    setFrame(canvas.toDataURL("image/jpeg",.8));
  }
  const state=p.busy?"Thinking":p.speaking?"Speaking":p.reading?"Preparing audio":processing?"Transcribing":muted?"Mic off":!live?"Connecting mic":heard?"Hearing you":"Listening";
  return <dialog className={c.call} ref={dialog} onCancel={e=>{e.preventDefault();p.end();}} aria-label={"Video call with "+name}>
    <div className={c.room}>
      <header><div><small>EchoSelf · AI {person.role.toLowerCase()}</small><h2>Call with {name}</h2></div>
        <time>{String(Math.floor(seconds/60)).padStart(2,"0")}:{String(seconds%60).padStart(2,"0")}</time></header>
      <div className={c.tiles}>
        <div className={c.tile}>
          <video ref={video} muted autoPlay playsInline style={visible ? undefined : { opacity: 0, pointerEvents: "none" }}
            onLoadedMetadata={()=>{const el=video.current;if(el)void el.play().catch(()=>{});setVisible(true);}}
            onPlaying={()=>setVisible(true)}/>
          {!visible && <div className={c.off}><VideoOff size={30}/>{issue||(camera?"Starting camera…":"Camera off")}</div>}
          <b>You {muted?"· Muted":heard?"· Speaking":""}</b>
        </div>
        <div className={c.tile} style={{background:avatar?"center / cover url("+callPhoto(avatar)+")":person.color}}>
          {p.look==="iman" || p.look==="lee" ? <Iman key={p.look} variant={p.look} clip={p.clip} clipText={p.clipText} audio={p.audio} speechCues={p.speechCues}
            pulse={p.pulse} speaking={p.speaking} busy={p.busy||processing} listening={heard}/> : avatar ? <div className={c.portrait}><CallPortrait key={avatar.id} avatar={avatar}
            state={p.speaking?"SPEAKING":p.busy||processing?"PROCESSING":heard?"LISTENING":"IDLE"}
            text={p.caption?.content} speechCues={p.speechCues} pulse={p.pulse} audio={p.audio} playing={p.playing} failed={p.failed}/></div> :
          <GuideFace role={p.role} size={360} talking={p.speaking} word={p.word} thinking={p.busy} listening={heard}/>}
          <b>{name} · AI</b><span role="status">{state}</span>
        </div>
      </div>
      <CallLooks custom={p.custom} role={p.role} value={p.look} choose={p.choose} disabled={p.reading||p.busy||processing}/>
      <div className={c.caption} aria-live="polite">{p.caption?<><strong>{p.caption.role==="user"?"You":name} </strong>{p.caption.content}</>:"Unmute to speak or type a question below."}</div>
      {p.playback}
      <div className={c.controls}>
        <button onClick={()=>{setMicError("");setMuted(!muted);}}>{muted?<MicOff/>:<Mic/>}{muted?"Unmute":"Mute"}</button>
        <button onClick={()=>setCamera(!camera)}>{camera?<VideoOff/>:<Video/>}{camera?"Camera off":"Camera on"}</button>
        {p.interviewLabel && <button disabled={processing||p.busy||!!frame} onClick={p.toggleInterview}>{p.interviewLabel}</button>}
        {!p.interviewing && p.role==="project" && visible && !frame && <button onClick={snapshot}><Camera/>Attach frame</button>}
        {p.reading && <button onClick={p.stop}><VolumeX/>Stop reply</button>}
        <button className={c.end} onClick={p.end}><PhoneOff/>End call</button>
      </div>
      {frame && <button onClick={()=>setFrame("")}><img src={frame} width={55} alt="Selected frame"/>Sending with next question · Remove</button>}
      <form onSubmit={e=>{e.preventDefault();if(!locked && draft.trim()){submit(draft);setDraft("");}}}>
        <input maxLength={1200} aria-label="Message during call" placeholder={"Ask "+name+"…"} value={draft} onChange={e=>setDraft(e.target.value)}/>
        <button aria-label="Send question in call" disabled={locked||!draft.trim()}><ArrowUp/></button>
      </form>
      {(micError||p.notice)&&<p role="status">{micError||p.notice}</p>}
      <small>Unmuting sends speech for local transcription after each pause. Campus AI may receive messages, context{p.documentName?" from "+p.documentName:""}{p.role==="project"?" and frames you attach":""}. Live video stays on this device.</small>
    </div>
  </dialog>;
}
