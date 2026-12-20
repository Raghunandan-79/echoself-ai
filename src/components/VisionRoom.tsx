"use client";

import Link from "next/link";
import { ArrowLeft, AudioLines, Check, Mic, MicOff, PhoneOff, RotateCcw, Video, VideoOff, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Avatar3DViewer, inferAvatarExpression } from "./Avatar3DViewer";
import { portraitUrl } from "@/lib/avatar-presets";
import { speakOnDevice } from "@/lib/device-speech";
import { listVisionCameras } from "@/lib/vision-camera";
import type { AvatarProfile, SpeechCue } from "@/lib/types";
import styles from "./VisionRoom.module.css";

interface RoomProps {
  avatar?: AvatarProfile;
  camera: RefObject<HTMLVideoElement | null>;
  cameraOn: boolean;
  cameraStarting: boolean;
  cameraError: string;
  toggleCamera: (cameraId: string) => void;
  turn: { reply: string; user: string };
  avatars: AvatarProfile[];
  selectAvatar: (id: string) => void;
  active: boolean;
  connecting: boolean;
  muted: boolean;
  toggleMute: () => void;
  level: number;
  error: string;
  state: Parameters<typeof inferAvatarExpression>[0];
  status: string;
  audio: string;
  speechCues?: SpeechCue[];
  devicePulse?: RefObject<{ at: number; cues: SpeechCue[] }>;
  cloudVoice: boolean;
  setCloudVoice: (enabled: boolean) => void;
  replay: () => void;
  start: (enableCamera: boolean, cameraId: string) => void;
  stop: () => void;
  finish: (failed: boolean) => void;
}

function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <time>{String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}</time>;
}

function VoiceTest({ avatar, cloud, disabled }: { avatar: AvatarProfile; cloud: boolean; disabled: boolean }) {
  const [note, setNote] = useState("");
  const [testing, setTesting] = useState(false);
  const cancel = useRef<() => void>(() => {});
  useEffect(() => () => cancel.current(), []);
  async function preview() {
    if (testing) {
      cancel.current();
      setTesting(false);
      setNote("");
      return;
    }
    setTesting(true);
    setNote("Preparing sample...");
    const controller = new AbortController();
    const player = new Audio();
    let stopSpeech: (() => void) | undefined;
    let timeout: number;
    const finish = (message: string) => {
      if (controller.signal.aborted) return;
      setTesting(false);
      setNote(message);
      cancel.current();
    };
    cancel.current = () => {
      controller.abort();
      window.clearTimeout(timeout);
      player.onerror = player.onended = null;
      player.pause();
      stopSpeech?.();
    };
    const fallback = () => {
      if (controller.signal.aborted || stopSpeech) return;
      player.onerror = null;
      player.pause();
      setNote("Trying a local browser voice...");
      stopSpeech = speakOnDevice("Hi, I'm " + avatar.name + ". Can you hear me clearly?", avatar.name,
        failed => finish(failed ? (cloud ? "Check your DGX connection or use a local voice." : "Local speech unavailable. Try DGX voice.") : "Sample played with a browser voice."));
    };
    timeout = window.setTimeout(() => finish("Voice test timed out. Try the other voice option."), 18000);
    try {
      const response = await fetch("/api/avatar/generate", {
        method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarId: avatar.id, preview: true, cloudVoice: cloud }),
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || !data.audioUrl) return fallback();
      player.src = data.audioUrl;
      player.onended = () => finish("Sample played. If silent, check your tab and output volume.");
      player.onerror = fallback;
      setNote("Playing voice sample...");
      await player.play();
    } catch { fallback(); }
  }
  return <>
    <button className={styles.test} onClick={preview} disabled={disabled}>
      {testing ? <X size={17}/> : <Volume2 size={18}/>}{testing ? "Stop test" : "Test voice"}
    </button>
    <p role="status" className={styles.feedback}>{note}</p>
  </>;
}

