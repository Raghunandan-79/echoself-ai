import type { SpeechCue } from "./types";

// Windows English viseme index -> aperture, lateral stretch, visible teeth.
// Negative stretch rounds the lips. M/B/P and silence close them completely.
const shapes: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0], [.68, .16, .42], [.92, .06, .36], [.69, -.55, .2],
  [.46, .36, .54], [.37, -.15, .34], [.28, .86, .78], [.25, -.95, .05],
  [.47, -.8, .13], [.72, -.32, .23], [.49, -.36, .35], [.74, .35, .45],
  [.38, .03, .28], [.31, -.35, .28], [.34, .27, .63], [.13, .67, .95],
  [.19, -.43, .71], [.18, .28, .75], [.11, .26, 1], [.19, .37, .68],
  [.36, .06, .32], [0, -.08, 0],
];

function lastCueAt(cues: SpeechCue[], ms: number) {
  let lo = 0, hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid][0] <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export function timedMouth(cues: SpeechCue[], ms: number) {
  const lo = lastCueAt(cues, ms) + 1;
  if (!lo) return shapes[0];
  const [start, duration, id] = cues[lo - 1];
  const next = cues[lo];
  const end = Math.min(start + duration, next?.[0] ?? Infinity);
  if (ms >= end) return shapes[0];
  const a = shapes[id] ?? shapes[0];
  // Anticipate the next sound while preserving a distinct closed interval.
  const windowMs = Math.min(id === 21 || id === 0 ? 14 : 45, duration * .42);
  if (ms <= end - windowMs) return a;
  const b = next && next[0] - end < 22 ? shapes[next[2]] ?? shapes[0] : shapes[0];
  const u = 1 - (end - ms) / windowMs;
  const t = u * u * (3 - 2 * u);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] as const;
}

const kabirPoseAperture: Record<number, number> = {
  1: .15, 2: .47, 3: .52, 4: .14, 5: .22, 6: .34, 7: .66, 8: .91,
  10: .44, 13: .73, 14: .28, 19: .28, 20: .58, 22: .18, 23: .21,
};

const kabirVisemeFrames = [0, 20, 8, 7, 10, 19, 6, 14, 2, 7, 2, 13, 19, 14, 22, 5, 23, 22, 4, 5, 19, 21];

// Gap in source pixels and width relative to neutral, exported from the
// Blender rig. The smaller atlas banks use the same shape at reduced weight.
const kabirRig: Record<number, readonly [number, number]> = {
  1: [8, .94], 2: [23, .70], 3: [21, 1], 4: [7, .88], 5: [11, .96],
  6: [16, 1.02], 7: [29, .77], 8: [33, .93], 10: [19, .93], 13: [29, .96],
  14: [12, .57], 19: [13, .92], 20: [24, .94], 21: [0, .91], 22: [15, .92], 23: [13, .71],
};

function rigFor(frame: number) {
  const [gap, width] = kabirRig[frame % 32] ?? [0, 1];
  const level = [1, .42, .70][Math.floor(frame / 32)] ?? 1;
  return [gap * level, 1 + (width - 1) * level] as const;
}

export function kabirMouthTransition(cues: SpeechCue[] | undefined, ms: number, fallback: number) {
  if (!cues?.length || !Number.isFinite(ms)) {
    return { from: fallback, to: fallback, weight: 0 };
  }
  const index = lastCueAt(cues, ms);
  const current = cues[index];
  const next = cues[index + 1];
  const frameFor = (cue?: SpeechCue) => kabirVisemeFrames[cue?.[2] ?? 0] ?? 0;
  const active = current && ms < current[0] + current[1];
  const from = active ? frameFor(current) : 0;
  const end = active ? Math.min(current[0] + current[1], next?.[0] ?? Infinity) : next?.[0] ?? Infinity;
  const nextSound = next && next[0] <= end + 12 ? frameFor(next) : 0;
  // Reach a consonant closure by the cue boundary, then hold it until the
  // next sound starts to form. Long gaps retain the neutral mouth.
  const limit = from === 21 ? 14 : nextSound === 21 ? 31 : 42;
  const window = Math.min(limit, active ? current[1] * .48 : Math.max(0, end - (current ? current[0] + current[1] : 0)));
  if (from === nextSound || !window || ms <= end - window) return { from, to: from, weight: 0 };
  const t = Math.max(0, Math.min(1, 1 - (end - ms) / window));
  return { from, to: nextSound, weight: t * t * (3 - 2 * t) };
}

