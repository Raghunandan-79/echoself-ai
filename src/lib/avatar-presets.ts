import type { AvatarProfile } from "./types";

// The mouth anchors use the central lip seam, slightly below the smiling corners.
export const presets: AvatarProfile[] = [
  {
    id: "preset_meera", name: "Meera", photoFileName: "meera.png",
    voiceId: "local_win_zira", voiceLabel: "Microsoft Zira", speakingSpeed: 1.05,
    personalityPrompt: "Meera is gentle and reflective. Help the student put a feeling into words and leave room for them to continue.",
    approved: true, faceDetected: true, createdAt: "2026-12-12T00:00:00Z",
    landmarks: {
      width: 1254, height: 1254, bbox: [412, 323, 470, 605], faceBox: [412, 323, 470, 605],
      rightEye: [522, 517], leftEye: [753, 517], nose: [642, 655],
      mouthRight: [540, 754], mouthLeft: [748, 754],
    },
  },
  {
    id: "preset_kabir", name: "Kabir", photoFileName: "kabir.png",
    voiceId: "local_win_david", voiceLabel: "Microsoft David", speakingSpeed: 1.05,
    personalityPrompt: "Kabir is calm and grounded. Help the student untangle what happened and what feels most important to them.",
    approved: true, faceDetected: true, createdAt: "2026-12-12T00:00:00Z",
    landmarks: {
      width: 1254, height: 1254, bbox: [411, 301, 475, 612], faceBox: [411, 301, 475, 612],
      rightEye: [515, 524], leftEye: [763, 522], nose: [638, 658],
      mouthRight: [541, 759], mouthLeft: [751, 759],
    },
  },
];

export function isPreset(id: string) {
  return presets.some((p) => p.id === id);
}

export function portraitUrl(avatar: AvatarProfile) {
  const preset = presets.find((p) => p.id === avatar.id);
  return preset ? `/avatars/${preset.photoFileName}` : `/api/uploads/${encodeURIComponent(avatar.photoFileName)}`;
}
