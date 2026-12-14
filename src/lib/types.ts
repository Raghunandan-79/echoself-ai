export type ModelRole = "llm" | "vision" | "reasoning" | "fast_llm";

export interface DgxModelInfo {
  id: string;
  ownedBy: string;
  role: ModelRole;
  description: string;
  supportsVision: boolean;
  status?: "online" | "timeout" | "error" | "unknown";
  latencyMs?: number;
  error?: string;
}

export interface LocalModelInfo {
  id: string;
  hfRepo: string;
  category: "tts" | "stt" | "llm" | "vocoder";
  cached: boolean;
  sizeMb: number;
  notes: string;
}

export interface WavAnalysis {
  isWav: boolean;
  sampleRate?: number;
  channels?: number;
  bitsPerSample?: number;
  durationSec?: number;
  rmsDb?: number;
  peakDb?: number;
  silenceRatio?: number;
  estimatedNoiseFloorDb?: number;
  recommendedDsp: {
    highpassHz: number;
    reverbRoomSize: number;
    reverbWetLevel: number;
    compressorThresholdDb: number;
    gainBoostDb: number;
    summary: string;
  };
}

export interface VoiceAvatarProfile {
  id: string;
  name: string;
  language: string;
  referenceText: string;
  audioFileName?: string;
  avatarFileName?: string;
  wavAnalysis?: WavAnalysis;
  createdAt: string;
}

export interface LocalVoiceClone {
  voice_id: string;
  name: string;
  language: string;
  audioFileName: string;
  duration_secs?: number;
  transcript?: string;
  transcript_source?: string;
  engine?: string;
  created_at: string;
}

export interface AvatarLandmarks {
  width: number;
  height: number;
  bbox: number[];
  faceBox?: number[];
  rightEye?: number[];
  leftEye?: number[];
  nose?: number[];
  mouthRight?: number[];
  mouthLeft?: number[];
}

export interface AvatarProfile {
  id: string;
  name: string;
  photoFileName: string;
  extraPhotoFileNames?: string[];
  voiceId: string;
  voiceLabel?: string;
  personalityPrompt: string;
  speakingSpeed: number;
  faceDetected?: boolean;
  landmarks?: AvatarLandmarks;
  sampleVideoUrl?: string;
  approved: boolean;
  createdAt: string;
}

export interface PersonalMemory {
  id: string;
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
}

export type SpeechCue = [startMs: number, durationMs: number, viseme: number];

export interface AvatarMessage {
  speechCues?: SpeechCue[];
  id: string;
  avatarId: string;
  role: "user" | "assistant";
  mode: "prompt_lipsync" | "text_chat" | "voice_chat";
  text: string;
  audioUrl?: string;
  videoUrl?: string;
  memoriesUsed?: string[];
  ttsLatencyMs?: number;
  lipSyncLatencyMs?: number;
  createdAt: string;
}

export interface AvatarConversationSummary {
  avatarId: string;
  name: string;
  title: string;
  updatedAt: string;
}

export interface DgxVoiceClone {
  voice_id: string;
  name: string;
  language: string;
  duration_secs?: number;
  transcript?: string;
  transcript_source?: string;
  mode?: "full" | "timbre-only" | string;
  shared?: boolean;
  is_owner?: boolean;
  created_at?: string;
}

export interface DgxVoiceCloneLimits {
  max_upload_mb: number;
  min_duration_secs: number;
  max_duration_secs: number;
  recommended_duration_secs?: string;
  max_voices_per_owner: number;
  name_max_chars: number;
  transcript_max_chars: number;
  tts_input_max_chars: number;
  accepted_formats?: string[];
}

export interface DgxVoicePreset {
  id: string;
  label?: string;
  name?: string;
  gender?: string;
  language?: string;
  accent?: string;
  quality?: string;
  guidance?: string;
  backend: "kokoro" | "indic" | "qwen";
  sample?: string;
}

export interface StudioRun {
  id: string;
  mode: "director" | "playground" | "avatar";
  prompt: string;
  profileId?: string;
  profileName?: string;
  dgxVoiceId?: string;
  dgxVoiceLabel?: string;
  synthesizedAudioUrl?: string;
  synthesizedBytes?: number;
  ttsLatencyMs?: number;
  sttTranscript?: string;
  sttLatencyMs?: number;
  modelsAttempted: string[];
  modelsSucceeded: string[];
  visionSummary?: string;
  generatedScript?: string;
  critiqueAndRefinement?: string;
  dspChainJson?: string;
  visualCuesJson?: string;
  outputs: Array<{
    model: string;
    ok: boolean;
    latencyMs: number;
    content?: string;
    tokens?: number;
    error?: string;
  }>;
  createdAt: string;
}
