import { getLocalClone, listLocalClones } from "@/lib/local-voices";
import { synthesizeAvatarSpeechAndVideo } from "@/lib/avatar-speech";

const headers = {"Cache-Control":"private, no-store"};
export function GET() {
  return Response.json(listLocalClones().map(({voice_id,name})=>({id:voice_id,name})),{headers});
}
export async function POST(request:Request) {
  const input = await request.json().catch(()=>null);
  if (input?.authorized !== true || typeof input.id !== "string" || !input.id.startsWith("local_") ||
    !getLocalClone(input.id) || typeof input.text !== "string" || !input.text.trim() || input.text.length > 2400)
    return new Response(null,{status:400});
  try {
    const result = await synthesizeAvatarSpeechAndVideo({
      avatar:{id:"faculty", name:"AI project mentor", photoFileName:"",voiceId:input.id,
        personalityPrompt:"", speakingSpeed:1, approved:false,createdAt:""},
      text:input.text,renderVideo:false
    });
    if (result.ok && result.audioUrl) return Response.json({audioUrl:result.audioUrl},{headers});
  } catch { /* client will fall back to the browser voice */ }
  return new Response(null,{status:503});
}
