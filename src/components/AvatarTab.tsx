"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Award,
  Box,
  Brain,
  ArrowLeft,
  Video,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Film,
  Mic,
  MicOff,
  Pause,
  PhoneCall,
  PhoneOff,
  Play,
  Send,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { ThinkingOrb } from "thinking-orbs";
import type {
  AvatarMessage,
  SpeechCue,
  AvatarProfile,
  DgxVoiceClone,
  DgxVoicePreset,
  LocalVoiceClone,
  PersonalMemory,
} from "@/lib/types";
import {
  Avatar3DViewer,
  inferAvatarExpression,
  type AvatarExpressionMode,
} from "./Avatar3DViewer";
import { GlassCard } from "./FlashlightCard";
import { portraitUrl } from "@/lib/avatar-presets";
import { activeListeningPrompt, counsellingStarters, listeningTurnComplete } from "@/lib/active-listening";
import { needsCallCamera } from "@/lib/call-vision";
import { cameraIssue, listVisionCameras, openVisionCamera } from "@/lib/vision-camera";
import { estimateSpeech } from "@/lib/speech-motion";
import { speakOnDevice } from "@/lib/device-speech";
import VisionRoom from "./VisionRoom";
import Link from "next/link";

type AvatarState = "IDLE" | "LISTENING" | "PROCESSING" | "SPEAKING" | "INTERRUPTED" | "ERROR";
type InteractionMode = "prompt_lipsync" | "text_chat" | "voice_chat" | "live_call";
type LiveCallPreset = "companion" | "twin" | "hindi" | "dogri" | "interview";

interface CallSessionResult {
  session_id: string;
  call_id?: string;
  join_url: string;
  join_token: string;
  qrDataUri?: string;
  status?: string;
  result?: {
    transcript?: string;
    score?: number | null;
    score_100?: number | null;
    breakdown?: Record<string, number | undefined>;
    rationale?: string;
  };
}

interface AvatarTabProps {
  onHistoryChanged?: () => void;
  onBack?: () => void;
  callOnly?: boolean;
  initialAvatarId?: string;
  localClones: LocalVoiceClone[];
  dgxClones: DgxVoiceClone[];
  dgxPresets: DgxVoicePreset[];
}

