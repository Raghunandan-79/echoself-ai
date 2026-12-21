import {Avatar3DViewer,inferAvatarExpression} from "@/components/Avatar3DViewer";
import {callPhoto} from "@/lib/call-avatar";
import type {AvatarProfile,SpeechCue} from "@/lib/types";

export default function CallPortrait({avatar,state,text,speechCues,pulse,audio,playing,failed}:{
  avatar:AvatarProfile;state:"SPEAKING"|"LISTENING"|"PROCESSING"|"IDLE";text?:string;
  speechCues:SpeechCue[];
  pulse:React.RefObject<{at:number;cues:SpeechCue[]}>;
  audio:string;playing:(on:boolean)=>void;failed:()=>void;
}){
  return <Avatar3DViewer compact avatarName={avatar.name} photoUrl={callPhoto(avatar)}
    landmarks={avatar.landmarks} state={state} expression={inferAvatarExpression(state,text)}
    speechCues={speechCues} devicePulse={pulse} audioUrl={audio||null} onSpeakingChange={playing} onPlaybackError={failed}/>;
}
