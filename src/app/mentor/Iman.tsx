import {useEffect,useRef,useState} from "react";
import * as THREE from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {estimateSpeech,speechEnvelope,speechEnvelopeFramesPerSecond,timedMouth} from "@/lib/speech-motion";
import {createConversationMotion} from "@/lib/conversation-motion";
import type {SpeechCue} from "@/lib/types";

const poses="- aa aa O E RR E U O aa O I aa RR nn SS CH TH FF DD kk PP".split(" ");
type Props={
  variant?: "iman" | "lee";
  clip:React.RefObject<HTMLAudioElement|null>;audio:string;clipText:string;speechCues:SpeechCue[];
  pulse:React.RefObject<{at:number;cues:SpeechCue[]}>;speaking:boolean;busy:boolean;listening:boolean;
};
function release(root:THREE.Object3D){
  root.traverse(o=>{
    if(o instanceof THREE.Mesh){
      o.geometry.dispose();
      for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();
    }
  });
}
export default function Iman(props:Props){
  const host=useRef<HTMLDivElement>(null);
  const live=useRef(props);live.current=props;
  const [failed,setFailed]=useState(false);
  const fallback=useRef<SpeechCue[]>([]);
  const volume=useRef<Float32Array|null>(null);
  const scanned = props.variant === "lee";
  useEffect(()=>{
    volume.current=null;
    fallback.current=estimateSpeech(props.clipText);
    if(!props.audio||props.speechCues.length||!window.OfflineAudioContext)return;
    const ctl=new AbortController();
    // Use the actual audio to suppress estimated mouth movements in pauses.
    void fetch(props.audio,{signal:ctl.signal}).then(r=>r.arrayBuffer())
      .then(bytes=>new OfflineAudioContext(1,1,24000).decodeAudioData(bytes))
      .then(buffer=>{if(!ctl.signal.aborted)volume.current=speechEnvelope(buffer.getChannelData(0),buffer.sampleRate);})
      .catch(()=>{});
    return ()=>ctl.abort();
  },[props.audio,props.speechCues,props.clipText]);

  useEffect(()=>{
    const el=host.current!;
    let renderer:THREE.WebGLRenderer;
    try{renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});}
    catch{setFailed(true);return;}
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(31,1,.1,70);
    camera.position.set(scanned ? .58 : .32, scanned ? .65 : 1.22, scanned ? 14.2 : 9.25);
    camera.lookAt(0,scanned ? .62 : .8,0);
    scene.add(new THREE.HemisphereLight(0xfff6ed,0xffdfcb,scanned ? 1.12 : 1.24));
    for(const [x,y,z,color,power] of [[-4,5,4,0xffe2cc,2.45],[3,2,4,0xe0efff,1.18],[2,3,-3,0xffdda6,3]]){
      const light=new THREE.DirectionalLight(color,power);light.position.set(x,y,z);scene.add(light);
    }
    const resize=()=>{
      const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;
      renderer.setSize(w,h);camera.aspect=w/h;camera.fov=Math.max(31,17/camera.aspect);camera.updateProjectionMatrix();
    };
    const observer=new ResizeObserver(resize);observer.observe(el);resize();
    let dead=false,frame=0,previous=0,blinkAt=performance.now()+1800;
    const conversationMotion = createConversationMotion();
    let phraseEnergy = 0;
    const keys:{weights:number[];idx:number;name:string}[]=[];
    new GLTFLoader().load(scanned ? "/avatars/lee/lee.glb" : "/avatars/iman/iman.glb",g=>{
      if(dead){release(g.scene);return;}
      const head=g.scene.getObjectByName("Head");
      scene.add(g.scene);
      const bindRotation = head?.quaternion.clone();
      const parentRotation = head?.parent?.getWorldQuaternion(new THREE.Quaternion());
      const toParent = parentRotation?.clone().invert();
      const offset = new THREE.Quaternion();
      const angles = new THREE.Euler();
      g.scene.traverse(o=>{
        if(o instanceof THREE.Mesh && o.morphTargetDictionary && o.morphTargetInfluences){
          for(const [name,idx] of Object.entries(o.morphTargetDictionary))
            keys.push({weights:o.morphTargetInfluences,idx:Number(idx),name});
        }
      });
      el.appendChild(renderer.domElement);
      let pitch=0, yaw=0, roll=0;
      const draw=(now:number)=>{
        if(dead)return;
        frame=requestAnimationFrame(draw);
        if(now-previous<1000/50)return;
        const dt=Math.min(.075,(now-previous)/1000);previous=now;
        const p=live.current,a=p.clip.current,t=now/1000;
        const timed=p.speechCues.length>0;
        const track=p.audio?(timed?p.speechCues:fallback.current):p.pulse.current.cues;
        let ms=now-p.pulse.current.at,amount=1;
        if(p.audio){
          ms=(a?.currentTime??0)*1000;
          if(!a||a.paused||a.ended)amount=0;
          else if(!timed){
            const last=track.at(-1);
            const level=volume.current?.[Math.floor(a.currentTime*speechEnvelopeFramesPerSecond)];
            if(level!==undefined)amount=Math.min(1,level*2.9);
          if(last&&a.duration)ms*=(last[0]+last[1])/(1000*a.duration);
          }
        }
        const cue=p.speaking?track.find(c=>ms>=c[0]&&ms<c[0]+c[1]):undefined;
        const target=cue?"viseme_"+poses[cue[2]]:"";
        const following = cue && track.find(c => c[0] > cue[0] && c[0] <= cue[0] + cue[1] + 14);
        const progress = following ? THREE.MathUtils.smoothstep(ms, following[0]-32, following[0]) : 0;
        const nextShape = following ? "viseme_"+poses[following[2]] : "";
        const aperture = cue ? timedMouth(track, ms)[0] * amount : 0;
        phraseEnergy = THREE.MathUtils.damp(phraseEnergy, aperture, 5, dt);
        const gesture = conversationMotion(t, p.speaking ? "speaking" : p.busy ? "thinking"
          : p.listening ? "listening" : "idle", aperture > .38 && aperture - phraseEnergy > .16);
        if(now>blinkAt+200)blinkAt=now+2200+Math.random()*2800;
        const blink=Math.max(0,1-Math.abs(now-blinkAt-80)/80);
        for(const {weights,idx,name} of keys){
          const lip=name.startsWith("viseme_");
          const goal=lip?amount*((name===target?1-progress:0)+(name===nextShape?progress:0)):name.startsWith("eyeBlink")?blink:
            name==="browInnerUp"?(p.busy ? .30 : .08) + gesture.brow:
            name==="mouthSmile"?(!p.speaking&&!p.busy ? .28 : 0):0;
          weights[idx]+=(goal-weights[idx])*(1-Math.exp(-dt*(lip?43:name.startsWith("eyeBlink")?72:8)));
        }
        if(head && bindRotation && parentRotation && toParent){
          yaw=THREE.MathUtils.damp(yaw,gesture.yaw,17,dt);
          pitch=THREE.MathUtils.damp(pitch,gesture.pitch,17,dt);
          roll=THREE.MathUtils.damp(roll,gesture.roll,15,dt);
          offset.setFromEuler(angles.set(pitch,yaw,roll));
          head.quaternion.copy(toParent).multiply(offset).multiply(parentRotation).multiply(bindRotation);
        }
        renderer.render(scene,camera);
      };
      frame=requestAnimationFrame(draw);
    },undefined,()=>{if(!dead)setFailed(true);});
    return ()=>{dead=true;observer.disconnect();cancelAnimationFrame(frame);release(scene);renderer.dispose();renderer.domElement.remove();};
  },[scanned]);
  return <div ref={host} aria-label={scanned ? "Lee, 3D AI mentor" : "Iman, 3D AI mentor"} style={{position:"absolute",inset:0,
    background:failed ? `center / cover url(/avatars/${scanned ? "lee/lee" : "iman/iman"}.png)`
      : scanned ? "radial-gradient(circle at 39% 35%,#52657b,#1c2734)" : "radial-gradient(circle at 40% 37%,#79b1a7,#234846)"}}>
    {failed && <small>3D unavailable · Portrait mode</small>}
  </div>;
}
