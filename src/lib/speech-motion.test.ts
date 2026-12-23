/// <reference types="bun" />
import { expect, test } from "bun:test";
import { acousticMouth, audibleMediaTime, easeTime, estimateSpeech, kabirMouthMorph, kabirMouthTransition, kabirSpeechFrame, speechEnvelope, speechFramesPerSecond, speechPose, timedMouth, validSpeechSheet } from "./speech-motion";
import type { SpeechCue } from "./types";

const cues: SpeechCue[] = [[30, 70, 21], [100, 180, 2], [280, 90, 21], [370, 120, 7], [490, 100, 6]];

test("Kabir shows a sealed lip pose immediately at M, B and P cues", () => {
  expect(kabirSpeechFrame(cues, 279, .71, .16, .4)).toBe(72);
  expect(kabirSpeechFrame(cues, 280, .71, .16, .4)).toBe(21);
  expect(kabirSpeechFrame(cues, 400, .25, -.92, .05)).toBe(14);
  expect(kabirSpeechFrame([[0, 80, 0]], 40, .42, .12, .4)).toBe(0);
  expect(kabirSpeechFrame([[0, 80, 17]], 40, .18, .28, .75)).toBe(22);
});

test("Kabir closes gradually before a plosive and stays sealed at the cue boundary", () => {
  const before = kabirMouthTransition(cues, 265, 8);
  const near = kabirMouthTransition(cues, 275, 8);
  const boundary = kabirMouthTransition(cues, 280, 8);
  expect(before).toMatchObject({ from: 8, to: 21 });
  expect(near.weight).toBeGreaterThan(before.weight);
  expect(kabirMouthMorph(before.from, before.to, before.weight).gap).toBeGreaterThan(0);
  expect(kabirMouthMorph(near.from, near.to, near.weight).gap).toBeLessThan(4);
  expect(kabirMouthMorph(boundary.from, boundary.to, boundary.weight)).toMatchObject({ frame: 21, gap: 0 });
});

test("decoded audio drives fallback poses on its own clock and rests during pauses", () => {
  const pcm = new Float32Array(1600);
  for (let i = 320; i < 960; i++) pcm[i] = Math.sin(i * .2) * .22;
  const envelope = speechEnvelope(pcm, 16000);
  expect(envelope.length).toBe(5);
  expect(envelope[0]).toBe(0);
  expect(envelope[1]).toBeGreaterThan(.5);
  expect(envelope[2]).toBeGreaterThan(.5);
  expect(envelope[3]).toBe(0);
  expect(envelope[4]).toBe(0);
});

test("neural frame and viseme clocks account for the device's audio delay", () => {
  const context = { state: "running", baseLatency: .01, outputLatency: .07 } as const;
  const time = audibleMediaTime(.27, 1, context);
  expect(time).toBeCloseTo(.19);
  expect(Math.floor(time * speechFramesPerSecond)).toBe(4);
  expect(timedMouth(cues, audibleMediaTime(.12, 1, context) * 1000)[0]).toBe(0);
  expect(audibleMediaTime(.03, 1, context)).toBeLessThan(0);
  expect(audibleMediaTime(.27, 2, context)).toBeCloseTo(.11);
  expect(audibleMediaTime(.27, 1)).toBe(.27);
  expect(audibleMediaTime(.27, 1, { ...context, state: "suspended" })).toBe(.27);
});

test("browser speech has multiple poses per word, with lip closures and pauses", () => {
  const word = estimateSpeech("boom!");
  expect(word.map(cue => cue[2])).toEqual([21, 7, 21, 0]);
  expect(timedMouth(word, 25)[0]).toBe(0);
  expect(timedMouth(word, 92)[1]).toBeLessThan(0);
  expect(timedMouth(word, 180)[0]).toBe(0);
  expect(timedMouth(word, 270)[0]).toBe(0);
});

test("fallback uses one distinct tile per pose and the original portrait for closures", () => {
  for (const name of ["kabir", "meera"]) {
    const poses = Array.from({length: 22}, (_, id) => speechPose(name, ...timedMouth([[0, 100, id]], 10)));
    expect(poses.every(p => Number.isInteger(p) && p >= 0 && p < 32)).toBe(true);
    expect(poses[0]).toBe(0);
    expect(poses[21]).toBe(0);
    expect(new Set([poses[2], poses[6], poses[7]]).size).toBe(3);
  }
});

test("rejects legacy low-resolution and incomplete mouth sheets", () => {
  expect(validSpeechSheet(1536, 256, 58)).toBe(false);
  expect(validSpeechSheet(3072, 512, 58)).toBe(false);
  expect(validSpeechSheet(4096, 384, 58)).toBe(false);
  expect(validSpeechSheet(4096, 512, 58)).toBe(true);
  expect(validSpeechSheet(4096, 4096, 500)).toBe(true);
});

test("silence and M/B/P close completely, including on replay", () => {
  for (const ms of [0, 42, 66, 280, 321, 590, 900, 65]) expect(timedMouth(cues, ms)[0]).toBe(0);
  expect(timedMouth([[10, 40, 2], [140, 90, 1]], 80)[0]).toBe(0);
});

test("wide, rounded and spread vowels have different shapes", () => {
  expect(timedMouth(cues, 120)[0]).toBeGreaterThan(.8);
  expect(timedMouth(cues, 400)[1]).toBeLessThan(-.5);
  expect(timedMouth(cues, 505)[1]).toBeGreaterThan(.5);
  expect(timedMouth(cues, 270)[0]).toBeLessThan(timedMouth(cues, 240)[0]);
});

test("analyser fallback gates silence even with a stale spectrum", () => {
  const samples = new Float32Array(512);
  const bins = new Uint8Array(256).fill(150);
  expect(acousticMouth(samples, bins, 48000)[0]).toBe(0);
  samples.forEach((_, i) => samples[i] = Math.sin(i * .06) * .16);
  expect(acousticMouth(samples, bins, 48000)[0]).toBeGreaterThan(.4);
  bins.fill(0).fill(220, 36, 80);
  expect(acousticMouth(samples, bins, 48000)[0]).toBeLessThan(.25);
});

test("face smoothing follows elapsed time at different refresh rates", () => {
  for (const fps of [24, 30, 60, 120]) {
    let value = 0;
    for (let i = 0; i < fps / 2; i++) value += (1 - value) * easeTime(1 / fps, .16);
    expect(value).toBeCloseTo(1 - Math.exp(-.5 / .16), 6);
  }
});

import {createSpeechClock} from "./speech-motion";
test("device mouth cues resync to measured pace and preserve closures",()=>{
  const clock=createSpeechClock("boom boom boom",1);
  const first=clock(0,100);
  const next=clock(5,480);
  expect(next.at).toBe(480);
  expect(next.cues[0][1]).toBeGreaterThan(first.cues[0][1]);
  expect(timedMouth(next.cues,15)[0]).toBe(0);
  expect(timedMouth(next.cues,115)[1]).toBeLessThan(0);
});
test("punctuation pauses do not slow subsequent speech",()=>{
  const clock=createSpeechClock("go. go",1);
  clock(0,0);
  expect(clock(4,900).cues).toEqual(estimateSpeech("go"));
});