export function kabirMouthMorph(from: number, to: number, weight: number) {
  const a = rigFor(from);
  const b = rigFor(to);
  const gap = a[0] + (b[0] - a[0]) * weight;
  const width = a[1] + (b[1] - a[1]) * weight;
  // Use the opening surface whenever the other shape is completely closed.
  // Warping the open shape down keeps teeth and the lip edge registered.
  const frame = a[0] === 0 && b[0] > 0 && weight > 0 ? to
    : b[0] === 0 && a[0] > 0 && weight < 1 ? from
    : weight >= .5 ? to : from;
  const source = rigFor(frame);
  return { frame, gap, width, sourceGap: source[0], sourceWidth: source[1] };
}

export function kabirSpeechFrame(cues: SpeechCue[] | undefined, ms: number, open: number, spread: number, teeth: number) {
  const cue = cues?.[lastCueAt(cues, ms)];
  const timedPose = cue && ms < cue[0] + cue[1] ? kabirVisemeFrames[cue[2]] : undefined;
  const pose = timedPose ?? speechPose("kabir", open, spread, teeth);
  const aperture = kabirPoseAperture[pose];
  if (aperture === undefined) return pose; // Silence and M/B/P stay fully closed.
  const opening = open / aperture;
  return pose + (opening < .54 ? 32 : opening < .82 ? 64 : 0);
}

// For live streams and voices without timing metadata, measure actual audio.
// A time-domain gate prevents FFT smoothing from keeping the lips open.
export function acousticMouth(samples: Float32Array, spectrum: Uint8Array, sampleRate: number) {
  let power = 0;
  for (const x of samples) power += x * x;
  const rms = Math.sqrt(power / samples.length);
  if (rms < .006) return shapes[0];
  const bin = sampleRate / (2 * spectrum.length);
  const band = (from: number, to: number) => {
    const first = Math.ceil(from / bin);
    const last = Math.min(spectrum.length, Math.ceil(to / bin));
    let sum = 0;
    for (let i = first; i < last; i++) sum += spectrum[i] ** 2;
    return Math.sqrt(sum / Math.max(1, last - first));
  };
  const low = band(90, 900);
  const mid = band(900, 3000);
  const high = band(3000, 8200);
  const hiss = Math.max(0, Math.min(1, (high - low) / 65));
  const open = Math.min(.86, Math.log1p((rms - .006) * 28) / 2.1) * (1 - .75 * hiss);
  const spread = Math.max(-.75, Math.min(.8, (mid - low * .68) / 96 + hiss * .48));
  return [open, spread, .44 + hiss * .5] as const;
}

export const easeTime = (seconds: number, tau: number) => 1 - Math.exp(-seconds / tau);

export const speechFramesPerSecond = 25;

export const speechEnvelopeFramesPerSecond = 50;

export function speechEnvelope(samples: Float32Array, sampleRate: number) {
  const frameSize = Math.max(1, Math.round(sampleRate / speechEnvelopeFramesPerSecond));
  const frames = new Float32Array(Math.ceil(samples.length / frameSize));
  for (let frame = 0; frame < frames.length; frame++) {
    const start = frame * frameSize;
    const end = Math.min(samples.length, start + frameSize);
    let power = 0;
    for (let i = start; i < end; i++) power += samples[i] * samples[i];
    const rms = Math.sqrt(power / (end - start));
    frames[frame] = rms < .004 ? 0 : Math.min(.86, Math.log1p((rms - .004) * 28) / 2.1);
  }
  return frames;
}

