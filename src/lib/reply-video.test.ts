/// <reference types="bun" />
import { expect, mock, test } from "bun:test";
import { startReplyPlayback } from "./reply-video";

class Media extends EventTarget {
  src = "";
  currentTime = 0;
  readyState = 0;
  play = mock(async () => {});
  pause = mock(() => {});
  load() {}
  hasAttribute() { return !!this.src; }
  removeAttribute() { this.src = ""; }
}

function reply(waitMs?: number, blockVideo = false) {
  const audio = new Media();
  const video = new Media();
  if (blockVideo) {
    video.readyState = 2;
    video.play.mockRejectedValueOnce(new DOMException("User gesture required", "NotAllowedError"));
  }
  const onPlaying = mock((_video: boolean) => {});
  const onEnded = mock(() => {});
  const onBlocked = mock(() => {});
  const onAudioFallback = mock(() => {});
  const playback = startReplyPlayback({
    audio: audio as unknown as HTMLAudioElement,
    audioUrl: "/reply.wav",
    video: { element: video as unknown as HTMLVideoElement, url: "/reply.mp4" },
    onPlaying, onEnded, onAudioFallback, onBlocked,
    onError: mock(() => {}),
  }, waitMs);
  return { audio, video, onPlaying, onEnded, onAudioFallback, onBlocked, playback };
}

test("only the video plays when the combined stream starts", () => {
  const { audio, video, onPlaying, onEnded, playback } = reply();
  try {
    expect(video.play).toHaveBeenCalledTimes(1);
    video.dispatchEvent(new Event("playing"));
    audio.dispatchEvent(new Event("playing"));
    expect(onPlaying.mock.calls).toEqual([[true]]);
    expect(audio.play).not.toHaveBeenCalled();
    video.dispatchEvent(new Event("ended"));
    expect(onEnded).toHaveBeenCalledTimes(1);
  } finally {
    playback.stop();
  }
});

test("a slow video is dropped before audio starts", async () => {
  const { audio, video, playback, onAudioFallback, onPlaying } = reply(1);
  try {
    await Bun.sleep(15);
    expect(onAudioFallback).toHaveBeenCalledTimes(1);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(video.src).toBe("");
    video.dispatchEvent(new Event("playing"));
    audio.dispatchEvent(new Event("playing"));
    expect(onPlaying.mock.calls).toEqual([[false]]);
  } finally {
    playback.stop();
  }
});

test("an interrupted video stream resumes on the original audio clock", () => {
  const { audio, video, playback, onEnded } = reply();
  try {
    video.dispatchEvent(new Event("playing"));
    video.currentTime = 1.25;
    video.dispatchEvent(new Event("error"));
    expect(video.pause).toHaveBeenCalledTimes(1);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(1.25);
    expect(onEnded).not.toHaveBeenCalled();
  } finally {
    playback.stop();
  }
});

test("the Play reply button can start a loaded video after autoplay is blocked", async () => {
  const { audio, video, onBlocked, onPlaying, playback } = reply(1, true);
  try {
    await Bun.sleep(15);
    expect(onBlocked).toHaveBeenCalledTimes(1);
    expect(audio.play).not.toHaveBeenCalled();
    playback.play();
    video.dispatchEvent(new Event("playing"));
    expect(onPlaying.mock.calls).toEqual([[true]]);
  } finally {
    playback.stop();
  }
});

test("stopping a reply cancels its pending audio fallback", async () => {
  const { audio, video, playback, onEnded } = reply(1);
  playback.stop();
  await Bun.sleep(15);
  video.dispatchEvent(new Event("ended"));
  expect(audio.play).not.toHaveBeenCalled();
  expect(onEnded).not.toHaveBeenCalled();
});
