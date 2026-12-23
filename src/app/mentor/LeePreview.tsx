import { useRef, useState } from "react";
import type { SpeechCue } from "@/lib/types";
import Iman from "./Iman";

export default function LeePreview() {
  const [open, setOpen] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [cues, setCues] = useState<SpeechCue[]>([]);
  const audio = useRef<HTMLAudioElement>(null);
  const pulse = useRef({at:0,cues:[] as SpeechCue[]});
  const src = "/avatars/kabir-sample.wav";

  async function play() {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) {
      player.pause();
      return;
    }
    if (!cues.length) {
      try {
        const response = await fetch("/avatars/kabir-sample-cues.json");
        if (response.ok) setCues(await response.json());
      } catch { /* The preview renderer can estimate cues from the sample line. */ }
    }
    if (audio.current !== player) return;
    await player.play().catch(() => setSpeaking(false));
  }

  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Preview Lee speaking</summary>
    {open && <>
      <div style={{position:"relative",width:"min(100%,32dvh)",aspectRatio:"1",margin:"10px auto",
        borderRadius:14,overflow:"hidden"}}>
        <Iman variant="lee" clip={audio} audio={src}
          clipText="Before we pick a project, tell me what problem you want to solve and who runs into it."
          speechCues={cues} pulse={pulse} speaking={speaking} busy={false} listening={!speaking}/>
      </div>
      <audio ref={audio} src={src} preload="metadata"
        onPlaying={()=>setSpeaking(true)} onPause={()=>setSpeaking(false)} onEnded={()=>setSpeaking(false)}/>
      <button type="button" onClick={()=>void play()}>{speaking?"Pause sample":"Play sample"}</button>
      <p><a href="/avatars/lee/credits.txt">Scan credits and license</a></p>
    </>}
  </details>;
}
