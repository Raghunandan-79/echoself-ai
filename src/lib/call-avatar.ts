import type {AvatarLandmarks, AvatarProfile} from "./types";
import {portraitUrl} from "./avatar-presets";

export type CloneOption={id:string;name:string};
export function isCloneId(id:unknown):id is `local_${string}`{
  return typeof id==="string" && /^local_[a-f0-9]{12}$/.test(id);
}
export function callVoice(avatarVoice:string,mentorVoice:string,timed:boolean){
  if(isCloneId(avatarVoice))return avatarVoice;
  if(isCloneId(mentorVoice))return mentorVoice;
  return timed && (avatarVoice==="preset_meera" || avatarVoice==="preset_kabir") ? avatarVoice : "";
}

export type CustomAvatar = AvatarProfile & {
  id: `custom_${string}`;
  portrait: string;
  fallbackVoice?: "preset_meera" | "preset_kabir";
  voiceId: "preset_meera" | "preset_kabir" | `local_${string}`;
};
export function callPhoto(a:AvatarProfile){
  return "portrait" in a && typeof a.portrait==="string" && a.portrait.startsWith("data:image/jpeg;base64,")
    ? a.portrait : portraitUrl(a);
}
export function loadPortraits(key:string):CustomAvatar[]{
  try {
    const items=JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(items) ? items.filter(a=>typeof a?.id==="string" && a.id.startsWith("custom_") &&
      typeof a.name==="string" && typeof a.portrait==="string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(a.portrait) &&
      (["preset_meera","preset_kabir"].includes(a.voiceId) || isCloneId(a.voiceId)) && a.landmarks?.width>0 && a.landmarks?.height>0) : [];
  } catch {return [];}
}
export type Point=[number,number];
export function alignFace(width:number,height:number,points:Point[]):AvatarLandmarks|null{
  if(points.length!==4) return null;
  const [rightEye,leftEye,mouthRight,mouthLeft]=points;
  const span=leftEye[0]-rightEye[0], lips=mouthLeft[0]-mouthRight[0];
  const x=(leftEye[0]+rightEye[0])/2, y=(leftEye[1]+rightEye[1])/2;
  const mx=(mouthRight[0]+mouthLeft[0])/2, my=(mouthRight[1]+mouthLeft[1])/2;
  const drop=my-y;
  if(span<width*.08 || lips<span*.2 || lips>span*1.4 || drop<span*.4 || drop>span*2 ||
    Math.abs(mx-x)>span*.46 || Math.abs(leftEye[1]-rightEye[1])>span*.3 ||
    Math.abs(mouthLeft[1]-mouthRight[1])>lips*.35) return null;
  const bbox=[x-span*1.2,y-drop*1.25,span*2.4,drop*3];
  return {width,height,bbox,faceBox:bbox,rightEye,leftEye,mouthRight,mouthLeft,nose:[(x+mx)/2,y+drop*.56]};
}
