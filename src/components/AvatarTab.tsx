"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Award,
  Box,
  Brain,
  Camera,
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
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import { ThinkingOrb } from "thinking-orbs";
import type {
  AvatarMessage,
  AvatarProfile,
  DgxVoiceClone,
  DgxVoicePreset,
  LocalVoiceClone,
  PersonalMemory,
} from "@/lib/types";
import { Avatar3DViewer } from "./Avatar3DViewer";
import { GlassCard } from "./FlashlightCard";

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
  localClones: LocalVoiceClone[];
  dgxClones: DgxVoiceClone[];
  dgxPresets: DgxVoicePreset[];
}

export default function AvatarTab({
  localClones,
  dgxClones,
  dgxPresets,
}: AvatarTabProps) {
  const [avatars, setAvatars] = useState<AvatarProfile[]>([]);
  const [activeAvatarId, setActiveAvatarId] = useState<string>("");
  const [memories, setMemories] = useState<PersonalMemory[]>([]);
  const [messages, setMessages] = useState<AvatarMessage[]>([]);

  // Interaction state
  const [avatarState, setAvatarState] = useState<AvatarState>("IDLE");
  const [interactionMode, setInteractionMode] = useState<InteractionMode>("text_chat");
  const [promptInput, setPromptInput] = useState("");
  const [speakVerbatim, setSpeakVerbatim] = useState(true);
  const [sttLanguage, setSttLanguage] = useState("en");
  const [stageView, setStageView] = useState<"video" | "3d">("3d");
  const [hqEnhance, setHqEnhance] = useState(false);
  const [activeVideoUrl, setActiveVideoUrl] = useState<string>("");
  const [activeAudioUrl, setActiveAudioUrl] = useState<string>("");
  const [muted, setMuted] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [lastMemoriesUsed, setLastMemoriesUsed] = useState<string[]>([]);

  // Live Vision Camera & Hands-Free Two-Way Video Call ("Sees & Hears You, Live")
  const [visionCamOn, setVisionCamOn] = useState(false);
  const [visionCamErr, setVisionCamErr] = useState("");
  const [visionCallActive, setVisionCallActive] = useState(false);
  const [visionCallMuted, setVisionCallMuted] = useState(false);
  const [visionMicLevel, setVisionMicLevel] = useState(0);
  const [proactiveQuiet, setProactiveQuiet] = useState(true);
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
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);

  // Create Avatar modal/panel
  const [showCreator, setShowCreator] = useState(false);
  const [newName, setNewName] = useState("");
  const [newVoiceId, setNewVoiceId] = useState("");
  const [newPersonality, setNewPersonality] = useState(
    "You are warm, articulate, concise, and helpful—reflecting my own speaking style and saved memories.",
  );
  const [newSpeed, setNewSpeed] = useState(1.0);
  const [newPhoto, setNewPhoto] = useState<File | null>(null);
  const [newPhotoPreview, setNewPhotoPreview] = useState("");
  const [newExtras, setNewExtras] = useState<File[]>([]);
  const [genSample, setGenSample] = useState(true);
  const [creatingAvatar, setCreatingAvatar] = useState(false);
  const [creatorError, setCreatorError] = useState("");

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
    "You are a warm, smart conversational AI assistant. Answer any question naturally and directly in 2 crisp spoken sentences without interviewing the user. Do not make up personal memories.",
  );
  const [callFirstLine, setCallFirstLine] = useState(
    "Hey! I am your EchoSelf companion. Ask me anything whenever you are ready.",
  );
  const [callSttHint, setCallSttHint] = useState(
    "Everyday conversation, AI assistant, coding, science, general questions.",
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
    if (res.ok) {
      const data = (await res.json()) as { avatars?: AvatarProfile[] };
      const list = data.avatars || [];
      setAvatars(list);
      if (list.length > 0) {
        setActiveAvatarId((prev) => (prev && list.some((a) => a.id === prev) ? prev : list[0].id));
        setActiveVideoUrl((prev) => prev || list[0].sampleVideoUrl || "");
      } else {
        setShowCreator(true);
      }
    }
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
    }
  }, []);

  useEffect(() => {
    void loadAvatars();
    void loadMemories();
  }, [loadAvatars, loadMemories]);

  useEffect(() => {
    if (activeAvatar?.id) {
      void loadConversations(activeAvatar.id);
    }
  }, [activeAvatar?.id, loadConversations]);

  useEffect(() => {
    if (!newVoiceId) {
      if (localClones.length > 0) setNewVoiceId(localClones[0].voice_id);
      else setNewVoiceId("hf_beta");
    }
  }, [localClones, newVoiceId]);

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
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
    setAvatarState("INTERRUPTED");
    setStatusNote("Interrupted — ready for your next turn");
  };

  const playVideoUrl = (url: string, note = "", audioUrl?: string) => {
    setActiveVideoUrl(url);
    if (audioUrl) {
      setActiveAudioUrl(audioUrl);
    } else if (url) {
      setActiveAudioUrl(url);
    }
    setAvatarState("SPEAKING");
    setStatusNote(note || "Speaking with synchronized lip movement");
    setTimeout(() => {
      if (videoRef.current) {
        videoRef.current.currentTime = 0;
        void videoRef.current.play().catch(() => {});
      }
    }, 80);
  };

  // --- Live Camera Capture helpers ---
  const stopCamera = useCallback(() => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (camVideoRef.current) {
      camVideoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  const startCamera = async () => {
    setCameraError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        audio: false,
      });
      camStreamRef.current = stream;
      setCameraOpen(true);
    } catch {
      setCameraError("Camera access denied or no webcam detected.");
    }
  };

  useEffect(() => {
    if (cameraOpen && camVideoRef.current && camStreamRef.current) {
      camVideoRef.current.srcObject = camStreamRef.current;
      void camVideoRef.current.play().catch(() => {});
    }
  }, [cameraOpen]);

  useEffect(() => {
    return () => {
      if (camStreamRef.current) {
        camStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const captureCameraPhoto = () => {
    const vid = camVideoRef.current;
    if (!vid || vid.videoWidth === 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = vid.videoWidth;
    canvas.height = vid.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Mirror horizontally to match preview orientation naturally
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera_portrait_${Date.now()}.jpg`, { type: "image/jpeg" });
        handlePhotoSelect(file);
        stopCamera();
      },
      "image/jpeg",
      0.94,
    );
  };

  // --- Create Avatar ---
  const handlePhotoSelect = (file: File | null) => {
    setNewPhoto(file);
    if (!file) {
      setNewPhotoPreview("");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setNewPhotoPreview(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const handleCreateAvatar = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatorError("");
    if (!newName.trim()) {
      setCreatorError("Enter a name for your digital avatar.");
      return;
    }
    if (!newPhoto) {
      setCreatorError("Upload a clear front-facing photograph.");
      return;
    }

    setCreatingAvatar(true);
    try {
      const fd = new FormData();
      fd.set("name", newName.trim());
      fd.set("photo", newPhoto);
      for (const ex of newExtras) fd.append("extra_photos", ex);
      fd.set("voiceId", newVoiceId || "hf_beta");
      const vLabel =
        localClones.find((c) => c.voice_id === newVoiceId)?.name ||
        dgxClones.find((c) => c.voice_id === newVoiceId)?.name ||
        dgxPresets.find((p) => p.id === newVoiceId)?.label ||
        newVoiceId;
      fd.set("voiceLabel", vLabel);
      fd.set("personalityPrompt", newPersonality.trim());
      fd.set("speakingSpeed", String(newSpeed));
      fd.set("generateSample", String(genSample));
      fd.set("hqEnhance", String(hqEnhance));

      const res = await fetch("/api/avatar", { method: "POST", body: fd });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        avatar?: AvatarProfile;
      };
      if (!res.ok || !json.ok || !json.avatar) {
        throw new Error(json.error || "Could not create avatar");
      }

      setNewName("");
      setNewPhoto(null);
      setNewPhotoPreview("");
      setNewExtras([]);
      setShowCreator(false);
      await loadAvatars();
      setActiveAvatarId(json.avatar.id);
      if (json.avatar.sampleVideoUrl) {
        playVideoUrl(json.avatar.sampleVideoUrl, "Sample preview generated");
      }
    } catch (err) {
      setCreatorError(err instanceof Error ? err.message : "Failed to create avatar");
    } finally {
      setCreatingAvatar(false);
    }
  };

  const handleDeleteAvatar = async (id: string) => {
    await fetch(`/api/avatar?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    setActiveVideoUrl("");
    await loadAvatars();
  };

  const captureVisionFrameDataUrl = (): string => {
    const v = visionVideoRef.current;
    if (!visionStreamRef.current || !v || v.videoWidth === 0) return "";
    const maxW = 640;
    const scale = Math.min(1, maxW / v.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(64, Math.round(v.videoWidth * scale));
    canvas.height = Math.max(64, Math.round(v.videoHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.84);
  };

  const stopVisionCall = useCallback(() => {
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
  }, []);

  const toggleVisionCamera = async () => {
    setVisionCamErr("");
    if (visionCamOn) {
      stopVisionCall();
      visionStreamRef.current?.getTracks().forEach((t) => t.stop());
      visionStreamRef.current = null;
      if (visionVideoRef.current) visionVideoRef.current.srcObject = null;
      setVisionCamOn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      visionStreamRef.current = stream;
      setVisionCamOn(true);
    } catch {
      setVisionCamErr("Could not access camera for visual QA.");
    }
  };

  const startVisionCall = async () => {
    if (!activeAvatar) return;
    setVisionCamErr("");
    setErrorMsg("");

    try {
      setStageView("3d");
      setInteractionMode("text_chat");

      // Open webcam if not already running
      let camStream = visionStreamRef.current;
      if (!camStream || camStream.getVideoTracks().every((t) => t.readyState === "ended")) {
        camStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
          audio: false,
        });
        visionStreamRef.current = camStream;
      }
      setVisionCamOn(true);

      // Open echo-cancelled mic stream for hands-free VAD
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      vadMicStreamRef.current = micStream;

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
      setVisionCallMuted(false);
      setStatusNote("Connected — Seeing and listening to you...");

      const timeBuf = new Uint8Array(analyser.fftSize);
      let heardSpeech = false;
      let speechFrames = 0;
      let recStartAt = 0;
      let lastSpeechAt = 0;
      let lastActivityAt = performance.now();
      let ambientFloor = 0.012;
      let chunks: Blob[] = [];
      let discardOnStop = false;

      const launchRecorder = () => {
        if (!visionCallActiveRef.current || !vadMicStreamRef.current) return;
        if (vadRecRef.current && vadRecRef.current.state !== "inactive") return;

        const rec = new MediaRecorder(vadMicStreamRef.current);
        chunks = [];
        heardSpeech = false;
        speechFrames = 0;
        discardOnStop = false;
        recStartAt = performance.now();

        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };

        rec.onstop = async () => {
          vadRecRef.current = null;
          if (!visionCallActiveRef.current) return;
          if (discardOnStop || chunks.length === 0) {
            setTimeout(launchRecorder, 80);
            return;
          }
          const blob = new Blob(chunks, { type: "audio/webm" });
          if (blob.size < 900) {
            setTimeout(launchRecorder, 80);
            return;
          }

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
            if (camFrame) fd.set("cameraFrameDataUrl", camFrame);
            fd.set("audio_file", new File([blob], "live_turn.webm", { type: "audio/webm" }));

            const res = await fetch("/api/avatar/conversation", { method: "POST", body: fd });
            const json = (await res.json()) as {
              ok?: boolean;
              emptySpeech?: boolean;
              assistantMessage?: AvatarMessage;
              ttsLatencyMs?: number;
            };

            if (!visionCallActiveRef.current) return;
            if (json.ok && !json.emptySpeech && json.assistantMessage?.audioUrl) {
              lastActivityAt = performance.now();
              await loadConversations(activeAvatar.id);
              playVideoUrl(
                "",
                `Connected — Speaking (${((json.ttsLatencyMs || 0) / 1000).toFixed(1)}s)...`,
                json.assistantMessage.audioUrl,
              );
            } else {
              setAvatarState("IDLE");
              setStatusNote("Connected — Seeing and listening to you...");
            }
          } catch {
            if (visionCallActiveRef.current) {
              setAvatarState("IDLE");
              setStatusNote("Connected — Listening again...");
            }
          } finally {
            visionCallBusyRef.current = false;
            lastActivityAt = performance.now();
            setTimeout(launchRecorder, 180);
          }
        };

        rec.start(250);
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
          if (vadRecRef.current && vadRecRef.current.state === "recording" && !heardSpeech) {
            discardOnStop = true;
            vadRecRef.current.stop();
          }
          return;
        }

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
            setStatusNote("Hearing you speak...");
          }
        } else {
          speechFrames = Math.max(0, speechFrames - 1);
        }

        // End speech turn after 850ms pause or 9.5s max turn
        if (
          heardSpeech &&
          vadRecRef.current?.state === "recording" &&
          (now - lastSpeechAt > 850 || now - recStartAt > 9500)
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
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  avatarId: activeAvatar.id,
                  proactiveCheck: true,
                  renderVideo: false,
                  cameraFrameDataUrl: camFrame,
                }),
              });
              const json = (await res.json()) as { ok?: boolean; assistantMessage?: AvatarMessage };
              if (visionCallActiveRef.current && json.ok && json.assistantMessage?.audioUrl) {
                await loadConversations(activeAvatar.id);
                playVideoUrl("", "Connected — Commenting on camera...", json.assistantMessage.audioUrl);
              } else if (visionCallActiveRef.current) {
                setAvatarState("IDLE");
              }
            } catch {
              if (visionCallActiveRef.current) setAvatarState("IDLE");
            } finally {
              visionCallBusyRef.current = false;
              lastActivityAt = performance.now();
            }
          }
        }
      }, 60);
    } catch {
      stopVisionCall();
      setVisionCamErr("Camera and microphone permissions are needed for the live video call.");
    }
  };

  useEffect(() => {
    if (visionCamOn && visionVideoRef.current && visionStreamRef.current) {
      visionVideoRef.current.srcObject = visionStreamRef.current;
      void visionVideoRef.current.play().catch(() => undefined);
    }
  }, [visionCamOn, visionCallActive]);

  useEffect(() => {
    return () => {
      stopVisionCall();
      visionStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [stopVisionCall]);

  // --- Mode: Prompt Lip-Sync OR Text/Vision Chat ---
  const handleSendText = async (e?: React.FormEvent, overrideText?: string) => {
    if (e) e.preventDefault();
    const messageToSend = (overrideText ?? promptInput).trim();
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
          videoUrl?: string;
          ttsLatencyMs?: number;
          lipSyncLatencyMs?: number;
        };
        if (!res.ok || !json.ok || (!json.videoUrl && !json.audioUrl)) {
          throw new Error(json.error || "Lip-sync generation failed");
        }
        await loadConversations(activeAvatar.id);
        playVideoUrl(
          json.videoUrl || "",
          wantVideo
            ? `Voice ${((json.ttsLatencyMs || 0) / 1000).toFixed(1)}s · Lip-sync ${((json.lipSyncLatencyMs || 0) / 1000).toFixed(1)}s`
            : `Voice ready (${((json.ttsLatencyMs || 0) / 1000).toFixed(1)}s) · 3D Live Sync`,
          json.audioUrl,
        );
      } else {
        const wantVideo = stageView === "video";
        const cameraFrameDataUrl = captureVisionFrameDataUrl();
        setStatusNote(
          cameraFrameDataUrl
            ? "Looking through your camera (qwen3-vl:8b-instruct) & thinking..."
            : wantVideo
              ? "Retrieving memories, thinking & animating portrait..."
              : "Thinking & synthesizing instant 3D companion speech...",
        );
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
          sawCamera?: boolean;
          assistantMessage?: AvatarMessage;
          memoriesUsed?: PersonalMemory[];
          ttsLatencyMs?: number;
          lipSyncLatencyMs?: number;
        };
        if (!res.ok || !json.ok || !json.assistantMessage) {
          throw new Error(json.error || "Conversation failed");
        }
        if (!overrideText) setPromptInput("");
        setLastMemoriesUsed((json.memoriesUsed || []).map((m) => m.title));
        await loadConversations(activeAvatar.id);
        if (json.assistantMessage.videoUrl || json.assistantMessage.audioUrl) {
          playVideoUrl(
            json.assistantMessage.videoUrl || "",
            wantVideo
              ? `Reply synced (${((json.lipSyncLatencyMs || 0) / 1000).toFixed(1)}s render)`
              : `${json.sawCamera ? "Saw camera · " : ""}3D reply ready (${((json.ttsLatencyMs || 0) / 1000).toFixed(1)}s voice)`,
            json.assistantMessage.audioUrl,
          );
        } else {
          setAvatarState("IDLE");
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
          await loadConversations(activeAvatar.id);
          if (json.assistantMessage.videoUrl || json.assistantMessage.audioUrl) {
            playVideoUrl(
              json.assistantMessage.videoUrl || "",
              wantVideo
                ? `Voice reply synced (${((json.lipSyncLatencyMs || 0) / 1000).toFixed(1)}s render)`
                : `${json.sawCamera ? "Saw camera · " : ""}3D reply ready (${((json.ttsLatencyMs || 0) / 1000).toFixed(1)}s voice)`,
              json.assistantMessage.audioUrl,
            );
          } else {
            setAvatarState("IDLE");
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
        `You are ${avName}, a warm, knowledgeable conversational AI companion. Answer any question directly, explain concepts clearly, and hold a natural back-and-forth conversation in 2 crisp spoken sentences without interviewing the user.${memBrief ? ` Helpful context: ${memBrief}.` : ""} When the caller says goodbye, thank them and write [[END_CALL]].`,
      );
      setCallFirstLine(
        `Hey! I am ${avName}, your conversational companion. Ask me anything whenever you are ready!`,
      );
      setCallSttHint("General conversation, coding, study help, science, quick answers.");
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
        `${activeAvatar?.personalityPrompt || "You are a warm digital twin."} Personal memories to reference accurately (never invent memories): ${memBrief || "None saved yet"}. Keep every spoken answer to two short sentences. When the caller says goodbye, thank them and write [[END_CALL]].`,
      );
      setCallFirstLine(
        `Hey! This is ${avName} speaking live. What would you like to talk about today?`,
      );
      setCallSttHint(`Personal digital twin chat for ${avName}.`);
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
      if (!activeAvatar.landmarks) {
        await fetch("/api/avatar", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: activeAvatar.id, refreshLandmarks: true }),
        });
        await loadAvatars();
      }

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

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow text-emerald-400/90">Conversational Digital Twin</p>
          <h2 className="display-title mt-1.5 text-3xl font-semibold text-white">Digital Avatar</h2>
          <p className="mt-1.5 max-w-xl text-sm text-slate-400">
            Upload your photo and speak any prompt—or have live memory-grounded conversations—in
            synchronized lip-sync mode.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {avatars.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => {
                setActiveAvatarId(a.id);
                setActiveVideoUrl(a.sampleVideoUrl || "");
                setAvatarState("IDLE");
              }}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                activeAvatar?.id === a.id
                  ? "border-emerald-400/50 bg-emerald-400/15 text-white"
                  : "border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white"
              }`}
            >
              <img
                src={`/api/uploads/${a.photoFileName}`}
                alt={a.name}
                className="h-5 w-5 rounded-full object-cover"
              />
              <span>{a.name}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowCreator((s) => !s)}
            className="flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.06] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/[0.12]"
          >
            <Plus className="h-3.5 w-3.5" /> New Avatar
          </button>
        </div>
      </div>

      {/* Avatar Creation Workflow */}
      {showCreator && (
        <GlassCard className="p-6">
          <form onSubmit={handleCreateAvatar} className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="eyebrow text-emerald-400">Avatar Setup</p>
                <h3 className="mt-1 text-base font-semibold text-white">
                  Create Your Photorealistic Twin
                </h3>
              </div>
              {avatars.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowCreator(false)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Close
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
              {/* Step 1: Photograph Upload or Live Camera Capture */}
              <div className="space-y-3 md:col-span-5">
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.14] bg-black/30 p-5 text-center">
                  {cameraOpen ? (
                    <div className="relative mb-3 w-full max-w-[260px] overflow-hidden rounded-2xl border border-emerald-400/40 bg-black">
                      <video
                        ref={camVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className="aspect-[4/3] w-full scale-x-[-1] object-cover"
                      />
                      {/* Guided head-and-shoulders oval overlay */}
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div className="h-[72%] w-[48%] rounded-full border-2 border-dashed border-emerald-400/65 shadow-[0_0_0_999px_rgba(0,0,0,0.35)]" />
                      </div>
                      <p className="pointer-events-none absolute bottom-1.5 inset-x-0 text-[10px] font-medium text-emerald-200 drop-shadow">
                        Center your face inside the oval
                      </p>
                    </div>
                  ) : newPhotoPreview ? (
                    <img
                      src={newPhotoPreview}
                      alt="Avatar preview"
                      className="mb-3 h-40 w-40 rounded-2xl object-cover shadow-lg"
                    />
                  ) : (
                    <div className="mb-3 flex h-24 w-24 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03] text-slate-400">
                      <UserCheck className="h-8 w-8" />
                    </div>
                  )}

                  {cameraOpen ? (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={captureCameraPhoto}
                        className="flex items-center gap-1.5 rounded-full bg-emerald-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-300"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        Capture Portrait
                      </button>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="rounded-full border border-white/[0.15] px-3.5 py-2 text-xs text-slate-300 hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={startCamera}
                        className="flex items-center gap-1.5 rounded-full bg-emerald-400/90 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-300"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        Live Camera
                      </button>
                      <label className="flex cursor-pointer items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-slate-200">
                        <Upload className="h-3.5 w-3.5" />
                        {newPhoto ? "Change File" : "Upload Photo"}
                        <input
                          type="file"
                          accept=".png,.jpg,.jpeg,.webp,image/*"
                          onChange={(e) => handlePhotoSelect(e.target.files?.[0] || null)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  )}

                  {cameraError && (
                    <p className="mt-2 text-[11px] text-rose-400">{cameraError}</p>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const canvas = document.createElement("canvas");
                      canvas.width = 320;
                      canvas.height = 320;
                      const ctx = canvas.getContext("2d");
                      if (!ctx) return;
                      const grad = ctx.createRadialGradient(160, 140, 20, 160, 160, 160);
                      grad.addColorStop(0, "#10b981");
                      grad.addColorStop(1, "#09090b");
                      ctx.fillStyle = grad;
                      ctx.fillRect(0, 0, 320, 320);
                      ctx.fillStyle = "#ecfdf5";
                      ctx.beginPath();
                      ctx.arc(160, 128, 44, 0, Math.PI * 2);
                      ctx.fill();
                      ctx.beginPath();
                      ctx.ellipse(160, 245, 76, 56, 0, Math.PI, Math.PI * 2);
                      ctx.fill();
                      canvas.toBlob((blob) => {
                        if (!blob) return;
                        handlePhotoSelect(
                          new File([blob], "animated_companion.png", { type: "image/png" }),
                        );
                        setGenSample(false);
                        if (!newName.trim()) setNewName("EchoSelf Companion");
                      }, "image/png");
                    }}
                    className="mt-2.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-400/20"
                  >
                    Or use Animated 3D Character (No Photo Needed)
                  </button>

                  <p className="mt-2 text-[11px] text-slate-400">
                    Capture live, upload a portrait, or start directly with an Animated 3D character.
                  </p>

                  <label className="mt-3 cursor-pointer text-[11px] text-slate-400 hover:text-slate-200">
                    + Add optional angle photos ({newExtras.length} selected)
                    <input
                      type="file"
                      multiple
                      accept=".png,.jpg,.jpeg,.webp,image/*"
                      onChange={(e) => setNewExtras(Array.from(e.target.files || []))}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Step 2: Identity, Voice & Personality */}
              <div className="space-y-3.5 md:col-span-7">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Avatar Name
                    </label>
                    <input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g., Raghu Twin"
                      className="w-full rounded-xl border border-white/[0.08] bg-black/35 px-3.5 py-2 text-sm text-white placeholder:text-slate-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">Voice</label>
                    <select
                      value={newVoiceId}
                      onChange={(e) => setNewVoiceId(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.08] bg-black/40 px-3 py-2 text-xs text-white"
                    >
                      {localClones.length > 0 && (
                        <optgroup label="My Private Laptop Voices (Offline)">
                          {localClones.map((c) => (
                            <option key={c.voice_id} value={c.voice_id}>
                              {c.name} (Private)
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {dgxClones.length > 0 && (
                        <optgroup label="Cloned Cloud Voices">
                          {dgxClones.map((c) => (
                            <option key={c.voice_id} value={c.voice_id}>
                              {c.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label="Studio Voices">
                        {(dgxPresets.length > 0
                          ? dgxPresets
                          : [
                              { id: "hf_beta", label: "Beta — Indian English", backend: "kokoro" as const },
                              { id: "hm_omega", label: "Omega — Indian English Male", backend: "kokoro" as const },
                              { id: "af_heart", label: "Heart — American English", backend: "kokoro" as const },
                              { id: "hi_divya", label: "Divya — Hindi", backend: "indic" as const },
                            ]
                        ).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label || p.name || p.id}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Personality &amp; Speaking Style
                  </label>
                  <textarea
                    rows={2}
                    value={newPersonality}
                    onChange={(e) => setNewPersonality(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-black/35 px-3.5 py-2 text-xs text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <span>Speed ({newSpeed.toFixed(2)}x)</span>
                    <input
                      type="range"
                      min={0.8}
                      max={1.25}
                      step={0.05}
                      value={newSpeed}
                      onChange={(e) => setNewSpeed(Number(e.target.value))}
                      className="accent-emerald-400"
                    />
                  </label>

                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={genSample}
                      onChange={(e) => setGenSample(e.target.checked)}
                    />
                    Render talking preview clip
                  </label>
                </div>

                {creatorError && <p className="text-xs text-rose-400">{creatorError}</p>}

                <button
                  type="submit"
                  disabled={creatingAvatar}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_8px_28px_rgba(52,211,153,0.25)] hover:brightness-110 disabled:opacity-50"
                >
                  {creatingAvatar ? (
                    <>
                      <ThinkingOrb state="shaping" size={20} theme="light" aria-hidden="true" />
                      Building &amp; Rendering Sample...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Approve &amp; Save Avatar
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </GlassCard>
      )}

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
                  <span className="hidden items-center gap-1 text-[11px] text-slate-400 sm:flex">
                    <ShieldCheck className="h-3 w-3 text-emerald-400" />
                    {activeAvatar.voiceLabel || activeAvatar.voiceId}
                  </span>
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
                    onClick={toggleVisionCamera}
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
                      onClick={() => setStageView("video")}
                      className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition ${
                        stageView === "video"
                          ? "bg-white text-slate-950"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      <Film className="h-3 w-3" /> Video
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setStageView("3d");
                        if (activeAvatar && !activeAvatar.landmarks) {
                          await fetch("/api/avatar", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ id: activeAvatar.id, refreshLandmarks: true }),
                          });
                          await loadAvatars();
                        }
                      }}
                      className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition ${
                        stageView === "3d"
                          ? "bg-emerald-400 text-slate-950"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      <Box className="h-3 w-3" /> 3D Twin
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
                  <button
                    type="button"
                    onClick={() => handleDeleteAvatar(activeAvatar.id)}
                    title="Delete Avatar"
                    className="rounded-full border border-white/[0.08] bg-white/[0.03] p-1.5 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Central Stage: Side-by-Side Two-Card Video Call when Vision Camera is ON, otherwise Focused Twin Stage */}
              {visionCamOn ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {/* Left Card: Live User Camera + Mic Level Bar */}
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

                    {/* Right Card: Animated 3D / Photo Avatar Responding Live */}
                    <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-white/[0.1] bg-black/60">
                      <Avatar3DViewer
                        avatarName={activeAvatar.name}
                        photoUrl={`/api/uploads/${activeAvatar.photoFileName}`}
                        landmarks={activeAvatar.landmarks}
                        state={avatarState}
                        audioUrl={liveCallStream ? null : activeAudioUrl || activeVideoUrl || null}
                        liveMediaStream={liveCallStream}
                        muted={muted}
                        defaultStyle="animated"
                        onSpeakingChange={(speaking) => {
                          if (liveCallStream) return;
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
                        onClick={startVisionCall}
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
                  {stageView === "3d" ? (
                    <Avatar3DViewer
                      avatarName={activeAvatar.name}
                      photoUrl={`/api/uploads/${activeAvatar.photoFileName}`}
                      landmarks={activeAvatar.landmarks}
                      state={avatarState}
                      audioUrl={liveCallStream ? null : activeAudioUrl || activeVideoUrl || null}
                      liveMediaStream={liveCallStream}
                      muted={muted}
                      defaultStyle="animated"
                      onSpeakingChange={(speaking) => {
                        if (liveCallStream) return;
                        if (speaking) {
                          setAvatarState("SPEAKING");
                        } else if (avatarState === "SPEAKING") {
                          setAvatarState("IDLE");
                          setStatusNote("Ready");
                        }
                      }}
                    />
                  ) : activeVideoUrl && avatarState === "SPEAKING" ? (
                    <video
                      ref={videoRef}
                      src={activeVideoUrl}
                      autoPlay
                      playsInline
                      muted={muted}
                      onEnded={() => {
                        setAvatarState("IDLE");
                        setStatusNote("Ready");
                      }}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <img
                      src={`/api/uploads/${activeAvatar.photoFileName}`}
                      alt={activeAvatar.name}
                      className={`h-full w-full object-contain transition duration-700 ${
                        avatarState === "LISTENING"
                          ? "scale-[1.015] brightness-105"
                          : avatarState === "PROCESSING"
                            ? "opacity-75 blur-[1px]"
                            : "scale-100"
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
                      onClick={() => playVideoUrl(activeVideoUrl, "Replaying last clip", activeAudioUrl)}
                      className="glass-pill absolute bottom-4 right-4 flex items-center gap-1.5 rounded-full border border-white/[0.15] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/15"
                    >
                      <Play className="h-3 w-3 fill-current" /> Replay Video
                    </button>
                  )}
                </div>
              )}

              {visionCamErr && (
                <p className="mt-1.5 text-center text-[11px] text-rose-400">{visionCamErr}</p>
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
                    onClick={() => setInteractionMode("text_chat")}
                    className={`rounded-full px-3 py-1 font-medium transition ${
                      interactionMode === "text_chat"
                        ? "bg-white text-slate-950"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    Text Chat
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
                  <button
                    type="button"
                    onClick={() => {
                      setInteractionMode("live_call");
                      applyCallPreset(callPreset);
                    }}
                    className={`flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition ${
                      interactionMode === "live_call"
                        ? "bg-emerald-400 text-slate-950"
                        : "text-emerald-300 hover:text-white"
                    }`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                    Live Call (Agent)
                  </button>
                </div>

                {interactionMode !== "live_call" && (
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
                )}

                {interactionMode === "voice_chat" && (
                  <select
                    value={sttLanguage}
                    onChange={(e) => setSttLanguage(e.target.value)}
                    className="rounded-full border border-white/[0.1] bg-black/40 px-2.5 py-1 text-[11px] text-white"
                  >
                    <option value="en">Mic: English</option>
                    <option value="hi">Mic: Hindi</option>
                    <option value="doi">Mic: Dogri</option>
                  </select>
                )}
              </div>

              {interactionMode === "live_call" ? (
                <div className="space-y-3">
                  {/* Presets: Companion first, optional interview last */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        ["companion", "Conversational Assistant"],
                        ["twin", "My Digital Twin"],
                        ["hindi", "Hindi Assistant"],
                        ["dogri", "Dogri Assistant"],
                        ["interview", "Mock Interview (Optional)"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => applyCallPreset(key)}
                        className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                          callPreset === key
                            ? "border-emerald-400/50 bg-emerald-400/15 text-emerald-200"
                            : "border-white/[0.08] bg-black/30 text-slate-400 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-slate-400">
                        Call Voice (DGX Real-Time)
                      </label>
                      <select
                        value={callVoice}
                        onChange={(e) => setCallVoice(e.target.value)}
                        className="w-full rounded-xl border border-white/[0.08] bg-black/40 px-2.5 py-1.5 text-xs text-white"
                      >
                        {dgxClones.length > 0 && (
                          <optgroup label="Cloned DGX Voices (vc_)">
                            {dgxClones.map((c) => (
                              <option key={c.voice_id} value={c.voice_id}>
                                {c.name} ({c.voice_id.slice(0, 8)})
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup label="Indian English (Kokoro Real-Time)">
                          <option value="hf_beta">Beta — Indian Female (Recommended)</option>
                          <option value="hf_alpha">Alpha — Indian Female</option>
                          <option value="hm_omega">Omega — Indian Male</option>
                          <option value="hm_psi">Psi — Indian Male</option>
                        </optgroup>
                        <optgroup label="Regional Languages (Indic TTS)">
                          <option value="hi_divya">Divya — Hindi</option>
                          <option value="hi_rohit">Rohit — Hindi Male</option>
                          <option value="doi_karan">Karan — Dogri Male</option>
                        </optgroup>
                        <optgroup label="US / UK English (Kokoro)">
                          <option value="af_heart">Heart — US Female</option>
                          <option value="am_michael">Michael — US Male</option>
                          <option value="bf_emma">Emma — UK Female</option>
                        </optgroup>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-slate-400">
                        Conversation Model
                      </label>
                      <select
                        value={callModel}
                        onChange={(e) => setCallModel(e.target.value as "llama3.1:8b" | "phi4-mini:3.8b")}
                        className="w-full rounded-xl border border-white/[0.08] bg-black/40 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="llama3.1:8b">Llama 3.1 8B (Balanced)</option>
                        <option value="phi4-mini:3.8b">Phi-4 Mini 3.8B (Fastest)</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-slate-400">
                        Max Length &amp; Scoring
                      </label>
                      <div className="flex items-center gap-2">
                        <select
                          value={callDurationSecs}
                          onChange={(e) => setCallDurationSecs(Number(e.target.value))}
                          className="flex-1 rounded-xl border border-white/[0.08] bg-black/40 px-2.5 py-1.5 text-xs text-white"
                        >
                          <option value={120}>2 min</option>
                          <option value={180}>3 min</option>
                          <option value={300}>5 min</option>
                        </select>
                        <label className="flex items-center gap-1 text-[11px] text-slate-300">
                          <input
                            type="checkbox"
                            checked={callScoring}
                            onChange={(e) => setCallScoring(e.target.checked)}
                          />
                          Score
                        </label>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-slate-400">
                      Opening Line
                    </label>
                    <input
                      value={callFirstLine}
                      onChange={(e) => setCallFirstLine(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.08] bg-black/35 px-3 py-1.5 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-slate-400">
                      Agent Instructions / Prompt
                    </label>
                    <textarea
                      rows={2}
                      value={callPrompt}
                      onChange={(e) => setCallPrompt(e.target.value)}
                      className="w-full resize-none rounded-xl border border-white/[0.08] bg-black/35 px-3 py-1.5 text-xs text-white"
                    />
                  </div>

                  {rtcError && <p className="text-xs text-rose-400">{rtcError}</p>}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {callActive ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={toggleCallMicMute}
                          className="flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.06] px-4 py-2 text-xs font-medium text-white hover:bg-white/[0.12]"
                        >
                          {micMuted ? <MicOff className="h-3.5 w-3.5 text-rose-300" /> : <Mic className="h-3.5 w-3.5 text-emerald-400" />}
                          {micMuted ? "Unmute Mic" : "Mute Mic"}
                        </button>
                        <button
                          type="button"
                          onClick={endLiveAvatarCall}
                          className="flex items-center gap-1.5 rounded-full bg-rose-600 px-5 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                        >
                          <PhoneOff className="h-3.5 w-3.5" /> End Call &amp; Get Score
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={rtcLoading}
                        onClick={startLiveAvatarCall}
                        className="flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-500 px-5 py-2.5 text-xs font-semibold text-slate-950 shadow-[0_6px_22px_rgba(52,211,153,0.25)] hover:brightness-110 disabled:opacity-50"
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        {rtcLoading ? "Connecting Live 3D WebRTC Call..." : "Start Live 3D Avatar Call"}
                      </button>
                    )}

                    <span className="text-[11px] text-slate-400">
                      Connects WebRTC audio straight to your 3D avatar (0–100 rubric + transcript after call).
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {visionCamOn && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-medium text-emerald-300">
                        Vision QA Prompts:
                      </span>
                      {[
                        "What is in my hand right now?",
                        "Read what I am showing and give me the exact answer.",
                        "Describe what you see on my camera.",
                      ].map((q) => (
                        <button
                          key={q}
                          type="button"
                          disabled={avatarState === "PROCESSING"}
                          onClick={() => void handleSendText(undefined, q)}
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
                            ? "Camera Eye active — ask 'What is in my hand?' or show a question to solve..."
                            : "Ask anything (turn on 'See Me' above so your avatar can see what's in your hand!)"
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
              )}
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
                      await fetch(
                        `/api/avatar/conversations?avatarId=${encodeURIComponent(activeAvatar.id)}`,
                        { method: "DELETE" },
                      );
                      setMessages([]);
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
                        {(m.videoUrl || m.audioUrl) && (
                          <button
                            type="button"
                            onClick={() =>
                              playVideoUrl(m.videoUrl || "", "Replaying clip", m.audioUrl)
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

            {/* Live Call Transcript, Rubric Score & Share Link (DGX Voice Agent) */}
            <GlassCard className="p-4">
              <button
                type="button"
                onClick={() => setShowWebRtcPanel((s) => !s)}
                className="flex w-full items-center justify-between text-left text-xs font-semibold text-slate-300"
              >
                <span className="flex items-center gap-2">
                  <Award className="h-3.5 w-3.5 text-emerald-400" />
                  Live Call Scorecard, Transcript &amp; Share QR
                </span>
                {showWebRtcPanel ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showWebRtcPanel && (
                <div className="mt-3 space-y-3 border-t border-white/[0.06] pt-3">
                  {!rtcSession ? (
                    <div className="space-y-2">
                      <p className="text-[11px] text-slate-400">
                        Switch to <strong>Live Call (Agent)</strong> below your avatar to start a
                        real-time 3D WebRTC conversation or scored Mock Interview.
                      </p>
                      <button
                        type="button"
                        disabled={rtcLoading}
                        onClick={startLiveAvatarCall}
                        className="rounded-full bg-white/10 px-4 py-1.5 text-xs font-medium text-white hover:bg-white/20 disabled:opacity-50"
                      >
                        {rtcLoading ? "Connecting..." : "Quick Start Live 3D Call"}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-400">
                          Status:{" "}
                          <strong className="uppercase text-emerald-300">
                            {callActive ? "in_progress" : rtcSession.status || "waiting"}
                          </strong>
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={pollingResult}
                            onClick={() => void pollCallResult(rtcSession.session_id)}
                            className="rounded-full border border-white/[0.12] px-2.5 py-0.5 text-[10px] text-slate-300 hover:text-white disabled:opacity-50"
                          >
                            {pollingResult ? "Fetching Score..." : "Refresh Score / Transcript"}
                          </button>
                          <a
                            href={rtcSession.join_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-300 hover:underline"
                          >
                            Open Hosted Screen
                          </a>
                        </div>
                      </div>

                      {rtcSession.result?.score_100 !== undefined &&
                        rtcSession.result?.score_100 !== null && (
                          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-white">
                                Communication Score
                              </span>
                              <span className="rounded-full bg-emerald-400 px-2.5 py-0.5 text-xs font-bold text-slate-950">
                                {rtcSession.result.score_100.toFixed(0)} / 100
                              </span>
                            </div>
                            {rtcSession.result.breakdown && (
                              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                                {Object.entries(rtcSession.result.breakdown).map(([k, val]) => (
                                  <div
                                    key={k}
                                    className="flex items-center justify-between rounded-lg bg-black/30 px-2 py-1"
                                  >
                                    <span className="capitalize text-slate-400">{k}</span>
                                    <span className="font-semibold text-white">{val ?? "-"}/10</span>
                                  </div>
                                ))}
                              </div>
                            )}
                            {rtcSession.result.rationale && (
                              <p className="text-[11px] leading-relaxed text-slate-200">
                                {rtcSession.result.rationale}
                              </p>
                            )}
                          </div>
                        )}

                      {rtcSession.result?.transcript && (
                        <div className="max-h-36 overflow-y-auto rounded-xl border border-white/[0.08] bg-black/35 p-2.5 text-[11px] whitespace-pre-wrap text-slate-200">
                          {rtcSession.result.transcript}
                        </div>
                      )}

                      {rtcSession.qrDataUri && !callActive && (
                        <div className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/25 p-2.5">
                          <img
                            src={rtcSession.qrDataUri}
                            alt="Call QR Code"
                            className="h-16 w-16 rounded-lg bg-white p-1"
                          />
                          <div className="text-[11px] text-slate-400">
                            Scan QR to join this call from your phone (single-use, expires in 15 min).
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </GlassCard>
          </div>
        </div>
      )}
    </div>
  );
}
