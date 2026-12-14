/** Speak locally without sending a conversation to an additional voice service. */
export function speakOnDevice(
  text: string, name: string, done: (failed: boolean) => void,
  onWord?: (remaining: string) => void,
) {
  const engine = window.speechSynthesis;
  let ended = false;
  let timeout: number;
  let utterance: SpeechSynthesisUtterance | undefined;

  function finish(failed: boolean, cancelled = false) {
    if (ended) return;
    ended = true;
    window.clearTimeout(timeout);
    engine?.removeEventListener("voiceschanged", launch);
    if (utterance && (cancelled || failed)) engine.cancel();
    if (!cancelled) done(failed);
  }
  function launch() {
    if (ended || utterance) return;
    const voices = engine.getVoices().filter(v => v.localService && /^en[-_]/i.test(v.lang));
    if (!voices.length) return;
    const preferred = name === "Kabir" ? /david|mark|daniel|ravi|alex/i : /zira|hazel|samantha|heera/i;
    const voice = voices.find(v => preferred.test(v.name)) ?? voices.find(v => v.default) ?? voices[0];
    window.clearTimeout(timeout);
    const u = new SpeechSynthesisUtterance(text);
    utterance = u;
    u.lang = voice.lang;
    u.voice = voice;
    u.onboundary = e => {
      if (!ended && e.name === "word") onWord?.(text.slice(e.charIndex));
    };
    u.onstart = () => {
      if (ended) return;
      onWord?.(text);
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => finish(true), Math.max(15000, text.length * 180));
    };
    u.onend = () => finish(false);
    u.onerror = () => finish(true);
    timeout = window.setTimeout(() => finish(true), 4000);
    try { engine.resume(); engine.speak(u); } catch { finish(true); }
  }
  if (!engine || !window.SpeechSynthesisUtterance) {
    queueMicrotask(() => finish(true));
  } else {
    timeout = window.setTimeout(() => finish(true), 1600);
    engine.addEventListener("voiceschanged", launch);
    launch();
  }
  return () => finish(false, true);
}
