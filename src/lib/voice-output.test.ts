/// <reference types="bun" />
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { playableWave } from "./avatar-speech";
import { speakOnDevice } from "./device-speech";

test("Windows output must contain audible PCM, even on successful process exit", () => {
  const dir = mkdtempSync(join(tmpdir(), "echo-wav-"));
  try {
    const file = join(dir, "sample.wav");
    expect(playableWave(file)).toBe(false);
    const wav = Buffer.alloc(144);
    wav.write("RIFF");
    wav.writeUInt32LE(136, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(22050, 24);
    wav.writeUInt32LE(44100, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(100, 40);
    writeFileSync(file, wav);
    expect(playableWave(file)).toBe(false);
    wav.writeInt16LE(-800, 62);
    writeFileSync(file, wav.subarray(0, 90));
    expect(playableWave(file)).toBe(false);
    writeFileSync(file, wav);
    expect(playableWave(file)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("device fallback prefers local speech, finishes once and stops on hang-up", () => {
  const fake = new EventTarget();
  const results: boolean[] = [];
  let cancelled = 0;
  let current!: SpeechSynthesisUtterance;
  const engine = Object.assign(fake, {
    getVoices: () => [
      { name: "David Remote", localService: false, lang: "en-US" },
      { name: "Zira", localService: true, lang: "en-US" },
      { name: "David", localService: true, lang: "en-US" },
    ],
    speak: (value: SpeechSynthesisUtterance) => { current = value; },
    cancel: () => { cancelled++; },
    resume: () => {},
  });
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  const constructor = Object.getOwnPropertyDescriptor(globalThis, "SpeechSynthesisUtterance");
  class FakeUtterance { constructor(public text: string) {} }
  try {
    Object.assign(globalThis, { window: { speechSynthesis: engine, SpeechSynthesisUtterance: FakeUtterance, setTimeout, clearTimeout }, SpeechSynthesisUtterance: FakeUtterance });
    speakOnDevice("Hello", "Kabir", failed => results.push(failed));
    expect(current.voice?.name).toBe("David");
    current.onend?.({} as SpeechSynthesisEvent);
    expect(results).toEqual([false]);
    const stop = speakOnDevice("Hi", "Meera", failed => results.push(failed));
    expect(current.voice?.name).toBe("Zira");
    stop();
    current.onerror?.({} as SpeechSynthesisErrorEvent);
    expect(results).toEqual([false]);
    expect(cancelled).toBe(1);
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
    if (constructor) Object.defineProperty(globalThis, "SpeechSynthesisUtterance", constructor);
    else Reflect.deleteProperty(globalThis, "SpeechSynthesisUtterance");
  }
});
