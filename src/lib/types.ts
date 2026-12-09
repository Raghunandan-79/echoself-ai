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

export interface StudioRun {
  id: string;
  mode: "director" | "playground" | "avatar";
  prompt: string;
  profileId?: string;
  profileName?: string;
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
