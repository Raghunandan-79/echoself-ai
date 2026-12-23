import { useRef, useState } from "react";
import { presets } from "@/lib/avatar-presets";
import type { SpeechCue } from "@/lib/types";
import CallPortrait from "./CallPortrait";

export default function KabirPreview() {
  const kabir = presets.find(avatar => avatar.id === "preset_kabir");
  const [open, setOpen] = useState(false);
  const [audio, setAudio] = useState("");
  const [cues, setCues] = useState<SpeechCue[]>([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(false);
  const pulse = useRef<{ at: number; cues: SpeechCue[] }>({ at: 0, cues: [] });
  const generation = useRef(0);

  async function play() {
    const request = ++generation.current;
    setLoading(true);
    setListening(false);
    setError(false);
    try {
      const response = await fetch("/avatars/kabir-sample-cues.json");
      if (!response.ok) throw new Error("Preview timing unavailable");
      const timing: SpeechCue[] = await response.json();
      if (generation.current !== request) return;
      setCues(timing);
      setAudio("/avatars/kabir-sample.wav");
    } catch {
      if (generation.current === request) setError(true);
    } finally {
      if (generation.current === request) setLoading(false);
    }
  }

  function stop() {
    generation.current++;
    setAudio("");
    setLoading(false);
  }

  if (!kabir) return null;
  return <details onToggle={event => {
    setOpen(event.currentTarget.open);
    if (!event.currentTarget.open) {
      stop();
      setListening(false);
    }
  }}>
    <summary>Preview Kabir speaking</summary>
    {open && <>
      <div style={{position:"relative",width:"min(100%, 32dvh)",aspectRatio:"1",
        margin:"10px auto",borderRadius:14,overflow:"hidden"}}>
        <CallPortrait avatar={kabir} state={audio ? "SPEAKING" : listening ? "LISTENING" : "IDLE"} speechCues={cues}
          pulse={pulse} audio={audio} playing={playing => { if (!playing) stop(); }}
          failed={() => { stop(); setError(true); }}/>
      </div>
      <button type="button" disabled={loading} onClick={audio ? stop : play}>
        {loading ? "Loading preview…" : audio ? "Stop sample" : "Play sample"}
      </button>
      <button type="button" disabled={loading || !!audio} aria-pressed={listening}
        onClick={() => setListening(value => !value)}>Show listening</button>
      {error && <p role="status">The preview audio could not play.</p>}
    </>}
  </details>;
}
