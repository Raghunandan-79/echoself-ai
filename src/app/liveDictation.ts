// Optional browser dictation runs alongside the recorder. Only accept a complete
// final transcript. A broken or prematurely closed session falls back to MIET.
type Recognizer={
  continuous:boolean; interimResults:boolean; lang:string;
  start():void; stop():void; abort():void;
  onresult(e:{results:ArrayLike<{isFinal:boolean;0:{transcript:string}}> }):void;
  onerror():void; onend():void;
};
type SpeechWindow=Window & {SpeechRecognition?:new()=>Recognizer;webkitSpeechRecognition?:new()=>Recognizer};
export function startDictation(lang:string,show:(text:string)=>void){
  const w=window as SpeechWindow;
  const Engine=w.SpeechRecognition || w.webkitSpeechRecognition;
  if(!Engine)return;
  const engine=new Engine();
  let closed=false,finishing=false,finalText="";
  let resolve:(s:string)=>void;
  const done=new Promise<string>(r=>{resolve=r;});
  const close=(s:string)=>{
    if(closed)return;
    closed=true;
    resolve(s);
  };
  engine.lang=lang;
  engine.continuous=true;
  engine.interimResults=true;
  engine.onresult=e=>{
    if(closed)return;
    const results=Array.from(e.results);
    const text=results.map(r=>r[0].transcript).join(" ").trim();
    finalText=results.every(r=>r.isFinal)?text:"";
    if(text)show(text);
  };
  engine.onerror=()=>close("");
  engine.onend=()=>close(finishing?finalText:"");
  try{engine.start();}catch{return;}
  const cancel=()=>{if(!closed){close("");engine.abort();}};
  return {
    cancel,
    async finish(){
      if(closed)return "";
      finishing=true;
      try{engine.stop();}catch{cancel();return "";}
      const timeout=setTimeout(cancel,650);
      const text=await done;
      clearTimeout(timeout);
      return text;
    }
  };
}