export default function VisionRoom({
  avatar, camera, cameraOn, cameraStarting, cameraError, toggleCamera, turn, avatars, selectAvatar, active, connecting, muted, toggleMute, level,
  error, state, status, audio, speechCues, devicePulse, cloudVoice, setCloudVoice, replay, start, stop, finish,
}: RoomProps) {
  const [enableCamera, setEnableCamera] = useState(false);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [cameraId, setCameraId] = useState("");
  useEffect(() => {
    const media = navigator.mediaDevices;
    let mounted = true;
    const refresh = async () => {
      const available = await listVisionCameras(media);
      if (mounted) setCameras(available.filter(device => device.deviceId));
    };
    void refresh();
    media?.addEventListener("devicechange", refresh);
    return () => {
      mounted = false;
      media?.removeEventListener("devicechange", refresh);
    };
  }, [cameraOn, cameraStarting]);

  const selectedCamera = cameras.some(device => device.deviceId === cameraId) ? cameraId : "";
  const cameraPicker = (
    <label className={styles.cameraSource}>
      <span>Camera source</span>
      <select value={selectedCamera} onChange={event => setCameraId(event.target.value)}
        disabled={cameraOn || cameraStarting || connecting}>
        <option value="">Browser default</option>
        {cameras.map((device, index) => (
          <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>
        ))}
      </select>
    </label>
  );
  const speaking = active && state === "SPEAKING";
  const busy = state === "PROCESSING";
  const pose = active && state === "IDLE" && !muted ? "LISTENING" : state;
  const message = speaking ? (devicePulse ? "Speaking with device voice" : "Speaking")
    : busy ? "Thinking..." : muted ? "Microphone muted"
    : status === "Hearing you speak..." ? "Hearing you" : "Listening";
  return (
    <main className={styles.room}>
      <header className={styles.header}>
        <Link href="/" onClick={stop}><ArrowLeft size={18}/> Companions</Link>
        <span className={styles.brand}><AudioLines size={24}/> EchoSelf</span>
        {active ? <span className={styles.clock}><i/> <Elapsed/></span> : <span className={styles.mode}>Listening session</span>}
      </header>
      {!avatar ? <p className={styles.loading} role="status">{error || "Loading companions..."}</p>
      : !active ? (
        <section className={styles.lobby}>
          <div className={styles.photo}>
            <img key={avatar.id} src={portraitUrl(avatar)} alt={avatar.name} />
            <span><AudioLines size={16}/> AI listening companion</span>
          </div>
          <div className={styles.setup}>
            <h1>Talk with {avatar.name}</h1>
            <p>Take your time and share what’s on your mind. {avatar.name} listens and helps you reflect.</p>
            <div className={styles.choices} aria-label="Choose companion">
              {avatars.map(item => (
                <button key={item.id} disabled={connecting} aria-pressed={item.id === avatar.id} onClick={() => selectAvatar(item.id)}>
                  <img src={portraitUrl(item)} alt=""/>{item.name}
                  {item.id === avatar.id && <Check size={16}/>}
                </button>
              ))}
            </div>
            <div className={styles.voice}>
              <label htmlFor="output">Voice output</label>
              <select id="output" value={cloudVoice ? "cloud" : "local"} disabled={connecting}
                onChange={event => setCloudVoice(event.target.value === "cloud")}>
                <option value="local">Studio voice</option>
                <option value="cloud">DGX voice</option>
              </select>
              {!connecting && <VoiceTest key={avatar.id + String(cloudVoice)} avatar={avatar} cloud={cloudVoice} disabled={connecting}/>}
            </div>
            <label className={styles.cameraChoice}>
              <input type="checkbox" checked={enableCamera} disabled={connecting}
                onChange={event => setEnableCamera(event.target.checked)} />
              Use my camera for visual questions
            </label>
            {enableCamera && cameraPicker}
            {error && <p className={styles.error} role="alert">{error}</p>}
            {connecting ? <button className={styles.join} onClick={stop}><X size={19}/> Cancel connection</button>
            : <button className={styles.join} onClick={() => start(enableCamera, selectedCamera)}>
                {enableCamera ? <Video size={20}/> : <Mic size={20}/>} Start conversation
              </button>}
            <p className={styles.privacy}>
              {connecting ? enableCamera ? "Allow microphone and camera access in your browser." : "Allow microphone access in your browser."
                : "EchoSelf is for listening and reflection. For professional care, speak to a qualified counsellor. Your transcript is saved on this workstation, and DGX receives text to generate replies."}
              {!connecting && enableCamera && " DGX receives camera snapshots for visual questions."}
              {cloudVoice && " DGX receives reply text for speech synthesis."}
            </p>
          </div>
        </section>
      ) : (
        <section className={styles.session}>
          <div className={styles.heading}>
            <h1>Call with {avatar.name}</h1>
            <span role="status"><i/>{message}</span>
          </div>
          <div className={styles.panels}>
            <div className={styles.tile}>
              {cameraOn ? <video ref={camera} className={styles.camera} autoPlay playsInline muted aria-label="Your camera" />
                : <div className={styles.cameraOff}><VideoOff size={25} /> {cameraStarting ? "Waiting for camera…" : "Camera off"}</div>}
              <span className={styles.tag}>You
                {muted ? <MicOff size={15}/> : <span className={styles.meter}><i style={{width: level + "%"}}/></span>}
              </span>
            </div>
            <div className={styles.tile} data-speaking={speaking}>
              <div className={styles.full}>
                <Avatar3DViewer compact renderedSpeech avatarName={avatar.name} photoUrl={portraitUrl(avatar)}
                  landmarks={avatar.landmarks} state={pose} devicePulse={devicePulse}
                  expression={inferAvatarExpression(pose, turn.reply, turn.user)}
                  speechCues={speechCues} audioUrl={speaking ? audio : null}
                  onSpeakingChange={playing => { if (!playing && speaking && !devicePulse) finish(false); }}
                  onPlaybackError={() => finish(true)} />
              </div>
              <span className={styles.tag}>{avatar.name}{speaking && <AudioLines size={16}/>}</span>
            </div>
          </div>
          <div className={styles.caption}>
            <div aria-live="polite">
              {cameraError && <p className={styles.error}>{cameraError}</p>}
              {error && <p className={styles.error}>{error}</p>}
              {turn.reply ? <p><strong>{avatar.name}</strong> {turn.reply}</p> : !error && <p>Speak when you’re ready.</p>}
            </div>
            {turn.reply && <button disabled={busy || speaking} onClick={replay}><RotateCcw size={16}/> Replay</button>}
          </div>
          <div className={styles.actions}>
            {cameraPicker}
            <button type="button" onClick={() => toggleCamera(selectedCamera)} aria-pressed={cameraOn}>
              {cameraOn ? <VideoOff size={19}/> : <Video size={19}/>}
              {cameraStarting ? "Cancel camera" : cameraOn ? "Turn camera off" : "Turn camera on"}
            </button>
            <button onClick={toggleMute} aria-pressed={muted}>
              {muted ? <MicOff size={19}/> : <Mic size={19}/>}{muted ? "Unmute" : "Mute"}
            </button>
            <button className={styles.end} onClick={stop}><PhoneOff size={19}/> End call</button>
          </div>
        </section>
      )}
    </main>
  );
}