export default function AvatarTab({
  localClones,
  onBack,
  onHistoryChanged,
  callOnly = false,
  initialAvatarId = "",
}: AvatarTabProps) {
  const [avatars, setAvatars] = useState<AvatarProfile[]>([]);
  const [activeAvatarId, setActiveAvatarId] = useState(initialAvatarId);
  const [cloudVoice, setCloudVoice] = useState(false);
  const [usingDevice, setUsingDevice] = useState(false);
  const cancelSpeech = useRef<(() => void) | null>(null);
  const wordPulse = useRef({ at: -1000, cues: [] as SpeechCue[] });
  const [turnText, setTurnText] = useState({ reply: "", user: "" });
  const [connecting, setConnecting] = useState(false);
  const visionSession = useRef<AbortController | null>(null);
  const [memories, setMemories] = useState<PersonalMemory[]>([]);
  const [messages, setMessages] = useState<AvatarMessage[]>([]);

  // Interaction state
  const [avatarState, setAvatarState] = useState<AvatarState>("IDLE");
  const [interactionMode, setInteractionMode] = useState<InteractionMode>("text_chat");
  const [promptInput, setPromptInput] = useState("");
  const promptField = useRef<HTMLTextAreaElement>(null);
  const [speakVerbatim, setSpeakVerbatim] = useState(true);
  const [sttLanguage, setSttLanguage] = useState("en");
  const [stageView, setStageView] = useState<"video" | "3d">("3d");
  const [videoReady, setVideoReady] = useState(false);
  const [expressionMode, setExpressionMode] = useState<AvatarExpressionMode>("auto");
  const [hqEnhance, setHqEnhance] = useState(false);
  const [activeVideoUrl, setActiveVideoUrl] = useState<string>("");
  const [speechCues, setSpeechCues] = useState<SpeechCue[]>();
  const [activeAudioUrl, setActiveAudioUrl] = useState<string>("");
  const [muted, setMuted] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [lastMemoriesUsed, setLastMemoriesUsed] = useState<string[]>([]);

  // Live Vision Camera & Hands-Free Two-Way Video Call ("Sees & Hears You, Live")
  const [visionCamOn, setVisionCamOn] = useState(false);
  const [visionCamErr, setVisionCamErr] = useState("");
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const cameraRequest = useRef<AbortController | null>(null);
  const [visionCallActive, setVisionCallActive] = useState(false);
  const [visionCallMuted, setVisionCallMuted] = useState(false);
  const [visionMicLevel, setVisionMicLevel] = useState(0);
  const [proactiveQuiet, setProactiveQuiet] = useState(false);
  const visionVideoRef = useRef<HTMLVideoElement | null>(null);
  const visionStreamRef = useRef<MediaStream | null>(null);
  const vadMicStreamRef = useRef<MediaStream | null>(null);
  const vadAudioCtxRef = useRef<AudioContext | null>(null);
  const vadTimerRef = useRef<number | null>(null);
  const vadRecRef = useRef<MediaRecorder | null>(null);
  const visionCallActiveRef = useRef(false);
  const visionCallMutedRef = useRef(false);
  const visionCallBusyRef = useRef(false);
  const avatarStateRef = useRef<AvatarState>("IDLE");
  avatarStateRef.current = avatarState;
  visionCallMutedRef.current = visionCallMuted;

  // Mic recording (Mode B) & Live Camera Capture
  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Memory creator
  const [memTitle, setMemTitle] = useState("");
  const [memContent, setMemContent] = useState("");
  const [memTags, setMemTags] = useState("");
  const [savingMem, setSavingMem] = useState(false);

  // Collapsible side drawers & Live Conversational / Interview Call state
  const [showMemoriesPanel, setShowMemoriesPanel] = useState(true);
  const [showWebRtcPanel, setShowWebRtcPanel] = useState(false);
  const [rtcLoading, setRtcLoading] = useState(false);
  const [rtcSession, setRtcSession] = useState<CallSessionResult | null>(null);
  const [rtcError, setRtcError] = useState("");
  const [callPreset, setCallPreset] = useState<LiveCallPreset>("companion");
  const [callVoice, setCallVoice] = useState("hf_beta");
  const [callModel, setCallModel] = useState<"llama3.1:8b" | "phi4-mini:3.8b">("llama3.1:8b");
  const [callDurationSecs, setCallDurationSecs] = useState(180);
  const [callScoring, setCallScoring] = useState(false);
  const [callPrompt, setCallPrompt] = useState(
    () => `${activeListeningPrompt("the EchoSelf companion")} Use up to three short spoken sentences. When the caller says goodbye, thank them and write [[END_CALL]].`,
  );
  const [callFirstLine, setCallFirstLine] = useState(
    "Hi, I’m your EchoSelf listening companion. What’s on your mind?",
  );
  const [callSttHint, setCallSttHint] = useState(
    "Talking through a difficult day, study pressure, friendships, and feelings.",
  );
  const [callActive, setCallActive] = useState(false);
  const [callElapsedSecs, setCallElapsedSecs] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [liveCallStream, setLiveCallStream] = useState<MediaStream | null>(null);
  const [pollingResult, setPollingResult] = useState(false);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const callMicStreamRef = useRef<MediaStream | null>(null);

  const activeAvatar = avatars.find((a) => a.id === activeAvatarId) || avatars[0];

  const loadAvatars = useCallback(async () => {
    const res = await fetch("/api/avatar", { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load companions");
    const data = (await res.json()) as { avatars?: AvatarProfile[] };
    const list = data.avatars || [];
    setAvatars(list);
    if (!list.length) {
      setVisionCamErr("No companions available. Refresh to try again.");
      return;
    }
    setActiveAvatarId((prev) => list.some((a) => a.id === prev) ? prev : list[0].id);
  }, []);

  const loadMemories = useCallback(async () => {
    const res = await fetch("/api/memories", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { memories?: PersonalMemory[] };
      setMemories(data.memories || []);
    }
  }, []);

  const loadConversations = useCallback(async (avId: string) => {
    if (!avId) return;
    const res = await fetch(`/api/avatar/conversations?avatarId=${encodeURIComponent(avId)}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as { messages?: AvatarMessage[] };
      setMessages(data.messages || []);
      onHistoryChanged?.();
    }
  }, [onHistoryChanged]);

  useEffect(() => {
    void loadAvatars().catch(() => setVisionCamErr("Could not load avatars. Refresh to try again."));
    if (callOnly) return;
    void loadMemories();
    // Pre-warm local Whisper STT sidecar in background so first voice turn has zero cold-start lag
    void fetch("/api/local-voice/clones", { cache: "no-store" }).catch(() => undefined);
  }, [callOnly, loadAvatars, loadMemories]);

  useEffect(() => {
    if (activeAvatar?.id) {
      if (!callOnly) void loadConversations(activeAvatar.id);
    }
  }, [activeAvatar?.id, loadConversations, callOnly]);

  useEffect(() => {
    if (!recording) {
      setRecSecs(0);
      return;
    }
    const id = setInterval(() => setRecSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  // Interrupt current avatar playback cleanly
  const interruptSpeech = () => {
    cancelSpeech.current?.();
    setUsingDevice(false);
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
    setAvatarState("INTERRUPTED");
    setStatusNote("Interrupted — ready for your next turn");
  };

  const playVideoUrl = (url: string, note = "", audioUrl?: string, cues?: SpeechCue[]) => {
    cancelSpeech.current?.();
    setUsingDevice(false);
    setSpeechCues(cues);
    setVideoReady(false);
    setActiveVideoUrl(url);
    if (audioUrl) {
      setActiveAudioUrl(audioUrl);
    } else if (url) {
      setActiveAudioUrl(url);
    }
    setAvatarState("SPEAKING");
    setStatusNote(note || "Speaking with EchoMimic neural lip sync");
    if (callOnly) return;
    setTimeout(() => {
      if (videoRef.current) {
        videoRef.current.currentTime = 0;
        void videoRef.current.play().catch(() => {});
      }
    }, 60);
  };

  const playDeviceReply = (text: string) => {
    cancelSpeech.current?.();
    wordPulse.current = { at: -1000, cues: [] as SpeechCue[] };
    setActiveVideoUrl("");
    setActiveAudioUrl("");
    setSpeechCues(undefined);
    setUsingDevice(true);
    setAvatarState("SPEAKING");
    setVisionCamErr("");
    setErrorMsg("");
    setStatusNote("Using device voice");
    cancelSpeech.current = speakOnDevice(text, activeAvatar.name, (failed) => {
      setAvatarState("IDLE");
      setUsingDevice(false);
      setStatusNote("Ready");
      if (failed) {
        const error = cloudVoice
          ? "DGX and device speech are unavailable. Check your DGX connection or try Replay."
          : "Device speech unavailable. Try Replay or select DGX voice before starting a call.";
        setVisionCamErr(error);
        setErrorMsg(error);
      }
    }, remaining => { wordPulse.current = { at: performance.now(), cues: estimateSpeech(remaining) }; });
  };

  const playTurn = (reply: AvatarMessage, user: string) => {
    setTurnText({ reply: reply.text, user });
    setVisionCamErr("");
    if (reply.audioUrl || reply.videoUrl) {
      playVideoUrl(reply.videoUrl || "", "Speaking", reply.audioUrl, reply.speechCues);
    } else {
      playDeviceReply(reply.text);
    }
    if (!callOnly) void loadConversations(activeAvatar.id);
  };

  const captureVisionFrameDataUrl = (): string => {
    const v = visionVideoRef.current;
    if (!visionStreamRef.current || !v || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return "";
    const scale = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(64, Math.round(v.videoWidth * scale));
    canvas.height = Math.max(64, Math.round(v.videoHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.88);
  };

  const closeVisionCamera = useCallback(() => {
    cameraRequest.current?.abort();
    cameraRequest.current = null;
    visionStreamRef.current?.getTracks().forEach((track) => track.stop());
    visionStreamRef.current = null;
    if (visionVideoRef.current) visionVideoRef.current.srcObject = null;
    setCameraStarting(false);
    setVisionCamOn(false);
  }, []);

  const stopVisionCall = useCallback(() => {
    cancelSpeech.current?.();
    setUsingDevice(false);
    visionSession.current?.abort();
    visionSession.current = null;
    setConnecting(false);
    closeVisionCamera();
    setCameraError("");
    if (visionCallActiveRef.current) {
      videoRef.current?.pause();
      setActiveVideoUrl("");
      setActiveAudioUrl("");
    }
    visionCallActiveRef.current = false;
    visionCallBusyRef.current = false;
    setVisionCallActive(false);
    setVisionMicLevel(0);

    if (vadTimerRef.current !== null) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    if (vadRecRef.current && vadRecRef.current.state !== "inactive") {
      try {
        vadRecRef.current.onstop = null;
        vadRecRef.current.stop();
      } catch {}
    }
    vadRecRef.current = null;

    vadMicStreamRef.current?.getTracks().forEach((t) => t.stop());
    vadMicStreamRef.current = null;

    if (vadAudioCtxRef.current) {
      vadAudioCtxRef.current.close().catch(() => undefined);
      vadAudioCtxRef.current = null;
    }

    setAvatarState("IDLE");
    setStatusNote("Live vision call ended.");
  }, [closeVisionCamera]);

  const enableVisionCamera = async (cameraId = "") => {
    if (cameraRequest.current || visionStreamRef.current?.getVideoTracks().some(track => track.readyState === "live")) return;
    const request = new AbortController();
    cameraRequest.current = request;
    setCameraStarting(true);
    setCameraError("");
    try {
      const stream = await openVisionCamera(navigator.mediaDevices, request.signal, cameraId);
      if (!stream) return;
      if (request.signal.aborted) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      visionStreamRef.current = stream;
      setVisionCamOn(true);
      for (const track of stream.getVideoTracks()) {
        track.addEventListener("ended", () => {
          if (visionStreamRef.current !== stream) return;
          closeVisionCamera();
          setCameraError("The camera disconnected. Turn it back on to resume sharing.");
        }, { once: true });
      }
    } catch (error) {
      if (!request.signal.aborted) {
        const cameras = await listVisionCameras(navigator.mediaDevices);
        if (!request.signal.aborted) setCameraError(cameraIssue(error, { cameraId, cameras }));
      }
    } finally {
      if (cameraRequest.current === request) {
        cameraRequest.current = null;
        setCameraStarting(false);
      }
    }
  };

  const toggleVisionCamera = (cameraId = "") => {
    if (visionStreamRef.current || cameraRequest.current) closeVisionCamera();
    else void enableVisionCamera(cameraId);
  };

  const startVisionCall = async (enableCamera = true, cameraId = "") => {
    if (!activeAvatar || visionSession.current) return;
    const session = new AbortController();
    visionSession.current = session;
    const { signal } = session;
    setConnecting(true);
    setStageView("3d");
    setTurnText({ reply: "", user: "" });
    setVisionCamErr("");
    setErrorMsg("");

    try {
      setInteractionMode("text_chat");
      setAvatarState("IDLE");
      setActiveAudioUrl("");

      if (!enableCamera) closeVisionCamera();
      if (!navigator.mediaDevices?.getUserMedia) {
        stopVisionCall();
        setVisionCamErr("Microphone access requires localhost or HTTPS.");
        return;
      }

      // Open echo-cancelled mic stream for hands-free VAD
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      if (signal.aborted) return micStream.getTracks().forEach((track) => track.stop());
      vadMicStreamRef.current = micStream;
      for (const track of micStream.getAudioTracks()) {
        track.addEventListener("ended", () => {
          stopVisionCall();
          setVisionCamErr("Microphone disconnected. Reconnect it and start again.");
        }, { signal });
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      vadAudioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(micStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);

      visionCallActiveRef.current = true;
      visionCallBusyRef.current = false;
      setVisionCallActive(true);
      setConnecting(false);
      setVisionCallMuted(false);
      setStatusNote("Listening");
      if (enableCamera) void enableVisionCamera(cameraId);

      const timeBuf = new Uint8Array(analyser.fftSize);
      let heardSpeech = false;
      let speechFrames = 0;
      let recStartAt = 0;
      let speechStartedAt = 0;
      let lastSpeechAt = 0;
      let lastActivityAt = performance.now();
      let ambientFloor = 0.012;
      let chunks: Blob[] = [];
      let discardOnStop = false;

      const launchRecorder = () => {
        if (signal.aborted || !visionCallActiveRef.current || !vadMicStreamRef.current) return;
        if (vadRecRef.current && vadRecRef.current.state !== "inactive") return;

        const rec = new MediaRecorder(vadMicStreamRef.current);
        chunks = [];
        heardSpeech = false;
        speechFrames = 0;
        speechStartedAt = 0;
        discardOnStop = false;
        recStartAt = performance.now();

        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };

        rec.onstop = async () => {
          if (signal.aborted) return;
          vadRecRef.current = null;
          if (!visionCallActiveRef.current) return;
          if (discardOnStop || visionCallMutedRef.current || chunks.length === 0) return;
          const blob = new Blob(chunks, { type: "audio/webm" });
          if (blob.size < 900) return;

          visionCallBusyRef.current = true;
          setAvatarState("PROCESSING");
          setStatusNote("Looking at your camera & thinking...");

          try {
            const camFrame = captureVisionFrameDataUrl();
            const fd = new FormData();
            fd.set("avatarId", activeAvatar.id);
            fd.set("language", sttLanguage);
            fd.set("renderVideo", "false");
            fd.set("ignoreEmptySpeech", "true");
            fd.set("cloudVoice", String(cloudVoice));
            if (camFrame) fd.set("cameraFrameDataUrl", camFrame);
            fd.set("audio_file", new File([blob], "live_turn.webm", { type: "audio/webm" }));

            const res = await fetch("/api/avatar/conversation", { method: "POST", body: fd, signal });
            const json = (await res.json()) as {
              ok?: boolean;
              emptySpeech?: boolean;
              callIssue?: string;
              userMessage?: AvatarMessage;
              assistantMessage?: AvatarMessage;
              ttsLatencyMs?: number;
              lipSyncLatencyMs?: number;
            };

            if (signal.aborted || !visionCallActiveRef.current) return;
            if (json.callIssue) {
              setVisionCamErr(json.callIssue);
              setAvatarState("IDLE");
              setStatusNote("Listening");
              return;
            }
            if (!res.ok || !json.ok || (!json.emptySpeech && !json.assistantMessage?.text)) {
              throw new Error("Missing reply");
            }
            setVisionCamErr("");
            if (!json.emptySpeech && json.assistantMessage) {
              lastActivityAt = performance.now();
              playTurn(json.assistantMessage, json.userMessage?.text || "");
            } else {
              setAvatarState("IDLE");
              setStatusNote("Listening");
            }
          } catch {
            if (!signal.aborted && visionCallActiveRef.current) {
              setVisionCamErr("No reply received. Check the voice services and speak again.");
              setAvatarState("IDLE");
              setStatusNote("Connected — Listening again...");
            }
          } finally {
            if (!signal.aborted) {
              visionCallBusyRef.current = false;
              lastActivityAt = performance.now();
            }
          }
        };

        rec.start(150);
        vadRecRef.current = rec;
      };

      launchRecorder();

      vadTimerRef.current = window.setInterval(async () => {
        if (!visionCallActiveRef.current) return;
        analyser.getByteTimeDomainData(timeBuf);
        let sq = 0;
        for (let i = 0; i < timeBuf.length; i++) {
          const v = (timeBuf[i] - 128) / 128.0;
          sq += v * v;
        }
        const rms = Math.sqrt(sq / timeBuf.length);
        setVisionMicLevel(Math.min(100, Math.round(rms * 360)));

        const now = performance.now();
        const busyOrSpeaking =
          visionCallMutedRef.current ||
          visionCallBusyRef.current ||
          avatarStateRef.current === "SPEAKING" ||
          avatarStateRef.current === "PROCESSING";

        if (busyOrSpeaking) {
          lastActivityAt = now;
          if (vadRecRef.current?.state === "recording") {
            discardOnStop = true;
            vadRecRef.current.stop();
          }
          return;
        }

        // Resume capture only when the last turn and playback have finished.
        if (!vadRecRef.current) launchRecorder();
        if (vadRecRef.current?.state !== "recording") return;
        const thresh = Math.max(0.024, ambientFloor * 2.4);
        if (!heardSpeech) {
          ambientFloor = ambientFloor * 0.96 + Math.min(0.025, rms) * 0.04;
        }

        if (rms > thresh) {
          speechFrames += 1;
          lastSpeechAt = now;
          lastActivityAt = now;
          if (speechFrames >= 2 && !heardSpeech) {
            heardSpeech = true;
            speechStartedAt = now;
            setStatusNote("Hearing you speak...");
          }
        } else {
          speechFrames = Math.max(0, speechFrames - 1);
        }

        // Give the caller room to pause mid-thought before sending the turn.
        if (
          heardSpeech &&
          vadRecRef.current?.state === "recording" &&
          listeningTurnComplete(now, speechStartedAt, lastSpeechAt)
        ) {
          discardOnStop = false;
          vadRecRef.current.stop();
          return;
        }

        // Rotate empty standby buffer cleanly every 4.5s
        if (!heardSpeech && vadRecRef.current?.state === "recording" && now - recStartAt > 4500) {
          discardOnStop = true;
          vadRecRef.current.stop();
        }

        // Proactive idle observation (comments gently if silent for 13s)
        if (
          proactiveQuiet &&
          !heardSpeech &&
          !visionCallBusyRef.current &&
          now - lastActivityAt > 13000
        ) {
          lastActivityAt = now;
          const camFrame = captureVisionFrameDataUrl();
          if (camFrame) {
            visionCallBusyRef.current = true;
            setAvatarState("PROCESSING");
            setStatusNote("Observing camera...");
            try {
              const res = await fetch("/api/avatar/conversation", {
                signal,
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  avatarId: activeAvatar.id,
                  proactiveCheck: true,
                  cloudVoice,
                  renderVideo: false,
                  cameraFrameDataUrl: camFrame,
                }),
              });
              const json = (await res.json()) as { ok?: boolean; assistantMessage?: AvatarMessage };
              if (signal.aborted) return;
              if (visionCallActiveRef.current && json.ok && json.assistantMessage?.text) {
                playTurn(json.assistantMessage, "");
              } else if (visionCallActiveRef.current) {
                setAvatarState("IDLE");
              }
            } catch {
              if (!signal.aborted && visionCallActiveRef.current) setAvatarState("IDLE");
            } finally {
              if (!signal.aborted) visionCallBusyRef.current = false;
              lastActivityAt = performance.now();
            }
          }
        }
      }, 60);
    } catch {
      if (signal.aborted) return;
      stopVisionCall();
      setVisionCamErr("Could not access the microphone. Check your browser permissions and try again.");
    }
  };

  useEffect(() => {
    const preview = visionVideoRef.current;
    const stream = visionStreamRef.current;
    if (visionCamOn && preview && stream) {
      preview.srcObject = stream;
      void preview.play().catch(() => {
        if (visionStreamRef.current === stream) setCameraError("The camera opened, but its preview could not start. Toggle it off and on to retry.");
      });
    }
  }, [visionCamOn, visionCallActive]);

  useEffect(() => {
    return stopVisionCall;
  }, [stopVisionCall]);

  useEffect(() => {
    vadMicStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !visionCallMuted;
    });
  }, [visionCallMuted, visionCallActive]);

  // --- Mode: Prompt Lip-Sync OR Text/Vision Chat ---
  const handleSendText = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const messageToSend = promptInput.trim();
    if (!activeAvatar || !messageToSend) return;

    setErrorMsg("");
    setLastMemoriesUsed([]);
    setAvatarState("PROCESSING");

    try {
      if (interactionMode === "prompt_lipsync") {
        const wantVideo = stageView === "video";
        setStatusNote(
          wantVideo
            ? hqEnhance
              ? "Synthesizing voice, neural lip sync & HD face restore..."
              : "Synthesizing voice & rendering Wav2Lip facial motion..."
            : "Synthesizing voice for real-time 3D lip sync...",
        );
        const res = await fetch("/api/avatar/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            avatarId: activeAvatar.id,
            prompt: messageToSend,
            speakVerbatim,
            renderVideo: wantVideo,
            hqEnhance,
          }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          error?: string;
          audioUrl?: string;
          speechCues?: SpeechCue[];
          videoUrl?: string;
          ttsLatencyMs?: number;
          lipSyncLatencyMs?: number;
        };
        if (!res.ok || !json.ok || (!json.videoUrl && !json.audioUrl)) {
          throw new Error(json.error || "Lip-sync generation failed");
        }
        void loadConversations(activeAvatar.id);
        playVideoUrl(
          json.videoUrl || "",
          wantVideo
            ? `Voice ${((json.ttsLatencyMs || 0) / 1000).toFixed(1)}s · Lip-sync ${((json.lipSyncLatencyMs || 0) / 1000).toFixed(1)}s`
            : `Voice ready (${((json.ttsLatencyMs || 0) / 1000).toFixed(1)}s) · 3D Live Sync`,
          json.audioUrl, json.speechCues,
        );
      } else {
        const wantVideo = stageView === "video";
        const previousQuestion = messages.findLast(message => message.role === "user")?.text;
        const cameraFrameDataUrl = needsCallCamera(messageToSend, previousQuestion) ? captureVisionFrameDataUrl() : "";
        setStatusNote(cameraFrameDataUrl ? "Reviewing the camera snapshot…" : "Preparing a reply…");
        const res = await fetch("/api/avatar/conversation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            avatarId: activeAvatar.id,
            message: messageToSend,
            renderVideo: wantVideo,
            hqEnhance,
            cameraFrameDataUrl: cameraFrameDataUrl || undefined,
          }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          error?: string;
          modelUsed?: string;
          callIssue?: string;
          sawCamera?: boolean;
          assistantMessage?: AvatarMessage;
          memoriesUsed?: PersonalMemory[];
          ttsLatencyMs?: number;
          lipSyncLatencyMs?: number;
        };
        if (!res.ok || !json.ok || !json.assistantMessage) {
          throw new Error(json.callIssue || json.error || "Conversation failed");
        }
        setPromptInput(current => current.trim() === messageToSend ? "" : current);
        setLastMemoriesUsed((json.memoriesUsed || []).map((m) => m.title));
        void loadConversations(activeAvatar.id);
        if (json.assistantMessage.videoUrl || json.assistantMessage.audioUrl) {
          playVideoUrl(
            json.assistantMessage.videoUrl || "",
            wantVideo
              ? `Reply synced (${((json.lipSyncLatencyMs || 0) / 1000).toFixed(1)}s render)`
              : `${json.sawCamera ? "Saw camera · " : ""}3D reply ready (${((json.ttsLatencyMs || 0) / 1000).toFixed(1)}s voice)`,
            json.assistantMessage.audioUrl, json.assistantMessage.speechCues,
          );
        } else {
          playDeviceReply(json.assistantMessage.text);
        }
      }
    } catch (err) {
      setAvatarState("ERROR");
      setErrorMsg(err instanceof Error ? err.message : "Action failed");
    }
  };

  // --- Mode B: Live Microphone Conversation with Interruption ---
  const toggleVoiceConversation = async () => {
    if (!activeAvatar) return;

    // Interruption: if avatar is currently speaking, stop playback & start listening immediately
    if (avatarState === "SPEAKING") {
      interruptSpeech();
    }

    if (recording) {
      recRef.current?.stop();
      setRecording(false);
      return;
    }

    setErrorMsg("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        if (blob.size < 500) {
          setAvatarState("IDLE");
          return;
        }
        setAvatarState("PROCESSING");
        setStatusNote(
          stageView === "video"
            ? "Transcribing speech, checking memories & rendering lip sync..."
            : "Transcribing speech & generating instant 3D voice reply...",
        );
        try {
          const wantVideo = stageView === "video";
          const cameraFrameDataUrl = captureVisionFrameDataUrl();
          const fd = new FormData();
          fd.set("avatarId", activeAvatar.id);
          fd.set("language", sttLanguage);
          fd.set("renderVideo", String(wantVideo));
          fd.set("hqEnhance", String(hqEnhance));
          if (cameraFrameDataUrl) {
            fd.set("cameraFrameDataUrl", cameraFrameDataUrl);
          }
          fd.set("audio_file", new File([blob], "user_voice.webm", { type: "audio/webm" }));

          const res = await fetch("/api/avatar/conversation", { method: "POST", body: fd });
          const json = (await res.json()) as {
            ok?: boolean;
            error?: string;
            sawCamera?: boolean;
            assistantMessage?: AvatarMessage;
            memoriesUsed?: PersonalMemory[];
            ttsLatencyMs?: number;
            lipSyncLatencyMs?: number;
          };
          if (!res.ok || !json.ok || !json.assistantMessage) {
            throw new Error(json.error || "Voice conversation failed");
          }
          setLastMemoriesUsed((json.memoriesUsed || []).map((m) => m.title));
          void loadConversations(activeAvatar.id);
          if (json.assistantMessage.videoUrl || json.assistantMessage.audioUrl) {
            playVideoUrl(
              json.assistantMessage.videoUrl || "",
              wantVideo
                ? `Voice reply synced (${((json.lipSyncLatencyMs || 0) / 1000).toFixed(1)}s render)`
                : `${json.sawCamera ? "Saw camera · " : ""}3D reply ready (${((json.ttsLatencyMs || 0) / 1000).toFixed(1)}s voice)`,
              json.assistantMessage.audioUrl, json.assistantMessage.speechCues,
            );
          } else {
            playDeviceReply(json.assistantMessage.text);
          }
        } catch (err) {
          setAvatarState("ERROR");
          setErrorMsg(err instanceof Error ? err.message : "Voice turn failed");
        }
      };
      rec.start();
      recRef.current = rec;
      setRecording(true);
      setInteractionMode("voice_chat");
      setAvatarState("LISTENING");
      setStatusNote("Listening… tap mic again when done speaking");
    } catch {
      setAvatarState("ERROR");
      setErrorMsg("Microphone permission is needed for live voice conversation.");
    }
  };

  // --- Memories CRUD ---
  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memTitle.trim() || !memContent.trim()) return;
    setSavingMem(true);
    try {
      const res = await fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: memTitle.trim(), content: memContent.trim(), tags: memTags }),
      });
      if (res.ok) {
        setMemTitle("");
        setMemContent("");
        setMemTags("");
        await loadMemories();
      }
    } finally {
      setSavingMem(false);
    }
  };

  const handleDeleteMemory = async (id: string) => {
    await fetch(`/api/memories?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadMemories();
  };

  // --- Real-Time Conversational / Interview Agent Call (DGX WebRTC + 3D Avatar) ---
  useEffect(() => {
    if (!callActive) {
      setCallElapsedSecs(0);
      return;
    }
    const id = setInterval(() => setCallElapsedSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [callActive]);

  useEffect(() => {
    return () => {
      pcRef.current?.close();
      callMicStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const applyCallPreset = (preset: LiveCallPreset) => {
    setCallPreset(preset);
    const avName = activeAvatar?.name || "EchoSelf Twin";
    const memBrief = memories
      .slice(0, 6)
      .map((m) => `${m.title}: ${m.content}`)
      .join(" | ");

    if (preset === "companion") {
      setCallScoring(false);
      if (activeAvatar && !activeAvatar.voiceId.startsWith("local_")) {
        setCallVoice(activeAvatar.voiceId);
      } else {
        setCallVoice("hf_beta");
      }
      setCallModel("llama3.1:8b");
      setCallPrompt(
        `${activeListeningPrompt(avName, activeAvatar?.personalityPrompt)} Use up to three short spoken sentences. When the caller says goodbye, thank them and write [[END_CALL]].`,
      );
      setCallFirstLine(
        `Hi, I’m ${avName}, your EchoSelf listening companion. What’s on your mind?`,
      );
      setCallSttHint("Talking through a difficult day, study pressure, friendships, and feelings.");
    } else if (preset === "interview") {
      setCallScoring(true);
      setCallVoice("hf_beta");
      setCallModel("llama3.1:8b");
      setCallPrompt(
        `You are ${avName}'s Mock Interview Coach. Ask 4 structured questions, one at a time: background & career goal, favourite core subject, a technical project they built${memBrief ? ` (known background: ${memBrief})` : ""}, and a closing behavioural question. Acknowledge each answer concisely before asking the next. After the fourth answer, give brief encouragement and write [[END_CALL]].`,
      );
      setCallFirstLine(
        `Hello! I am ${avName}, your AI interview coach. Let's begin—can you briefly introduce yourself and tell me about a key project you built?`,
      );
      setCallSttHint("Candidate interview, B.Tech project, software engineering, clarity and confidence.");
    } else if (preset === "twin") {
      setCallScoring(false);
      if (activeAvatar && !activeAvatar.voiceId.startsWith("local_")) {
        setCallVoice(activeAvatar.voiceId);
      } else {
        setCallVoice("hm_omega");
      }
      setCallPrompt(
        `${activeAvatar?.personalityPrompt || "You are a warm AI companion."} Personal memories to reference accurately (never invent memories): ${memBrief || "None saved yet"}. Keep every spoken answer to two short sentences. When the caller says goodbye, thank them and write [[END_CALL]].`,
      );
      setCallFirstLine(
        `Hey! This is ${avName} speaking live. What would you like to talk about today?`,
      );
      setCallSttHint(`Personal AI companion chat for ${avName}.`);
    } else if (preset === "hindi") {
      setCallScoring(false);
      setCallVoice("hi_divya");
      setCallModel("llama3.1:8b");
      setCallPrompt(
        `आप ${avName} के संवादात्मक AI सहायक हैं। हर जवाब सरल हिंदी या हिंग्लिश में दो छोटे वाक्यों में दें। ${memBrief ? `यादें: ${memBrief}।` : ""} बातचीत खत्म होने पर धन्यवाद कहें और [[END_CALL]] लिखें।`,
      );
      setCallFirstLine(`नमस्ते! मैं ${avName} हूँ। आज मैं आपकी क्या मदद कर सकता हूँ?`);
      setCallSttHint("");
    } else if (preset === "dogri") {
      setCallScoring(false);
      setCallVoice("doi_karan");
      setCallModel("llama3.1:8b");
      setCallPrompt(
        `तुस ${avName} दे मददगार AI दोस्त ओ जो डोगरी च गल्ल करदे ओ। हर जवाब दो छोटे वाक्यों च देओ। गल्ल मुक्कने पर धन्यवाद आखो ते [[END_CALL]] लिखो।`,
      );
      setCallFirstLine(`नमस्ते! मैं ${avName} डोगरी च तुंदे कन्ने गल्ल करने लेई तैयार आं।`);
      setCallSttHint("");
    }
  };

  const pollCallResult = async (sessionId: string) => {
    setPollingResult(true);
    try {
      for (let attempt = 0; attempt < 12; attempt++) {
        await new Promise((r) => setTimeout(r, attempt === 0 ? 1500 : 3000));
        const res = await fetch(`/api/voice-agent/sessions?sessionId=${encodeURIComponent(sessionId)}`, {
          cache: "no-store",
        });
        if (!res.ok) break;
        const json = (await res.json()) as { ok?: boolean; data?: CallSessionResult };
        if (json.ok && json.data) {
          setRtcSession((prev) => ({ ...(prev || json.data!), ...json.data! }));
          if (
            json.data.status === "completed" ||
            json.data.status === "expired" ||
            Boolean(json.data.result?.transcript)
          ) {
            break;
          }
        }
      }
    } finally {
      setPollingResult(false);
    }
  };

  const endLiveAvatarCall = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (callMicStreamRef.current) {
      callMicStreamRef.current.getTracks().forEach((t) => t.stop());
      callMicStreamRef.current = null;
    }
    setLiveCallStream(null);
    setCallActive(false);
    setMicMuted(false);
    setAvatarState("IDLE");
    setStatusNote("Call ended — fetching transcript & score...");
    if (rtcSession?.session_id) {
      void pollCallResult(rtcSession.session_id);
    }
  }, [rtcSession?.session_id]);

  const toggleCallMicMute = () => {
    const stream = callMicStreamRef.current;
    if (!stream) return;
    const nextMuted = !micMuted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMicMuted(nextMuted);
  };

  const startLiveAvatarCall = async () => {
    if (!activeAvatar) return;
    setRtcLoading(true);
    setRtcError("");
    setErrorMsg("");

    // Clean any prior call connection
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (callMicStreamRef.current) {
      callMicStreamRef.current.getTracks().forEach((t) => t.stop());
      callMicStreamRef.current = null;
    }

    try {
      // Automatically switch center stage to 3D Twin so live call drives real-time jaw/lip animation
      setStageView("3d");
      const isHindi = callVoice.startsWith("hi_");
      const isDogri = callVoice.startsWith("doi_");
      const sttConfig = isHindi
        ? ({ backend: "indic_conformer", language: "hi" } as const)
        : isDogri
          ? ({ backend: "indic_conformer", language: "doi" } as const)
          : ({
              backend: "whisper",
              hint: callSttHint.trim().slice(0, 290) || undefined,
            } as const);

      const res = await fetch("/api/voice-agent/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_prompt: callPrompt.trim(),
          first_message: callFirstLine.trim().slice(0, 290) || undefined,
          voice: callVoice.startsWith("local_") ? "hf_beta" : callVoice,
          llm_model: callModel,
          stt: sttConfig,
          max_duration_secs: callDurationSecs,
          scoring: callScoring,
          display: {
            agent_name: activeAvatar.name,
            subtitle: callPreset === "interview" ? "Mock Interview Coach" : "EchoSelf 3D Twin Call",
            show_result: true,
          },
          metadata: { avatar_id: activeAvatar.id, preset: callPreset },
          qr: true,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        data?: CallSessionResult;
      };
      if (!res.ok || !json.ok || !json.data) {
        throw new Error(json.error || "Could not create live DGX call session (DGX powers off after 18:00 IST)");
      }
      const session = json.data;
      setRtcSession(session);
      setShowWebRtcPanel(true);

      // Connect browser directly via Option B WebRTC (using CORS-safe server signaling proxy)
      const iceRes = await fetch(`/api/voice-agent/webrtc?token=${encodeURIComponent(session.join_token)}`);
      const iceJson = (await iceRes.json()) as { ok?: boolean; error?: string; iceConfig?: RTCConfiguration };
      if (!iceRes.ok || !iceJson.ok || !iceJson.iceConfig) {
        throw new Error(iceJson.error || "Failed to fetch WebRTC ICE servers");
      }

      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      callMicStreamRef.current = mic;

      const pc = new RTCPeerConnection(iceJson.iceConfig);
      pcRef.current = pc;
      mic.getTracks().forEach((track) => pc.addTrack(track, mic));

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          setLiveCallStream(event.streams[0]);
          setAvatarState("SPEAKING");
          setStatusNote("Live 3D WebRTC conversation connected");
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "disconnected" || pc.connectionState === "failed" || pc.connectionState === "closed") {
          setCallActive(false);
          setLiveCallStream(null);
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      await new Promise<void>((resolve) => {
        if (pc.iceGatheringState === "complete") {
          resolve();
          return;
        }
        const timer = setTimeout(resolve, 2500);
        const onState = () => {
          if (pc.iceGatheringState === "complete") {
            clearTimeout(timer);
            pc.removeEventListener("icegatheringstatechange", onState);
            resolve();
          }
        };
        pc.addEventListener("icegatheringstatechange", onState);
      });

      const offerRes = await fetch("/api/voice-agent/webrtc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: session.join_token,
          sdp: pc.localDescription?.sdp || offer.sdp,
          type: "offer",
          pc_id: null,
          restart_pc: false,
        }),
      });
      const offerJson = (await offerRes.json()) as {
        ok?: boolean;
        error?: string;
        answer?: RTCSessionDescriptionInit;
      };
      if (!offerRes.ok || !offerJson.ok || !offerJson.answer) {
        throw new Error(offerJson.error || "WebRTC SDP handshake failed");
      }

      await pc.setRemoteDescription(offerJson.answer);
      setCallActive(true);
      setStatusNote(`Live WebRTC call active with ${activeAvatar.name}`);
    } catch (err) {
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
      if (callMicStreamRef.current) {
        callMicStreamRef.current.getTracks().forEach((t) => t.stop());
        callMicStreamRef.current = null;
      }
      setCallActive(false);
      setLiveCallStream(null);
      setRtcError(err instanceof Error ? err.message : "Live WebRTC call failed");
    } finally {
      setRtcLoading(false);
    }
  };

  const stateBadgeColor =
    avatarState === "SPEAKING"
      ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-300"
      : avatarState === "LISTENING"
        ? "border-rose-400/40 bg-rose-400/15 text-rose-300"
        : avatarState === "PROCESSING"
          ? "border-amber-400/40 bg-amber-400/15 text-amber-200"
          : avatarState === "ERROR"
            ? "border-rose-500/40 bg-rose-950/50 text-rose-300"
            : "border-white/[0.12] bg-black/50 text-slate-300";

  if (callOnly) {
    return (
      <VisionRoom
        avatar={activeAvatar}
        camera={visionVideoRef}
        cameraOn={visionCamOn}
        cameraStarting={cameraStarting}
        cameraError={cameraError}
        toggleCamera={toggleVisionCamera}
        turn={turnText}
        devicePulse={usingDevice ? wordPulse : undefined}
        cloudVoice={cloudVoice}
        setCloudVoice={setCloudVoice}
        replay={() => {
          setVisionCamErr("");
          if (activeAudioUrl) playVideoUrl("", "Replaying", activeAudioUrl, speechCues);
          else playDeviceReply(turnText.reply);
        }}
        avatars={avatars}
        selectAvatar={setActiveAvatarId}
        active={visionCallActive}
        connecting={connecting}
        muted={visionCallMuted}
        toggleMute={() => setVisionCallMuted((value) => !value)}
        level={visionMicLevel}
        error={visionCamErr}
        state={avatarState}
        status={statusNote}
        audio={activeAudioUrl}
        speechCues={speechCues}
        start={startVisionCall}
        stop={stopVisionCall}
        finish={(failed) => {
          setAvatarState("IDLE");
          setStatusNote("");
          if (failed && turnText.reply) playDeviceReply(turnText.reply);
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button className="flex min-h-11 items-center gap-2 text-sm text-slate-300 hover:text-white" onClick={onBack}>
          <ArrowLeft size={17} /> All companions
        </button>
        {activeAvatar && !visionCallActive && (
          <Link className="flex min-h-11 items-center gap-2 rounded-full bg-emerald-300 px-5 text-sm font-semibold text-slate-950 hover:bg-emerald-200"
            href={`/call?avatar=${activeAvatar.id}`}><Video size={17} /> Video call with {activeAvatar.name}</Link>
        )}
      </div>
      {!activeAvatar && <p role="status">{visionCamErr || "Loading companions..."}</p>}
      {/* Main Conversational Avatar Stage */}
      {activeAvatar && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left / Center Stage: Talking Portrait + Input Controls */}
          <div className="space-y-4 lg:col-span-7">
            <GlassCard className="overflow-hidden p-4">
              {/* Top Stage Bar */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wider ${stateBadgeColor}`}
                  >
                    {avatarState === "PROCESSING" && (
                      <ThinkingOrb state="shaping" size={20} theme="dark" aria-hidden="true" />
                    )}
                    {avatarState === "LISTENING" && (
                      <ThinkingOrb state="listening" size={20} theme="dark" aria-hidden="true" />
                    )}
                    {avatarState}
                  </span>
                  <span className="text-xs font-medium text-white">{activeAvatar.name}</span>
                  <select
                    value={activeAvatar.voiceId}
                    onChange={async (e) => {
                      const nextId = e.target.value;
                      const nextLabel =
                        e.target.options[e.target.selectedIndex]?.text || nextId;
                      await fetch("/api/avatar", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          id: activeAvatar.id,
                          voiceId: nextId,
                          voiceLabel: nextLabel,
                        }),
                      });
                      await loadAvatars();
                    }}
                    title="Choose speaking voice"
                    className="hidden max-w-[185px] truncate rounded-full border border-white/[0.1] bg-black/50 px-2.5 py-0.5 text-[11px] text-emerald-300 sm:block"
                  >
                    <optgroup label="Fast Laptop Voices (~0.5s)">
                      <option value="local_win_zira">Zira — Fast Laptop Female (~0.5s)</option>
                      <option value="local_win_david">David — Fast Laptop Male (~0.5s)</option>
                    </optgroup>
                    {localClones.length > 0 && (
                      <optgroup label="My Cloned Laptop Voices (~35s CPU)">
                        {localClones.map((c) => (
                          <option key={c.voice_id} value={c.voice_id}>
                            {c.name} (Clone · ~35s CPU)
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (visionCallActive) {
                        stopVisionCall();
                      } else {
                        void startVisionCall();
                      }
                    }}
                    title="Start hands-free live video call: your avatar sees your camera & hears your voice automatically"
                    className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                      visionCallActive
                        ? "border-rose-400/50 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
                        : "border-emerald-400/50 bg-emerald-400/20 text-emerald-200 hover:bg-emerald-400/30"
                    }`}
                  >
                    {visionCallActive ? (
                      <>
                        <PhoneOff className="h-3 w-3" /> End Vision Call
                      </>
                    ) : (
                      <>
                        <PhoneCall className="h-3 w-3" /> Live Vision Call
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleVisionCamera()}
                    title="Let your avatar see through your camera (objects in hand, handwritten questions, screens via qwen3-vl)"
                    className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      visionCamOn
                        ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-200"
                        : "border-white/[0.1] bg-white/[0.04] text-slate-300 hover:text-white"
                    }`}
                  >
                    {visionCamOn ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    <span>{visionCamOn ? "Camera ON" : "See Me"}</span>
                  </button>
                  <div className="glass-pill flex rounded-full border border-white/[0.08] p-0.5 text-[11px]">
                    <button
                      type="button"
                      disabled={visionCallActive || connecting}
                      onClick={() => setStageView("video")}
                      className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition ${
                        stageView === "video"
                          ? "bg-white text-slate-950"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      <Film className="h-3 w-3" /> Neural Sync
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setStageView("3d");
                      }}
                      className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition ${
                        stageView === "3d"
                          ? "bg-emerald-400 text-slate-950"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      <Box className="h-3 w-3" /> Live 3D
                    </button>
                  </div>
                  {avatarState === "SPEAKING" && (
                    <button
                      type="button"
                      onClick={interruptSpeech}
                      className="flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/20 px-3 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/30"
                    >
                      <Pause className="h-3 w-3" /> Interrupt
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    title={muted ? "Unmute" : "Mute"}
                    className="rounded-full border border-white/[0.1] bg-white/[0.04] p-1.5 text-slate-300 hover:text-white"
                  >
                    {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  </button>
                  {activeVideoUrl && (
                    <a
                      href={activeVideoUrl}
                      download
                      title="Download MP4"
                      className="rounded-full border border-white/[0.1] bg-white/[0.04] p-1.5 text-slate-300 hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {/* Central Stage: Side-by-Side Two-Card Video Call when Vision Camera is ON, otherwise Focused Twin Stage */}
              {visionCamOn ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {/* Left Card: Live User Camera + Mic Bar */}
                    <div className="relative flex aspect-[4/3] w-full flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-black">
                      <video
                        ref={visionVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className="h-full w-full scale-x-[-1] object-cover"
                      />

                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-zinc-950/80 border border-white/10 px-2.5 py-0.5 text-[10px] font-medium text-slate-200 backdrop-blur-md">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                        You · Live Camera
                      </div>
                      {/* Live microphone meter bar across bottom (same cue as Aria) */}
                      <div className="absolute inset-x-3 bottom-2.5 space-y-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/60 border border-white/10">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all duration-75"
                            style={{ width: `${visionCallActive ? (visionCallMuted ? 0 : Math.max(4, visionMicLevel)) : 0}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Right Card: EchoMimic Neural Sync Video + Live 3D Base */}
                    <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-white/[0.1] bg-black/60">
                      <Avatar3DViewer
                        avatarName={activeAvatar.name} devicePulse={usingDevice ? wordPulse : undefined}
                        photoUrl={portraitUrl(activeAvatar)}
                        landmarks={activeAvatar.landmarks}
                        state={stageView === "video" && avatarState === "SPEAKING" ? "IDLE" : avatarState}
                        expression={inferAvatarExpression(
                          visionCallActive && avatarState === "IDLE" ? "LISTENING" : avatarState,
                          visionCallActive ? turnText.reply : messages.filter((m) => m.role === "assistant").slice(-1)[0]?.text,
                          visionCallActive ? turnText.user : messages.filter((m) => m.role === "user").slice(-1)[0]?.text,
                        )}
                        expressionMode={expressionMode}
                        onExpressionModeChange={setExpressionMode}
                        speechCues={speechCues}
                        audioUrl={
                          stageView === "3d" && !liveCallStream && avatarState === "SPEAKING"
                            ? activeAudioUrl || activeVideoUrl || null
                            : null
                        }
                        liveMediaStream={stageView === "3d" ? liveCallStream : null}
                        muted={muted}
                        defaultStyle="photo3d"
                        onSpeakingChange={(speaking) => {
                          if (stageView !== "3d" || liveCallStream) return;
                          if (speaking) {
                            setAvatarState("SPEAKING");
                          } else if (avatarState === "SPEAKING") {
                            setAvatarState("IDLE");
                            setStatusNote(
                              visionCallActive
                                ? "Connected — Seeing and listening to you..."
                                : "Ready",
                            );
                          }
                        }}
                      />
                      {stageView === "video" && activeVideoUrl && avatarState === "SPEAKING" && (
                        <video
                          ref={videoRef}
                          src={activeVideoUrl}
                          poster={portraitUrl(activeAvatar)}
                          autoPlay
                          playsInline
                          muted={muted}
                          onCanPlay={() => setVideoReady(true)}
                          onPlaying={() => setVideoReady(true)}
                          onEnded={() => {
                            setVideoReady(false);
                            setAvatarState("IDLE");
                            setStatusNote(
                              visionCallActive
                                ? "Connected — Seeing and listening to you..."
                                : "Ready",
                            );
                          }}
                          className={`absolute inset-0 z-10 h-full w-full object-cover object-[center_25%] transition-opacity duration-200 ${
                            videoReady ? "opacity-100" : "opacity-0"
                          }`}
                        />
                      )}
                      {avatarState === "PROCESSING" && (
                        <div className="glass-pill absolute inset-x-4 bottom-12 z-30 flex items-center justify-center gap-2 rounded-full border border-white/[0.12] px-3 py-1.5 text-[11px] text-white">
                          <ThinkingOrb state="shaping" size={20} theme="dark" aria-hidden="true" />
                          <span>Seeing &amp; thinking...</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Centered Aria-style Call Pill Controls right below the two cards */}
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    {visionCallActive ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setVisionCallMuted((m) => !m)}
                          className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
                            visionCallMuted
                              ? "bg-amber-400 text-slate-950"
                              : "bg-emerald-400 text-slate-950 hover:bg-emerald-300"
                          }`}
                        >
                          {visionCallMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                          {visionCallMuted ? "Unmute Mic" : "Mute Mic"}
                        </button>
                        <button
                          type="button"
                          onClick={stopVisionCall}
                          className="flex items-center gap-1.5 rounded-full bg-rose-600 px-5 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                        >
                          <PhoneOff className="h-3.5 w-3.5" />
                          End Call
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void startVisionCall()}
                        className="flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-500 px-5 py-2 text-xs font-semibold text-slate-950 shadow-[0_6px_22px_rgba(52,211,153,0.28)] hover:brightness-110"
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        Start Hands-Free Vision Call
                      </button>
                    )}

                    <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <input
                        type="checkbox"
                        checked={proactiveQuiet}
                        onChange={(e) => setProactiveQuiet(e.target.checked)}
                      />
                      Comment if quiet
                    </label>
                  </div>
                </div>
              ) : (
                <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-white/[0.08] bg-black/50">
                  <Avatar3DViewer
                    avatarName={activeAvatar.name} devicePulse={usingDevice ? wordPulse : undefined}
                    photoUrl={portraitUrl(activeAvatar)}
                    landmarks={activeAvatar.landmarks}
                    state={stageView === "video" && avatarState === "SPEAKING" ? "IDLE" : avatarState}
                    expression={inferAvatarExpression(
                      avatarState,
                      messages.filter((m) => m.role === "assistant").slice(-1)[0]?.text,
                      messages.filter((m) => m.role === "user").slice(-1)[0]?.text,
                    )}
                    expressionMode={expressionMode}
                    onExpressionModeChange={setExpressionMode}
                    speechCues={speechCues}
                    audioUrl={
                      stageView === "3d" && !liveCallStream && avatarState === "SPEAKING"
                        ? activeAudioUrl || activeVideoUrl || null
                        : null
                    }
                    liveMediaStream={stageView === "3d" ? liveCallStream : null}
                    muted={muted}
                    defaultStyle="photo3d"
                    onSpeakingChange={(speaking) => {
                      if (stageView !== "3d" || liveCallStream) return;
                      if (speaking) {
                        setAvatarState("SPEAKING");
                      } else if (avatarState === "SPEAKING") {
                        setAvatarState("IDLE");
                        setStatusNote("Ready");
                      }
                    }}
                  />

                  {stageView === "video" && activeVideoUrl && avatarState === "SPEAKING" && (
                    <video
                      ref={videoRef}
                      src={activeVideoUrl}
                      poster={portraitUrl(activeAvatar)}
                      autoPlay
                      playsInline
                      muted={muted}
                      onCanPlay={() => setVideoReady(true)}
                      onPlaying={() => setVideoReady(true)}
                      onEnded={() => {
                        setVideoReady(false);
                        setAvatarState("IDLE");
                        setStatusNote("Ready");
                      }}
                      className={`absolute inset-0 z-10 h-full w-full object-cover object-[center_25%] transition-opacity duration-200 ${
                        videoReady ? "opacity-100" : "opacity-0"
                      }`}
                    />
                  )}

                  {callActive && (
                    <div className="glass-pill absolute bottom-12 left-3 z-30 flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-950/75 px-3 py-1 text-[11px] font-medium text-emerald-200 backdrop-blur-md">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                      <span>
                        LIVE CALL · {Math.floor(callElapsedSecs / 60)}:
                        {String(callElapsedSecs % 60).padStart(2, "0")}
                      </span>
                      <button
                        type="button"
                        onClick={toggleCallMicMute}
                        className="ml-1 rounded-full bg-white/10 p-1 hover:bg-white/20"
                        title={micMuted ? "Unmute mic" : "Mute mic"}
                      >
                        {micMuted ? <MicOff className="h-3 w-3 text-rose-300" /> : <Mic className="h-3 w-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={endLiveAvatarCall}
                        className="ml-0.5 flex items-center gap-1 rounded-full bg-rose-500/80 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-500"
                      >
                        <PhoneOff className="h-2.5 w-2.5" /> End
                      </button>
                    </div>
                  )}

                  {avatarState === "PROCESSING" && (
                    <div className="glass-pill absolute inset-x-6 bottom-4 z-30 flex items-center justify-center gap-3 rounded-full border border-white/[0.12] px-4 py-2.5 text-xs text-white">
                      <ThinkingOrb state="shaping" size={20} theme="dark" aria-hidden="true" />
                      <span>{statusNote || "Generating voice & neural lip-sync..."}</span>
                    </div>
                  )}

                  {stageView === "video" && activeVideoUrl && avatarState !== "SPEAKING" && avatarState !== "PROCESSING" && (
                    <button
                      type="button"
                      onClick={() => playVideoUrl(activeVideoUrl, "Replaying last clip", activeAudioUrl, speechCues)}
                      className="glass-pill absolute bottom-4 right-4 flex items-center gap-1.5 rounded-full border border-white/[0.15] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/15"
                    >
                      <Play className="h-3 w-3 fill-current" /> Replay Video
                    </button>
                  )}
                </div>
              )}

              {(cameraError || visionCamErr) && (
                <p className="mt-1.5 text-center text-[11px] text-rose-400">{cameraError || visionCamErr}</p>
              )}
              {statusNote && avatarState !== "PROCESSING" && (
                <p className="mt-2.5 text-center text-[11px] text-slate-400">{statusNote}</p>
              )}
              {lastMemoriesUsed.length > 0 && (
                <p className="mt-1 text-center text-[11px] text-emerald-400">
                  Recalled memories: {lastMemoriesUsed.join(", ")}
                </p>
              )}
              {errorMsg && (
                <p className="mt-2 text-center text-xs text-rose-400">{errorMsg}</p>
              )}
            </GlassCard>

            {/* Unified Prompt / Conversation Controls */}
            <GlassCard className="p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="glass-pill flex flex-wrap rounded-full border border-white/[0.08] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setInteractionMode("text_chat")}
                    className={`rounded-full px-3 py-1 font-medium transition ${
                      interactionMode === "text_chat"
                        ? "bg-white text-slate-950"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    Text &amp; Vision Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setInteractionMode("prompt_lipsync")}
                    className={`rounded-full px-3 py-1 font-medium transition ${
                      interactionMode === "prompt_lipsync"
                        ? "bg-white text-slate-950"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    Speak Prompt
                  </button>
                  <button
                    type="button"
                    onClick={() => setInteractionMode("voice_chat")}
                    className={`rounded-full px-3 py-1 font-medium transition ${
                      interactionMode === "voice_chat"
                        ? "bg-white text-slate-950"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    Live Mic
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {interactionMode === "prompt_lipsync" && (
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={speakVerbatim}
                        onChange={(e) => setSpeakVerbatim(e.target.checked)}
                      />
                      Speak exact prompt words
                    </label>
                  )}

                  {stageView === "video" && (
                    <label
                      className="flex items-center gap-1.5 text-[11px] text-slate-300"
                      title="Runs GFPGANv1.4 neural face restoration on each frame (higher sharpness, ~1.9s/frame on CPU)"
                    >
                      <input
                        type="checkbox"
                        checked={hqEnhance}
                        onChange={(e) => setHqEnhance(e.target.checked)}
                      />
                      HD Face Restore
                    </label>
                  )}
                </div>

                {interactionMode === "voice_chat" && (
                  <select
                    value={sttLanguage}
                    onChange={(e) => setSttLanguage(e.target.value)}
                    className="rounded-full border border-white/[0.1] bg-black/40 px-2.5 py-1 text-[11px] text-white"
                  >
                    <option value="en">Mic: English (Local Whisper)</option>
                    <option value="hi">Mic: Hindi</option>
                    <option value="doi">Mic: Dogri</option>
                  </select>
                )}
              </div>

              <div className="space-y-2.5">
                  {interactionMode === "text_chat" && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(visionCamOn
                        ? [...counsellingStarters.slice(0, 2), "Can you look at this timetable and help me plan my week?"]
                        : counsellingStarters).map(q => (
                        <button
                          key={q}
                          type="button"
                          disabled={avatarState === "PROCESSING"}
                          onClick={() => {
                            setPromptInput(q);
                            promptField.current?.focus();
                          }}
                          className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-400/20 disabled:opacity-40"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  )}

                  <form onSubmit={handleSendText} className="flex items-end gap-2.5">
                    <button
                      type="button"
                      onClick={toggleVoiceConversation}
                      disabled={avatarState === "PROCESSING"}
                      title="Click Mic to Ask by Voice (Automatically sees Camera Eye if enabled!)"
                      className={`flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-xs font-semibold transition ${
                        recording
                          ? "bg-rose-600 text-white shadow-lg shadow-rose-500/30"
                          : "border border-white/[0.12] bg-white/[0.06] text-white hover:bg-white/[0.12]"
                      }`}
                    >
                      {recording ? (
                        <>
                          <ThinkingOrb state="listening" size={20} theme="dark" aria-hidden="true" />
                          <span>Stop ({recSecs}s)</span>
                        </>
                      ) : (
                        <>
                          <Mic className="h-4 w-4 text-emerald-400" />
                          <span className="hidden sm:inline">Speak</span>
                        </>
                      )}
                    </button>

                    <textarea
                      ref={promptField}
                      rows={2}
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendText();
                        }
                      }}
                      placeholder={
                        interactionMode === "prompt_lipsync"
                          ? "Enter exact words for your avatar to say in lip-sync mode..."
                          : visionCamOn
                            ? "What’s on your mind? You can also ask about something on camera."
                            : "What’s on your mind?"
                      }
                      className="flex-1 resize-none rounded-2xl border border-white/[0.08] bg-black/35 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500/50 focus:outline-none"
                    />

                    <button
                      type="submit"
                      disabled={avatarState === "PROCESSING" || !promptInput.trim()}
                      className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-500 px-5 text-xs font-semibold text-slate-950 shadow-[0_6px_22px_rgba(52,211,153,0.25)] transition hover:brightness-110 disabled:opacity-40"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{interactionMode === "prompt_lipsync" ? "Lip-Sync" : "Ask"}</span>
                    </button>
                  </form>
                </div>
            </GlassCard>
          </div>

          {/* Right Column: Transcript + Personal Memories + Optional WebRTC Call */}
          <div className="space-y-4 lg:col-span-5">
            {/* Transcript */}
            <GlassCard className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Conversation Transcript</h3>
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      const response = await fetch(
                        `/api/avatar/conversations?avatarId=${encodeURIComponent(activeAvatar.id)}`,
                        { method: "DELETE" },
                      );
                      if (response.ok) {
                        setMessages([]);
                        onHistoryChanged?.();
                      }
                    }}
                    className="text-[11px] text-slate-500 hover:text-slate-300"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                {messages.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No turns yet. Send a prompt or tap the microphone to start talking.
                  </p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-2xl border px-3.5 py-2.5 text-xs ${
                        m.role === "user"
                          ? "ml-6 border-white/[0.08] bg-white/[0.04] text-slate-200"
                          : "mr-4 border-emerald-500/20 bg-emerald-500/5 text-slate-100"
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
                        <span className="font-semibold uppercase tracking-wider">
                          {m.role === "user" ? "You" : activeAvatar.name}
                        </span>
                        {(m.videoUrl || m.audioUrl || m.role === "assistant") && (
                          <button
                            type="button"
                            onClick={() =>
                              m.videoUrl || m.audioUrl ? playVideoUrl(m.videoUrl || "", "Replaying clip", m.audioUrl, m.speechCues) : playDeviceReply(m.text)
                            }
                            className="flex items-center gap-1 text-emerald-300 hover:underline"
                          >
                            <Play className="h-2.5 w-2.5 fill-current" /> Play Clip
                          </button>
                        )}
                      </div>
                      <p className="leading-relaxed">{m.text}</p>
                    </div>
                  ))
                )}
              </div>
            </GlassCard>

            {/* Personal Memories (RAG Context) */}
            <GlassCard className="p-5">
              <button
                type="button"
                onClick={() => setShowMemoriesPanel((s) => !s)}
                className="flex w-full items-center justify-between text-left"
              >
                <div className="flex items-center gap-2">
                  <Brain className="h-4 w-4 text-emerald-400" />
                  <span className="text-sm font-semibold text-white">
                    Personal Memories ({memories.length})
                  </span>
                </div>
                {showMemoriesPanel ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                )}
              </button>

              {showMemoriesPanel && (
                <div className="mt-4 space-y-3">
                  <form onSubmit={handleAddMemory} className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={memTitle}
                        onChange={(e) => setMemTitle(e.target.value)}
                        placeholder="Memory title (e.g. Last month project)"
                        className="rounded-xl border border-white/[0.08] bg-black/35 px-3 py-1.5 text-xs text-white"
                      />
                      <input
                        value={memTags}
                        onChange={(e) => setMemTags(e.target.value)}
                        placeholder="Tags (work, echoself)"
                        className="rounded-xl border border-white/[0.08] bg-black/35 px-3 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={memContent}
                        onChange={(e) => setMemContent(e.target.value)}
                        placeholder="Fact to remember accurately..."
                        className="flex-1 rounded-xl border border-white/[0.08] bg-black/35 px-3 py-1.5 text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={savingMem}
                        className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                      >
                        Save
                      </button>
                    </div>
                  </form>

                  <div className="max-h-40 space-y-1.5 overflow-y-auto">
                    {memories.map((mem) => (
                      <div
                        key={mem.id}
                        className="flex items-start justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/25 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-white">{mem.title}:</span>{" "}
                          <span className="text-slate-300">{mem.content}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemory(mem.id)}
                          className="shrink-0 text-slate-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </GlassCard>

          </div>
        </div>
      )}
    </div>
  );
}
