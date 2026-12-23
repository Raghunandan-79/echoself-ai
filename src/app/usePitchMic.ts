import {startDictation} from "./liveDictation";
import { useEffect, useRef, useState } from "react";

async function transcribe(blob:Blob,voice:string) {
  const form = new FormData();
  form.set("audio_file",blob,blob.type.includes("mp4")?"pitch.mp4":"pitch.webm");
  form.set("voice",voice);
  try {
    const res=await fetch("/api/pitch/speech",{method:"POST",body:form,signal:AbortSignal.timeout(45000)});
    if(res.ok)return (await res.json()).text as string;
  }catch { /* Show a recoverable transcription failure. */ }
  return "";
}

export function usePitchMic(update:(text:string)=>void, auto:boolean,voice:string,liveLanguage:string,pauseMs:number) {
  const [retry,setRetry]=useState<null|(()=>void)>(null);
  const [interim,setInterim]=useState("");
  const [completed,setCompleted]=useState(0);
  const automatic=useRef(auto);
  useEffect(()=>{automatic.current=auto;},[auto]);
  const lastSpeech=useRef(0);
  const [state,setState]=useState<"idle"|"starting"|"listening"|"processing">("idle");
  const [error,setError]=useState("");
  const [seconds,setSeconds]=useState(0);
  const stop=useRef<()=>void>(()=>{});
  const cancel=useRef<()=>void>(()=>{});

  useEffect(()=>()=>cancel.current(),[]);
  useEffect(()=>{
    if(state!=="listening") return;
    const start=Date.now();
    const timer=setInterval(()=>{
      const elapsed=Math.floor((Date.now()-start)/1000);
      setSeconds(elapsed);
      if(automatic.current && lastSpeech.current && Date.now()-lastSpeech.current>=pauseMs) {
        lastSpeech.current=0;
        stop.current();
      }
    },100);
    return ()=>clearInterval(timer);
  },[state,pauseMs]);

  async function start(){
    setRetry(null);
    lastSpeech.current=0;
    let active=true;
    let meter:AudioContext|undefined;
    let sample:ReturnType<typeof setInterval>|undefined;
    let stream:MediaStream|undefined;

    let dictation:ReturnType<typeof startDictation>;
    let recorder:MediaRecorder|undefined;
    const release=()=>{
      clearInterval(sample);
      void meter?.close().catch(()=>{});
      meter=undefined;
      stream?.getTracks().forEach(t=>t.stop());
    };
    cancel.current=()=>{
      active=false;
      dictation?.cancel();
      release();
    };
    setError(""); setInterim(""); setSeconds(0); setState("starting");
    try {
        stream=await navigator.mediaDevices.getUserMedia({audio:true});
        if(!active){release();return;}
        recorder=new MediaRecorder(stream);
        // Recorded STT needs a local end-of-speech signal before uploading a turn.
        try {
          meter=new AudioContext();
          const analyser=meter.createAnalyser();
          meter.createMediaStreamSource(stream).connect(analyser);
          const samples=new Float32Array(analyser.fftSize);
          let voiced=0;
          sample=setInterval(()=>{
            analyser.getFloatTimeDomainData(samples);
            const rms=Math.sqrt(samples.reduce((sum,x)=>sum+x*x,0)/samples.length);
            voiced=rms>.018 ? voiced+1 : 0;
            if(voiced>=3) lastSpeech.current=Date.now();
          },80);
        } catch {setError("Automatic pause detection unavailable. Stop recording when done.");}
        const chunks:Blob[]=[];
        recorder.ondataavailable=e=>chunks.push(e.data);
        recorder.onstop=async()=>{
          const live=dictation?.finish();
          release();
          if(!active)return;
          setState("processing");
          const transcript=await live;
          if(!active)return;
          setInterim("");
          if(transcript){
            update(transcript);
            setCompleted(n=>n+1);
            setState("idle");
            return;
          }
          const recording=new Blob(chunks,{type:recorder?.mimeType});
          const upload=async()=>{
            setError("");setRetry(null);setState("processing");
            const text=await transcribe(recording,voice);
            if(!active)return;
            if(text){update(text);setCompleted(n=>n+1);}
            else {
              setError("MIET could not transcribe that recording. Retry it or type your answer.");
              setRetry(()=>upload);
            }
            setState("idle");
          };
          await upload();
        };
        stop.current=()=>{if(recorder?.state==="recording")recorder.stop();};
        recorder.start();
        if(liveLanguage){
          try{dictation=startDictation(liveLanguage,setInterim);}catch{ /* Keep recording. */ }
          if(!dictation)setError("Live dictation unavailable. Using MIET transcription.");
        }
      setState("listening");
    }catch{
      release();
      if(active){setState("idle");setError("Microphone unavailable. Check site permissions or type your answer.");}
    }
  }
  return {state,error,interim,retry,seconds,start,completed,cancel:()=>{cancel.current();setState("idle");},stop:()=>stop.current(),clear:()=>{setRetry(null);setError("");}};
}