export function audibleMediaTime(mediaTime: number, rate: number, context?: Pick<AudioContext, "state" | "baseLatency" | "outputLatency">) {
  if (context?.state !== "running") return mediaTime;
  const latency = (context.baseLatency || 0) + (context.outputLatency || 0);
  // These values report seconds of wall time. Convert them to media time.
  return mediaTime - Math.min(.25, Math.max(0, latency)) * rate;
}

// Browser speech gives word boundaries instead of PCM. Estimate the sounds
// between boundaries and reset the estimate as each real word begins.
export function estimateSpeech(text: string): SpeechCue[] {
  const cues: SpeechCue[] = [];
  let ms = 0;
  for (const token of text.toLowerCase().match(/sh|ch|th|ee|oo|ou|[a-z]|[.,!?;: ]/g) ?? []) {
    const id = /^[bmp]$/.test(token) ? 21 : /^[fv]$/.test(token) ? 18
      : /^(oo|u|w)$/.test(token) ? 7 : /^(ou|o)$/.test(token) ? 8
      : /^(ee|i|y)$/.test(token) ? 6 : token === "a" ? 2 : token === "e" ? 4
      : /^(ch|sh)$/.test(token) ? 16 : /^[sz]$/.test(token) ? 15
      : /^[.,!?;: ]$/.test(token) ? 0 : 19;
    const duration = !id ? (token === " " ? 28 : 190) : id < 12 ? 94 : id === 21 ? 63 : 45;
    cues.push([ms, duration, id]);
    ms += duration;
  }
  return cues;
}

// Select a single exposure after smoothing the articulation controls.
// The first eight poses are shared. Later indices refer to each portrait's bank.
export function speechPose(companion: string, open: number, spread: number, teeth: number) {
  if (open < .045) return 0;
  const meera = companion === "meera";
  if (spread < -.21 && teeth < .63) {
    if (open < .33) return meera ? 12 : 14;
    return open < .56 ? 2 : 7;
  }
  if (teeth > .63 || spread > .42) {
    if (open < .15) return 4;
    return open < .25 ? 5 : open < .39 ? 6 : 3;
  }
  if (open < .19) return 1;
  if (open < .34) return meera ? 14 : 19;
  if (open < .49) return meera ? 16 : 10;
  if (open < .64) return meera ? 21 : 20;
  if (open < .79) return meera ? 28 : 13;
  return meera ? 17 : 8;
}

export function validSpeechSheet(width: number, height: number, count: number) {
  return Number.isInteger(count) && count > 0 && count <= 500 &&
    width === 16 * 256 && height === Math.ceil(count / 16) * 128;
}

// Re-anchor on real word boundaries and learn the pace of this particular voice.
// Keep punctuation pauses out of the pace estimate and bound work on long turns.
export function createSpeechClock(text:string,rate:number){
  let scale=1/Math.max(.5,Math.min(2,rate));
  let previous=-1,previousAt=0;
  return (offset:number,at:number)=>{
    if(previous>=0 && offset>previous){
      const spoken=text.slice(previous,offset);
      const last=estimateSpeech(spoken).at(-1);
      const elapsed=at-previousAt;
      if(last && elapsed>65 && elapsed<1200 && !/[.,!?;:]/.test(spoken)){
        const measured=elapsed/(last[0]+last[1]);
        scale=scale*.65+.35*Math.min(1.6,Math.max(.6,measured));
      }
    }
    previous=offset;previousAt=at;
    // If the browser has no word events, keep the entire initial timeline.
    const cues:SpeechCue[]=estimateSpeech(text.slice(offset,offset?offset+140:undefined))
      .map(([start,duration,id])=>[start*scale,duration*scale,id]);
    return {at,cues};
  };
}
