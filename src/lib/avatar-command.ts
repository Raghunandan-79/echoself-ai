import type { SpeechCue } from "./types";

// Windows English speech events, in SAPI order. Preserve the original index for web clients.
const poses = ["silence","AA","AA","OH","EE","IH","EE","OU","OH","AA","OH",
  "IH","AA","WQ","L","SS","SH","TH","FV","TD","KG","MBP"];

export function avatarCommand(text:string, audio_reference:string, cues:SpeechCue[] = []) {
  const concerned = /\b(sorry|difficult|overwhelming|unsafe|struggling)\b/i.test(text);
  const emotion = concerned ? "concerned" : text.includes("?") ? "curious" :
    /\b(great|excellent|well done|nice work)\b/i.test(text) ? "happy" : "neutral";
  const gesture = emotion === "curious" ? "open_hand" : emotion === "neutral" ? "small_hand_movement" : "head_nod";
  return {text, emotion, gesture, gaze:"camera", animation_state:"speaking", audio_reference,
    visemes:cues.map(([startMs,durationMs,id])=>({startMs,durationMs,id,shape:poses[id] ?? "silence"}))};
}
