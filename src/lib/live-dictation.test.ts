import {test,expect} from "bun:test";
import {startDictation} from "../app/liveDictation";

test("live dictation only skips MIET on complete, uninterrupted speech",async()=>{
  let recognizer:Fake;
  class Fake {
    constructor(){recognizer=this;}
    start(){}
    stop(){this.onend();}
    abort(){}
    onend=()=>{};
    onresult=(_event:unknown)=>{};
    report(text:string,isFinal:boolean){
      this.onresult({results:[{isFinal,0:{transcript:text}}]});
    }
  }
  const saved=Object.getOwnPropertyDescriptor(globalThis,"window");
  Object.defineProperty(globalThis,"window",{configurable:true,value:{SpeechRecognition:Fake}});
  try {
    let display="";
    const begin=()=>startDictation("en-IN",text=>{display=text;})!;
    const live=begin();
    recognizer!.report("Our product",false);
    expect(display).toBe("Our product");
    recognizer!.report("Our product saves time.",true);
    expect(await live.finish()).toBe("Our product saves time.");
    const partial=begin();
    recognizer!.report("A partial answer",false);
    expect(await partial.finish()).toBe("");
    const broken=begin();
    recognizer!.report("The first sentence",true);
    recognizer!.onend();
    expect(await broken.finish()).toBe("");
  } finally {
    if(saved)Object.defineProperty(globalThis,"window",saved);
    else Reflect.deleteProperty(globalThis,"window");
  }
});
