/// <reference types="bun" />
import { expect, test } from "bun:test";
import { cameraIssue, openVisionCamera } from "./vision-camera";

function webcam() {
  const track = { readyState: "live", stopCalls: 0, stop() { this.stopCalls++; } };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  return { stream, track };
}

test("a permission prompt granted after leaving releases the camera immediately", async () => {
  const { stream, track } = webcam();
  const request = new AbortController();
  const devices = { getUserMedia: async () => { request.abort(); return stream; } } as unknown as MediaDevices;
  expect(await openVisionCamera(devices, request.signal)).toBeNull();
  expect(track.stopCalls).toBe(1);
});

test("the camera retries an unsupported video constraint without requesting the microphone", async () => {
  const { stream } = webcam();
  const calls: MediaStreamConstraints[] = [];
  const devices = { getUserMedia: async (options: MediaStreamConstraints) => {
    calls.push(options);
    if (calls.length === 1) throw new DOMException("", "OverconstrainedError");
    return stream;
  } } as unknown as MediaDevices;
  expect(await openVisionCamera(devices, new AbortController().signal)).toBe(stream);
  expect(calls[0].audio).toBe(false);
  expect(calls[1]).toEqual({ video: true, audio: false });
  expect(cameraIssue(new DOMException("", "NotAllowedError"))).toContain("site settings");
});

test("a camera startup retry preserves the selected webcam", async () => {
  const { stream } = webcam();
  const calls: MediaStreamConstraints[] = [];
  const devices = { getUserMedia: async (options: MediaStreamConstraints) => {
    calls.push(options);
    if (calls.length === 1) throw new DOMException("", "NotReadableError");
    return stream;
  } } as unknown as MediaDevices;
  expect(await openVisionCamera(devices, new AbortController().signal, "webcam")).toBe(stream);
  expect(calls[1]).toEqual({ video: { deviceId: { exact: "webcam" } }, audio: false });
});

test("failure on an OBS-only system gives virtual-camera instructions", () => {
  const cameras = [{ deviceId: "obs", label: "OBS Virtual Camera" }] as MediaDeviceInfo[];
  expect(cameraIssue(new DOMException("", "NotReadableError"), { cameras })).toContain("Start Virtual Camera in OBS");
});
