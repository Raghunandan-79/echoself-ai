import { avatarCommand } from "@/lib/avatar-command";
import { presets } from "@/lib/avatar-presets";
import { getLocalClone, listLocalClones } from "@/lib/local-voices";
import { synthesizeAvatarSpeechAndVideo } from "@/lib/avatar-speech";

const headers = {"Cache-Control":"private, no-store"};
export function GET() {
  return Response.json(listLocalClones().map(({voice_id,name})=>({id:voice_id,name})),{headers});
}
export async function POST(request:Request) {
  const input = await request.json().catch(()=>null);
  const preset = presets.find(p => p.id === input?.id);
  const clone = !preset && input?.authorized === true && typeof input.id === "string" &&
    input.id.startsWith("local_") && getLocalClone(input.id);
  if ((!preset && !clone) || typeof input.text !== "string" || !input.text.trim() || input.text.length > 2400)
    return new Response(null,{status:400});
  try {
    const result = await synthesizeAvatarSpeechAndVideo({
      avatar:preset ?? {id:"faculty", name:"AI project mentor", photoFileName:"",voiceId:input.id,
        personalityPrompt:"", speakingSpeed:1, approved:false,createdAt:""},
      text:input.text,renderVideo:false
    });
    if (result.ok && result.audioUrl) return Response.json({
      audioUrl:result.audioUrl, speechCues:result.speechCues,
      command:avatarCommand(input.text,result.audioUrl,result.speechCues)
    },{headers});
  } catch { /* client will fall back to the browser voice */ }
  return new Response(null,{status:503});
}
