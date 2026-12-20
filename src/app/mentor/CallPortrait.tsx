import {Avatar3DViewer,inferAvatarExpression} from "@/components/Avatar3DViewer";
import {portraitUrl} from "@/lib/avatar-presets";
import type {AvatarProfile,SpeechCue} from "@/lib/types";

export default function CallPortrait({avatar,state,text,pulse,audio,playing,failed}:{
  avatar:AvatarProfile;state:"SPEAKING"|"LISTENING"|"PROCESSING"|"IDLE";text?:string;
  pulse:React.RefObject<{at:number;cues:SpeechCue[]}>;
  audio:string;playing:(on:boolean)=>void;failed:()=>void;
}){
  return <Avatar3DViewer compact avatarName={avatar.name} photoUrl={portraitUrl(avatar)}
    landmarks={avatar.landmarks} state={state} expression={inferAvatarExpression(state,text)}
    devicePulse={pulse} audioUrl={audio||null} onSpeakingChange={playing} onPlaybackError={failed}/>;
}
