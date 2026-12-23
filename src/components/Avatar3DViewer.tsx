"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { acousticMouth, audibleMediaTime, easeTime, kabirMouthMorph, kabirMouthTransition, kabirSpeechFrame, speechEnvelope, speechEnvelopeFramesPerSecond, speechFramesPerSecond, speechPose, timedMouth, validSpeechSheet } from "@/lib/speech-motion";
import { createPortraitCanvas } from "@/lib/portrait-canvas";
import { startReplyPlayback } from "@/lib/reply-video";
import { createConversationMotion } from "@/lib/conversation-motion";
import type { AvatarLandmarks, SpeechCue } from "@/lib/types";

export type Avatar3DStyle = "photo3d" | "animated";
export type AvatarExpression =
  | "neutral"
  | "warm"
  | "happy"
  | "curious"
  | "thinking"
  | "listening"
  | "surprised"
  | "empathetic";

export type AvatarExpressionMode = "auto" | AvatarExpression;

export const AVATAR_EXPRESSION_OPTIONS: { value: AvatarExpressionMode; label: string }[] = [
  { value: "auto", label: "Auto (Natural)" },
  { value: "happy", label: "Happy Smile" },
  { value: "warm", label: "Warm & Friendly" },
  { value: "curious", label: "Curious Tilt" },
  { value: "surprised", label: "Surprised" },
  { value: "thinking", label: "Thinking" },
  { value: "listening", label: "Listening" },
  { value: "empathetic", label: "Empathetic" },
  { value: "neutral", label: "Neutral" },
];

export function inferAvatarExpression(
  state: "IDLE" | "LISTENING" | "PROCESSING" | "SPEAKING" | "INTERRUPTED" | "ERROR",
  assistantText?: string,
  userText?: string,
): AvatarExpression {
  if (state === "PROCESSING") return "thinking";
  if (state === "LISTENING") return "listening";
  if (state === "INTERRUPTED") return "surprised";

  const text = `${assistantText || ""} ${userText || ""}`.toLowerCase();
  if (!text.trim()) return "warm";

  if (/\b(sorry|sad|upset|anxious|frustrated|lonely|lost|grief|worried|struggling|disappointed|failed|tough|unfortunately|apologize|worry|concerned|miss|difficult)\b/.test(text)) {
    return "empathetic";
  }
  if (/\b(wow|whoa|amazing|incredible|awesome|surprise|surprised|no way|spotted)\b/.test(text)) {
    return "surprised";
  }
  if (/\b(congratulations|congrats|fantastic|excited|proud|delighted|celebrate|well done|won|passed)\b/.test(text)) {
    return "happy";
  }
  if (/\?\s*$/.test((assistantText || "").trim()) || /\b(wonder|interesting|curious|hmm|let me see|why|how)\b/.test(text)) {
    return "curious";
  }
  if (/\b(hello|hi|hey|welcome|great|happy|glad|love|nice|thanks|thank you|sure|wonderful|good)\b/.test(text)) {
    return "happy";
  }
  return "warm";
}

interface ExpressionProfile {
  smile: number;
  cheekSquint: number;
  browR: number;
  browL: number;
  eyeOpen: number;
  jawBias: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  browBeatGain: number;
}

const EXPRESSION_PROFILES: Record<AvatarExpression, ExpressionProfile> = {
  neutral: {
    smile: 0.0,
    cheekSquint: 0.0,
    browR: 0.0,
    browL: 0.0,
    eyeOpen: 0.0,
    jawBias: 0.0,
    headPitch: 0.0,
    headYaw: 0.0,
    headRoll: 0.0,
    browBeatGain: 0.45,
  },
  warm: {
    smile: 0.52,
    cheekSquint: 0.35,
    browR: 0.14,
    browL: 0.14,
    eyeOpen: 0.05,
    jawBias: 0.02,
    headPitch: 0.008,
    headYaw: 0.0,
    headRoll: 0.008,
    browBeatGain: 0.62,
  },
  happy: {
    smile: 1.0,
    cheekSquint: 0.85,
    browR: 0.34,
    browL: 0.34,
    eyeOpen: -0.08,
    jawBias: 0.11,
    headPitch: 0.016,
    headYaw: 0.0,
    headRoll: 0.015,
    browBeatGain: 0.8,
  },
  curious: {
    smile: 0.34,
    cheekSquint: 0.12,
    browR: 0.78,
    browL: 0.18,
    eyeOpen: 0.25,
    jawBias: 0.03,
    headPitch: 0.018,
    headYaw: 0.045,
    headRoll: 0.068,
    browBeatGain: 0.75,
  },
  thinking: {
    smile: -0.05,
    cheekSquint: 0.0,
    browR: 0.58,
    browL: -0.32,
    eyeOpen: -0.18,
    jawBias: 0.0,
    headPitch: -0.03,
    headYaw: -0.055,
    headRoll: 0.052,
    browBeatGain: 0.3,
  },
  listening: {
    smile: 0.46,
    cheekSquint: 0.28,
    browR: 0.32,
    browL: 0.32,
    eyeOpen: 0.12,
    jawBias: 0.0,
    headPitch: 0.02,
    headYaw: 0.015,
    headRoll: -0.018,
    browBeatGain: 0.4,
  },
  surprised: {
    smile: 0.18,
    cheekSquint: 0.0,
    browR: 1.05,
    browL: 1.05,
    eyeOpen: 0.65,
    jawBias: 0.34,
    headPitch: -0.035,
    headYaw: 0.0,
    headRoll: 0.012,
    browBeatGain: 0.9,
  },
  empathetic: {
    smile: -0.22,
    cheekSquint: 0.08,
    browR: 0.38,
    browL: 0.38,
    eyeOpen: -0.1,
    jawBias: 0.0,
    headPitch: 0.025,
    headYaw: 0.02,
    headRoll: -0.055,
    browBeatGain: 0.45,
  },
};

interface Avatar3DViewerProps {
  devicePulse?: React.RefObject<{ at: number; cues: SpeechCue[] }>;
  compact?: boolean;
  renderedSpeech?: boolean;
  onPlaybackError?: () => void;
  avatarName: string;
  photoUrl: string;
  landmarks?: AvatarLandmarks;
  state: "IDLE" | "LISTENING" | "PROCESSING" | "SPEAKING" | "INTERRUPTED" | "ERROR";
  expression?: AvatarExpression;
  expressionMode?: AvatarExpressionMode;
  onExpressionModeChange?: (mode: AvatarExpressionMode) => void;
  speechCues?: SpeechCue[];
  audioUrl?: string | null;
  liveMediaStream?: MediaStream | null;
  muted?: boolean;
  defaultStyle?: Avatar3DStyle;
  onSpeakingChange?: (speaking: boolean) => void;
}

export function Avatar3DViewer({
  devicePulse,
  compact = false,
  renderedSpeech = false,
  onPlaybackError,
  avatarName,
  photoUrl,
  landmarks,
  state,
  expression = "warm",
  expressionMode = "auto",
  onExpressionModeChange,
  speechCues,
  audioUrl,
  liveMediaStream = null,
  muted = false,
  onSpeakingChange,
}: Avatar3DViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const liveAudioRef = useRef<HTMLAudioElement | null>(null);
  const replyVideoRef = useRef<HTMLVideoElement | null>(null);
  const playReplyRef = useRef<(() => void) | null>(null);
  const playbackCallbacks = useRef({ onSpeakingChange, onPlaybackError });
  playbackCallbacks.current = { onSpeakingChange, onPlaybackError };
  const analyserRef = useRef<AnalyserNode | null>(null);
  const liveAnalyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const headGroupRef = useRef<THREE.Group | null>(null);
  const companion = /^\/avatars\/(kabir|meera)\.png$/.exec(photoUrl)?.[1];
  const neural = useRef<{ texture: THREE.Texture; count: number } | null>(null);
  const audioEnvelope = useRef<Float32Array | null>(null);
  const cuesRef = useRef(speechCues);
  const pulseRef = useRef(devicePulse);
  pulseRef.current = devicePulse;
  cuesRef.current = speechCues;
  const stateRef = useRef(state);
  const exprRef = useRef<AvatarExpression>(expression);
  stateRef.current = state;
  exprRef.current = expression;

  const [exportingGlb, setExportingGlb] = useState(false);
  const [glbNote, setGlbNote] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [staticPhoto, setStaticPhoto] = useState(false);
  const [exprMenuOpen, setExprMenuOpen] = useState(false);
  const [localExprMode, setLocalExprMode] = useState<AvatarExpressionMode>(expressionMode);
  const activeExprMode = onExpressionModeChange ? expressionMode : localExprMode;
  const resolvedExpr: AvatarExpression =
    activeExprMode === "auto" ? expression : activeExprMode;
  const replyUrl = state === "INTERRUPTED" ? null : audioUrl;
  exprRef.current = resolvedExpr;
  const orbitRef = useRef({ targetYaw: 0, targetPitch: 0, dragging: false, lastX: 0, lastY: 0 });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;

    const width = container.clientWidth || 260;
    const height = container.clientHeight || 260;
    const viewAspect = width / height;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#111318");

    const fov = 32;
    const camera = new THREE.PerspectiveCamera(fov, viewAspect, 0.1, 50);
    camera.position.set(0, 0.06, 3.25);

    let renderer: THREE.WebGLRenderer | null = null;
    let fallbackCanvas: HTMLCanvasElement | null = null;
    let fallbackAttempted = false;
    let paintPortrait: ReturnType<typeof createPortraitCanvas> = null;
    let photoImage: HTMLImageElement | null = null;
    let portraitEyes: [number, number][] = [];
    let pixelWidth = width;
    let pixelHeight = height;
    // Supersample small call tiles, without oversizing the backing store on desktop.
    const density=(w:number,h:number)=>Math.max(1, Math.min(
      2, Math.max(window.devicePixelRatio || 1, companion ? 1.6 : 1),
      Math.sqrt(1050000 / Math.max(1,w*h))
    ));
    let pixelRatio=density(width,height);

    const startCanvasFallback = () => {
      if (disposed || fallbackAttempted) return;
      fallbackAttempted = true;
      const canvas = document.createElement("canvas");
      paintPortrait = createPortraitCanvas(canvas);
      if (!paintPortrait) {
        container.replaceChildren();
        setStaticPhoto(true);
        return;
      }
      fallbackCanvas = canvas;
      canvas.style.cssText = "width:100%;height:100%;object-fit:cover;display:block";
      canvas.width = Math.round(pixelWidth * pixelRatio);
      canvas.height = Math.round(pixelHeight * pixelRatio);
      container.replaceChildren(canvas);
    };
    const handleContextLoss = (event: Event) => {
      event.preventDefault();
      startCanvasFallback();
    };

    setStaticPhoto(true);
    try {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("webgl2", { antialias: true });
      if (context) {
        renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
        canvas.style.cssText = "width:100%;height:100%;object-fit:cover;display:block";
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(width, height, false);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.debug.onShaderError = startCanvasFallback;
        canvas.addEventListener("webglcontextlost", handleContextLoss);
        container.replaceChildren(canvas);
      } else {
        startCanvasFallback();
      }
    } catch {
      startCanvasFallback();
    }

    // Balanced 3-point portrait illumination giving clear 3D facial depth
    const ambient = new THREE.AmbientLight(0xffffff, 2.02);
    const keyLight = new THREE.DirectionalLight(0xfffaf2, 0.82);
    keyLight.position.set(1.4, 2.0, 3.5);
    const fillLight = new THREE.DirectionalLight(0xeef6ff, 0.42);
    fillLight.position.set(-1.6, 0.5, 2.8);
    scene.add(ambient, keyLight, fillLight);

    const rootGroup = new THREE.Group();
    headGroupRef.current = rootGroup;
    scene.add(rootGroup);

    let photoMesh: THREE.Mesh | null = null;
    let basePos: Float32Array | null = null;
    let mouthLowerWeights: Float32Array | null = null;
    let mouthCornerWeights: Float32Array | null = null;
    let mouthCornerSide: Float32Array | null = null;
    let cheekWeights: Float32Array | null = null;
    let browRightWeights: Float32Array | null = null;
    let browLeftWeights: Float32Array | null = null;
    let eyeWeights: Float32Array | null = null;
    let lowerLidWeights: Float32Array | null = null;
    let breathWeights: Float32Array | null = null;
    let faceHeightWorld = 1.0;

    const mouthUniforms = {
      uMouthCenter: { value: new THREE.Vector2() },
      uMouthRadius: { value: new THREE.Vector2(0.095, 0.052) },
      uSheet: { value: null as THREE.Texture | null },
      uGrid: { value: new THREE.Vector2(8, 1) },
      uFrame: { value: 0 },
      uBlend: { value: 0 },
      uMouthMorph: { value: new THREE.Vector4(0, 0, 1, 1) },
      uSpeechState: { value: new THREE.Vector3(0, 0, 0) },
    };
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    let fallback: THREE.Texture | undefined;
    if (companion) {
      loader.load(companion === "kabir" ? "/avatars/kabir-lip-motion.png" : "/avatars/meera-native.png", (texture) => {
        if (disposed) return texture.dispose();
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.minFilter = THREE.LinearFilter;
        texture.generateMipmaps = false;
        fallback = texture;
      });
    }
    loader.load(
      photoUrl,
      (texture) => {
        if (disposed) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.anisotropy = Math.min(4,renderer?.capabilities.getMaxAnisotropy()??1);
        texture.magFilter = THREE.LinearFilter;

        const imgW = landmarks?.width || (texture.image as HTMLImageElement)?.width || 540;
        const imgH = landmarks?.height || (texture.image as HTMLImageElement)?.height || 720;
        photoImage = texture.image as HTMLImageElement;
        const imgAspect = Math.max(0.55, Math.min(1.6, imgW / Math.max(1, imgH)));

        const visH = 2.0 * Math.tan((fov * Math.PI) / 360) * camera.position.z;
        const visW = visH * viewAspect;
        const planeW = Math.max(visW * 1.06, visH * imgAspect * 1.04);
        const planeH = planeW / imgAspect;

        const geom = new THREE.PlaneGeometry(planeW, planeH, 112, 112);
        const pos = geom.attributes.position as THREE.BufferAttribute;
        const uv = geom.attributes.uv as THREE.BufferAttribute;
        const count = pos.count;

        const fBox = landmarks?.faceBox;
        const fcx = fBox ? (fBox[0] + fBox[2] * 0.5) / imgW : 0.5;
        const fcy = fBox ? (fBox[1] + fBox[3] * 0.52) / imgH : 0.36;
        const frx = fBox ? Math.max(0.14, (fBox[2] * 0.54) / imgW) : 0.22;
        const fry = fBox ? Math.max(0.16, (fBox[3] * 0.56) / imgH) : 0.24;
        faceHeightWorld = fry * 2.0 * planeH;

        const verticalShift = (fcy - 0.44) * planeH;
        rootGroup.position.y = verticalShift;

        const rxEye = landmarks?.rightEye
          ? [landmarks.rightEye[0] / imgW, landmarks.rightEye[1] / imgH]
          : [fcx - frx * 0.34, fcy - fry * 0.22];
        const lxEye = landmarks?.leftEye
          ? [landmarks.leftEye[0] / imgW, landmarks.leftEye[1] / imgH]
          : [fcx + frx * 0.34, fcy - fry * 0.22];
        const nosePt = landmarks?.nose
          ? [landmarks.nose[0] / imgW, landmarks.nose[1] / imgH]
          : [fcx, fcy + fry * 0.08];
        const mrPt = landmarks?.mouthRight
          ? [landmarks.mouthRight[0] / imgW, landmarks.mouthRight[1] / imgH]
          : [fcx - frx * 0.26, fcy + fry * 0.42];
        const mlPt = landmarks?.mouthLeft
          ? [landmarks.mouthLeft[0] / imgW, landmarks.mouthLeft[1] / imgH]
          : [fcx + frx * 0.26, fcy + fry * 0.42];
        const mx = (mrPt[0] + mlPt[0]) * 0.5;
        const my = (mrPt[1] + mlPt[1]) * 0.5;
        const mw = Math.max(0.06, Math.hypot(mlPt[0] - mrPt[0], mlPt[1] - mrPt[1]));
        mouthUniforms.uMouthCenter.value.set(mx, 1.0 - my);
        mouthUniforms.uMouthRadius.value.set(mw * 0.58, mw * 0.34);
        portraitEyes = companion ? [[rxEye[0] * imgW, rxEye[1] * imgH], [lxEye[0] * imgW, lxEye[1] * imgH]] : [];


        mouthLowerWeights = new Float32Array(count);
        mouthCornerWeights = new Float32Array(count);
        mouthCornerSide = new Float32Array(count);
        cheekWeights = new Float32Array(count);
        browRightWeights = new Float32Array(count);
        browLeftWeights = new Float32Array(count);
        eyeWeights = new Float32Array(count);
        lowerLidWeights = new Float32Array(count);
        breathWeights = new Float32Array(count);

        for (let i = 0; i < count; i++) {
          const u = uv.getX(i);
          const v = uv.getY(i);
          const iy = 1.0 - v;
          const dxFace = (u - fcx) / frx;
          const dyFace = (iy - fcy) / fry;
          const dFace = Math.hypot(dxFace, dyFace);

          let z = 0;
          if (dFace < 1.15) {
            const normD = Math.min(1.0, dFace / 1.15);
            z += 0.30 * Math.sqrt(Math.max(0, 1.0 - normD * normD));
          }
          if (iy > fcy + fry * 0.72) {
            const bodyDrop = Math.min(1.0, (iy - (fcy + fry * 0.72)) / 0.42);
            const torsoArch = Math.max(0, 1.0 - Math.pow((u - fcx) / 0.52, 2));
            z += 0.14 * torsoArch * bodyDrop;
            breathWeights[i] = torsoArch * bodyDrop;
          }
          const edgeFade = Math.min(u, 1 - u, v, 1 - v);
          if (edgeFade < 0.08) z *= edgeFade / 0.08;

          const dNoseX = (u - nosePt[0]) / (frx * 0.22);
          const bridgeY = (iy - (nosePt[1] - fry * 0.12)) / (fry * 0.32);
          const dNose = Math.hypot(dNoseX, bridgeY);
          if (dNose < 1.0) z += 0.11 * Math.pow(Math.cos((dNose * Math.PI) / 2), 1.6);

          for (const [ex, ey] of [rxEye, lxEye]) {
            const de = Math.hypot((u - ex) / (frx * 0.22), (iy - ey) / (fry * 0.14));
            if (de < 1.0) z -= 0.024 * Math.cos((de * Math.PI) / 2);
          }

          pos.setZ(i, z);

          // The speech texture already articulates the lips. Only lower the chin.
          const dJaw = Math.hypot((u - mx) / (mw * .86), (iy - (my + mw * .61)) / (mw * .42));
          if (dJaw < 1.0) {
            mouthLowerWeights[i] = Math.pow(Math.cos((dJaw * Math.PI) / 2), 1.45);
          }
          // 3) Smile corner & cheek lift around mouthRight & mouthLeft
          for (const [cx, cy, sgn] of [
            [mrPt[0], mrPt[1], -1],
            [mlPt[0], mlPt[1], 1],
          ] as const) {
            const dc = Math.hypot((u - cx) / (mw * 0.50), (iy - cy) / (mw * 0.40));
            if (dc < 1.0) {
              const wCorner = Math.pow(Math.cos((dc * Math.PI) / 2), 1.45);
              if (wCorner > mouthCornerWeights[i]) {
                mouthCornerWeights[i] = wCorner;
                mouthCornerSide[i] = sgn;
              }
            }
          }
          // 4) Cheekbone Duchenne smile dome below each eye (away from nose bridge)
          for (const [ex, ey] of [rxEye, lxEye]) {
            const dCheek = Math.hypot(
              (u - ex) / (frx * 0.30),
              (iy - (ey + fry * 0.24)) / (fry * 0.22),
            );
            if (dCheek < 1.0) {
              cheekWeights[i] = Math.max(cheekWeights[i], Math.pow(Math.cos((dCheek * Math.PI) / 2), 1.5));
            }
          }
          // 5) Eyebrow expression weights above right & left eyes
          const brD = Math.hypot(
            (u - rxEye[0]) / (frx * 0.30),
            (iy - (rxEye[1] - fry * 0.22)) / (fry * 0.13),
          );
          if (brD < 1.0) browRightWeights[i] = Math.cos((brD * Math.PI) / 2);

          const blD = Math.hypot(
            (u - lxEye[0]) / (frx * 0.30),
            (iy - (lxEye[1] - fry * 0.22)) / (fry * 0.13),
          );
          if (blD < 1.0) browLeftWeights[i] = Math.cos((blD * Math.PI) / 2);

          // 6) Upper & lower eyelid weights (blinks + surprise widen + happy Duchenne squint)
          for (const [ex, ey] of [rxEye, lxEye]) {
            const db = Math.hypot((u - ex) / (frx * 0.20), (iy - (ey - fry * 0.03)) / (fry * 0.10));
            if (db < 1.0 && iy <= ey + fry * 0.03) {
              eyeWeights[i] = Math.max(eyeWeights[i], Math.cos((db * Math.PI) / 2));
            }
            const dl = Math.hypot((u - ex) / (frx * 0.20), (iy - (ey + fry * 0.06)) / (fry * 0.08));
            if (dl < 1.0 && iy >= ey - fry * 0.01) {
              lowerLidWeights[i] = Math.max(lowerLidWeights[i], Math.cos((dl * Math.PI) / 2));
            }
          }
        }

        geom.computeVertexNormals();
        basePos = new Float32Array(pos.array);

        const material = new THREE.MeshStandardMaterial({
          map: texture,
          roughness: 0.72,
          metalness: 0.01,
          side: THREE.FrontSide,
        });
        material.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, mouthUniforms);
          shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
uniform sampler2D uSheet;
uniform vec2 uMouthCenter;
uniform vec2 uMouthRadius;
uniform vec2 uGrid;
uniform float uFrame;
uniform float uBlend;
uniform vec4 uMouthMorph;
uniform vec3 uSpeechState;
vec2 warpMouth(vec2 px) {
  float sourceGap = uMouthMorph.x;
  float gap = uMouthMorph.y;
  float sourceWidth = uMouthMorph.z;
  float width = uMouthMorph.w;
  float x = px.x;
  float edge = 1.0 - smoothstep(88.0, 123.0, abs(x));
  float u = clamp(x / (103.0 * width), -1.0, 1.0);
  float seam = -11.0 * (1.0 - pow(abs(u), 1.7)) - .65 * u;
  float y = px.y - seam;
  float side = y >= 0.0 ? .27 : -.73;
  float contour = pow(max(0.0, 1.0 - u*u), .78);
  float inner = gap * side * contour;
  float srcInner = sourceGap * side * contour;
  float beyond = max(0.0, abs(y) - abs(inner));
  // Resample the cavity within its moving lip edges. Carry surrounding
  // lip texture with those edges, with the displacement tapering into skin.
  if (abs(y) < abs(inner) && abs(inner) > .01) y *= srcInner / inner;
  else y += (srcInner - inner) * exp(-beyond*beyond / 420.0);
  x *= mix(1.0, sourceWidth / width, edge * exp(-abs(y*y) / 510.0));
  return vec2(x, y + seam);
}
vec3 speechTile(float index, vec2 uv) {
  vec2 tile = vec2(mod(index, uGrid.x), uGrid.y - 1.0 - floor(index / uGrid.x));
  vec2 p = (tile + clamp(uv, vec2(.012), vec2(.988))) / uGrid;
  vec2 stepUV = 1.0 / (uGrid * vec2(256.0, 128.0));
  vec3 center = texture2D(uSheet, p).rgb;
  vec3 around = (texture2D(uSheet, p + vec2(stepUV.x, 0.0)).rgb
               + texture2D(uSheet, p - vec2(stepUV.x, 0.0)).rgb
               + texture2D(uSheet, p + vec2(0.0, stepUV.y)).rgb
               + texture2D(uSheet, p - vec2(0.0, stepUV.y)).rgb) * .25;
  // Compensate for bilinear filtering without bright outlines on teeth.
  float detail = dot(center - around, vec3(.2126, .7152, .0722));
  return clamp(center + clamp(detail * .65, -.035, .035), 0.0, 1.0);
}
vec4 articulateCustomMouth(vec2 baseUv, float open, float spread, float teeth) {
  vec2 d = (baseUv - uMouthCenter) / uMouthRadius;
  float r = length(d);
  if (r >= 1.15 || open <= .015) return texture2D(map, baseUv);
  float widthScale = 1.0 + spread * .12;
  vec2 q = vec2(d.x / widthScale, d.y);
  float arch = max(0.0, 1.0 - pow(min(1.0, abs(q.x) * 1.05), 1.8));
  float gap = open * .58 * arch;
  float falloff = exp(-dot(q, q) * 2.8);
  vec2 sampleUv = baseUv;
  if (abs(q.y) >= gap) {
    float shift = (gap * .72) * sign(q.y) * falloff;
    sampleUv.y = baseUv.y - shift * uMouthRadius.y;
  } else {
    sampleUv.y = mix(baseUv.y, uMouthCenter.y, .55 * smoothstep(0.0, max(.01, gap), gap - abs(q.y)));
  }
  vec4 lipCol = texture2D(map, sampleUv);
  float cavity = (1.0 - smoothstep(gap * .55, max(gap * 1.08, .02), abs(q.y))) * smoothstep(1.0, .62, abs(q.x));
  vec3 innerTone = mix(lipCol.rgb * .22 + vec3(.055, .022, .020), vec3(.045, .016, .018), .65);
  float teethBand = smoothstep(0.0, gap * .48, q.y) * (1.0 - smoothstep(gap * .45, gap * .95, q.y)) * (1.0 - smoothstep(.35, .82, abs(q.x)));
  vec3 teethColor = mix(innerTone, vec3(.84, .81, .76), clamp(teeth * teethBand * .88 * smoothstep(.10, .42, open), 0.0, .82));
  lipCol.rgb = mix(lipCol.rgb, teethColor, cavity * smoothstep(.02, .22, open));
  return lipCol;
}`);
          shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
#ifdef USE_MAP
  vec4 portrait = uBlend <= .001 && uSpeechState.x > .015
    ? articulateCustomMouth(vMapUv, uSpeechState.x, uSpeechState.y, uSpeechState.z)
    : texture2D(map, vMapUv);
  vec2 px = (vMapUv - uMouthCenter) * 1254.0;
  float radius = length(vec2(px.x / 124.0, px.y / (px.y > 0.0 ? 48.0 : 72.0)));
  if (uBlend > .001 && radius < 1.0) {
    vec2 uv = (warpMouth(px) + vec2(128.0, 76.0)) / vec2(256.0, 128.0);
    vec3 lips = speechTile(uFrame, uv);
    portrait.rgb = mix(portrait.rgb, lips, uBlend * (1.0 - smoothstep(.72, 1.0, radius)));
  }
  diffuseColor *= portrait;
#endif`);
        };
        material.customProgramCacheKey = () => "echoself_speech_tiles_v6";
        photoMesh = new THREE.Mesh(geom, material);
        rootGroup.add(photoMesh);
        if (paintPortrait || (renderer && !fallbackAttempted)) setStaticPhoto(false);
      },
      undefined,
      () => {},
    );

    const freqBuf = new Uint8Array(256);
    const samples = new Float32Array(512);
    const recordedPoses: { time: number; pose: ReturnType<typeof acousticMouth> }[] = [];
    let recordedSource = "";
    let previousTime = 0;
    const conversationMotion = createConversationMotion();
    let accentAt = -10;
    let previousExpression = exprRef.current;
    let expressionAt = 0;
    let smoothTeeth = 0;
    let smoothMouth = 0;
    let smoothSpread = 0;
    let smoothSmile = 0.45;
    let smoothCheekSquint = 0.28;
    let smoothBrowR = 0.12;
    let smoothBrowL = 0.12;
    let smoothEyeOpen = 0.04;
    let smoothJawBias = 0;
    let smileAtCorners = 0;
    let smoothExprPitch = 0;
    let smoothExprYaw = 0;
    let smoothExprRoll = 0;
    let phraseEnergy = 0;
    const clockStart = performance.now();

    // Organic irregular single + double blink scheduler
    let nextBlinkAt = 2.1;
    let blinkEndAt = -1;
    let doDoubleBlink = false;

    const animate = () => {
      if (disposed) return;
      frameId = requestAnimationFrame(animate);
      if (document.hidden || replyVideoRef.current?.dataset.playing === "true") return;

      const t = (performance.now() - clockStart) * 0.001;
      const curState = stateRef.current;
      const curExpr = exprRef.current;
      const profile = EXPRESSION_PROFILES[curExpr] ?? EXPRESSION_PROFILES.warm;

      const dt = Math.min(.1, Math.max(.001, t - previousTime));
      previousTime = t;
      if (curExpr !== previousExpression) {
        expressionAt = t;
        previousExpression = curExpr;
      }
      const audio = audioRef.current;
      const live = liveAnalyserRef.current;
      const playing = audio && !audio.paused && !audio.ended && !audio.seeking && audio.readyState >= 2;
      const outputContext = analyserRef.current ? audioCtxRef.current ?? undefined : undefined;
      const audibleTime = playing ? audibleMediaTime(audio.currentTime, audio.playbackRate, outputContext) : -1;
      if (!playing || audio.src !== recordedSource ||
          audio.currentTime < (recordedPoses.at(-1)?.time ?? 0)) {
        recordedSource = audio?.src ?? "";
        recordedPoses.length = 0;
      }
      const analyser = live || (playing ? analyserRef.current : null);
      const cues = cuesRef.current;
      let poseCues: SpeechCue[] | undefined;
      let poseTime = 0;
      let open = 0, spread = 0, teeth = 0;
      if (!live && playing && cues?.length) {
        // The playback clock follows buffering, playback speed and seeks.
        poseCues = cues;
        poseTime = audibleTime * 1000;
        [open, spread, teeth] = timedMouth(cues, poseTime);
      } else if (analyser) {
        analyser.getFloatTimeDomainData(samples);
        analyser.getByteFrequencyData(freqBuf);
        const pose = acousticMouth(samples, freqBuf, analyser.context.sampleRate);
        if (playing && !live) {
          // Match fallback poses to the queued samples that are reaching the speakers.
          const last = recordedPoses.at(-1);
          if (last?.time === audio.currentTime) last.pose = pose;
          else recordedPoses.push({ time: audio.currentTime, pose });
          while (recordedPoses.length > 1 && recordedPoses[1].time <= audibleTime) recordedPoses.shift();
          if (recordedPoses[0].time <= audibleTime) [open, spread, teeth] = recordedPoses[0].pose;
        } else {
          [open, spread, teeth] = pose;
        }
      } else if (playing && audioEnvelope.current) {
        const sample = Math.floor(audibleTime * speechEnvelopeFramesPerSecond);
        open = audioEnvelope.current[sample] ?? 0;
        teeth = .35;
      } else if (pulseRef.current && curState === "SPEAKING") {
        // Device speech exposes word boundaries but no PCM samples.
        const word = pulseRef.current.current;
        poseCues = word.cues;
        poseTime = performance.now() - word.at;
        [open, spread, teeth] = timedMouth(word.cues, poseTime);
      }
      smoothMouth += (open - smoothMouth) * easeTime(dt, open === 0 ? .012 : .027);
      smoothSpread += (spread - smoothSpread) * easeTime(dt, .039);
      smoothTeeth += (teeth - smoothTeeth) * easeTime(dt, .026);
      phraseEnergy += (smoothMouth - phraseEnergy) * easeTime(dt, .18);
      if (smoothMouth > .38 && smoothMouth - phraseEnergy > .18 && t - accentAt > .64) {
        accentAt = t;
      }
      const accent = Math.exp(-Math.pow((t - accentAt - .10) / .12, 2));
      const gesture = conversationMotion(t, curState === "LISTENING" ? "listening"
        : curState === "PROCESSING" ? "thinking"
        : playing || live || curState === "SPEAKING" ? "speaking" : "idle", t - accentAt < .07);
      const reaction = Math.exp(-Math.max(0, t - expressionAt - .28) / .52);
      const candidate = neural.current;
      const frame = Math.floor(audibleTime * speechFramesPerSecond);
      const clip = playing && !live && candidate && frame >= 0 && frame < candidate.count ? candidate : null;
      const strength = mouthUniforms.uBlend;
      let morph: ReturnType<typeof kabirMouthMorph> | undefined;
      mouthUniforms.uMouthMorph.value.set(0, 0, 1, 1);
      if (clip) {
        mouthUniforms.uSheet.value = clip.texture;
        mouthUniforms.uGrid.value.set(16, Math.ceil(clip.count / 16));
        mouthUniforms.uFrame.value = frame;
        strength.value = 1;
      } else if (fallback && companion) {
        const pose = companion === "kabir"
          ? kabirSpeechFrame(poseCues, poseTime, smoothMouth, smoothSpread, smoothTeeth)
          : speechPose(companion, smoothMouth, smoothSpread, smoothTeeth);
        if (companion === "kabir") {
          const transition = kabirMouthTransition(poseCues, poseTime, pose);
          morph = kabirMouthMorph(transition.from, transition.to, transition.weight);
          mouthUniforms.uMouthMorph.value.set(morph.sourceGap, morph.gap, morph.sourceWidth, morph.width);
        }
        mouthUniforms.uSheet.value = fallback;
        mouthUniforms.uGrid.value.set(8, companion === "kabir" ? 12 : 4);
        mouthUniforms.uFrame.value = morph?.frame ?? pose;
        strength.value = mouthUniforms.uFrame.value === 0 && (!morph || morph.width > .999) ? 0 : 1;
      } else strength.value = 0;
      const effOralOpen = smoothMouth * (1 + smoothJawBias * reaction * .3);
      mouthUniforms.uSpeechState.value.set(effOralOpen, smoothSpread, smoothTeeth);

      // Natural organic blinking with occasional double-blinks
      if (t >= nextBlinkAt && blinkEndAt < t) {
        blinkEndAt = t + 0.16;
        if (!doDoubleBlink && Math.random() < 0.22) {
          doDoubleBlink = true;
          nextBlinkAt = t + 0.28;
        } else {
          doDoubleBlink = false;
          nextBlinkAt = t + 2.5 + Math.random() * 2.4;
        }
      }
      let blinkVal = 0;
      if (t <= blinkEndAt) {
        const phase=1-(blinkEndAt-t)/.16;
        const closure=phase<.36?phase/.36:(1-phase)/.64;
        blinkVal = closure*closure*(3-2*closure);
      }

      // Dynamic micro-expression life blended with active ExpressionProfile
      const microSmileWave = Math.sin(t * 0.65) * 0.03;
      const targetSmile =
        curState === "SPEAKING"
          ? profile.smile * (1.0 - smoothMouth * 0.32) + microSmileWave
          : profile.smile + microSmileWave;

      const targetCheekSquint =
        curState === "SPEAKING"
          ? profile.cheekSquint * (1.0 - smoothMouth * 0.28)
          : profile.cheekSquint;

      const browBeat = accent * profile.browBeatGain * .34 + Math.sin(t * 1.15) * .035;
      const browStrength = .44 + .56 * reaction;
      const targetBrowR = profile.browR * browStrength + browBeat + gesture.brow;
      const targetBrowL = profile.browL * browStrength + browBeat + gesture.brow * .78;

      const faceFollow = easeTime(dt, .16);
      const browFollow = easeTime(dt, .11);
      const tiltFollow = easeTime(dt, .22);
      smoothSmile += (targetSmile - smoothSmile) * faceFollow;
      smoothCheekSquint += (targetCheekSquint - smoothCheekSquint) * faceFollow;
      smoothBrowR += (targetBrowR - smoothBrowR) * browFollow;
      smoothBrowL += (targetBrowL - smoothBrowL) * browFollow;
      smoothEyeOpen += (profile.eyeOpen * browStrength - smoothEyeOpen) * browFollow;
      smoothJawBias += (profile.jawBias - smoothJawBias) * faceFollow;
      smoothExprPitch += (profile.headPitch - smoothExprPitch) * tiltFollow;
      smoothExprYaw += (profile.headYaw - smoothExprYaw) * tiltFollow;
      smoothExprRoll += (profile.headRoll - smoothExprRoll) * tiltFollow;

      if (
        renderer && !paintPortrait && photoMesh &&
        basePos &&
        mouthLowerWeights &&
        mouthCornerWeights &&
        mouthCornerSide &&
        cheekWeights &&
        browRightWeights &&
        browLeftWeights &&
        eyeWeights &&
        lowerLidWeights &&
        breathWeights
      ) {
        const pos = photoMesh.geometry.attributes.position as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        const effJaw = effOralOpen;
        const jawDrop = effJaw * faceHeightWorld * (companion === "kabir" ? .038 : companion === "meera" ? .028 : .036);
        // Avoid snapping the mouth corners back between individual speech poses.
        smileAtCorners += ((curState==="SPEAKING" ? 0 : smoothSmile) - smileAtCorners)*easeTime(dt,.11);
        const cornerLift = smileAtCorners * faceHeightWorld * .012;
        const cheekLift = smoothCheekSquint * faceHeightWorld * 0.018;
        const lowerLidLift = (smoothCheekSquint * .009 + blinkVal * .009) * faceHeightWorld;
        const browAmp = faceHeightWorld * 0.034;
        const lidDrop = blinkVal * faceHeightWorld * 0.030;
        const eyeOpenLift = smoothEyeOpen * faceHeightWorld * 0.015;
        const breathPulse = (Math.sin(t * 1.45) * 0.5 + 0.5) * faceHeightWorld * 0.011;

        for (let i = 0; i < pos.count; i++) {
          const i3 = i * 3;
          const mwLow = mouthLowerWeights[i];
          const cw = mouthCornerWeights[i];
          const cSide = mouthCornerSide[i];
          const chw = cheekWeights[i];
          const brw = browRightWeights[i];
          const blw = browLeftWeights[i];
          const ew = eyeWeights[i];
          const llw = lowerLidWeights[i];
          const bw = breathWeights[i];

          arr[i3] = basePos[i3] + cw * cSide * cornerLift * .25;
          arr[i3 + 1] =
            basePos[i3 + 1] -
            mwLow * jawDrop +
            cw * cornerLift +
            chw * cheekLift +
            brw * smoothBrowR * browAmp +
            blw * smoothBrowL * browAmp -
            ew * lidDrop +
            ew * eyeOpenLift +
            llw * lowerLidLift +
            bw * breathPulse * 0.45;
          arr[i3 + 2] =
            basePos[i3 + 2] -
            mwLow * jawDrop * 0.42 +
            chw * cheekLift * 0.55 +
            bw * breathPulse;
        }
        pos.needsUpdate = true;
      }

      const yaw = smoothExprYaw + gesture.yaw;
      const pitch = smoothExprPitch + gesture.pitch;
      const roll = smoothExprRoll * .72 + gesture.roll;
      const follow = easeTime(dt, .055);
      rootGroup.rotation.y += (orbitRef.current.targetYaw + yaw - rootGroup.rotation.y) * follow;
      rootGroup.rotation.x += (orbitRef.current.targetPitch + pitch - rootGroup.rotation.x) * follow;
      rootGroup.rotation.z += (roll - rootGroup.rotation.z) * follow;

      if (paintPortrait && photoImage) {
        paintPortrait({
          photo: photoImage,
          sheet: mouthUniforms.uSheet.value?.image as HTMLImageElement | undefined,
          columns: mouthUniforms.uGrid.value.x,
          frame: mouthUniforms.uFrame.value,
          strength: strength.value,
          morph,
          mouthCenter: [
            mouthUniforms.uMouthCenter.value.x * photoImage.naturalWidth,
            (1 - mouthUniforms.uMouthCenter.value.y) * photoImage.naturalHeight,
          ],
          eyes: portraitEyes,
          blink: blinkVal,
          yaw: rootGroup.rotation.y,
          pitch: rootGroup.rotation.x,
          roll: rootGroup.rotation.z,
          breath: .5 + .5 * Math.sin(t * 1.45),
        });
      } else if (renderer) {
        try {
          renderer.render(scene, camera);
        } catch {
          startCanvasFallback();
        }
      }
    };
    animate();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h || (w === pixelWidth && h === pixelHeight)) return;
      pixelWidth = w;
      pixelHeight = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // Preserve the crop across mobile rotation and changes in call controls.
      if(companion){
        const fit=Math.max(camera.aspect*1.06,1.04)/Math.max(viewAspect*1.06,1.04);
        rootGroup.scale.setScalar(fit);
      }
      pixelRatio=density(w,h);
      renderer?.setDrawingBufferSize(w,h,pixelRatio);
      if (fallbackCanvas) {
        fallbackCanvas.width = Math.round(w * pixelRatio);
        fallbackCanvas.height = Math.round(h * pixelRatio);
      }
    };
    const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(handleResize) : null;
    resizeObserver?.observe(container);
    window.addEventListener("resize", handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      window.removeEventListener("resize", handleResize);
      if (photoMesh) {
        photoMesh.geometry.dispose();
        const mat = photoMesh.material as THREE.MeshStandardMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
      fallback?.dispose();
      renderer?.domElement.removeEventListener("webglcontextlost", handleContextLoss);
      renderer?.dispose();
      container.replaceChildren();
    };
  }, [photoUrl, landmarks, companion]);

  useEffect(() => {
    const audio = audioRef.current;
    setBlocked(false);
    setAudioPlaying(false);
    setVideoPlaying(false);
    audioEnvelope.current = null;
    if (!audio || !replyUrl) return;

    const prepareAnalyser = () => {
      if (analyserRef.current) {
        if (audioCtxRef.current?.state === "suspended") {
          void audioCtxRef.current.resume().catch(() => undefined);
        }
        return;
      }
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const existing = audioCtxRef.current;
        const ctx = existing ?? new AudioCtx();
        // A suspended graph can swallow otherwise playable media.
        if (ctx.state === "running") {
          const src = ctx.createMediaElementSource(audio);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          analyser.smoothingTimeConstant = 0.22;
          src.connect(analyser);
          analyser.connect(ctx.destination);
          audioCtxRef.current = ctx;
          analyserRef.current = analyser;
        } else if (!existing) {
          void ctx.close();
        }
      }
    };

    const controller = new AbortController();
    const { signal } = controller;
    const video = replyVideoRef.current;
    const filename = replyUrl.split("/").pop();
    const query = (companion === "kabir" || companion === "meera") && filename?.startsWith("av_audio_")
      ? new URLSearchParams({ companion, audio: filename })
      : null;
    let sheetPromise: Promise<void> | null = null;
    let envelopePromise: Promise<void> | null = null;
    const prepareSheet = () => {
      if (sheetPromise) return sheetPromise;
      sheetPromise = (async () => {
        if (!query || signal.aborted) return;
        const response = await fetch("/api/avatar/mouth?" + query, { signal });
        const count = Number(response.headers.get("X-Frames"));
        if (!response.ok || !count || signal.aborted) return;
        const objectUrl = URL.createObjectURL(await response.blob());
        try {
          const texture = await new THREE.TextureLoader().loadAsync(objectUrl);
          const sheet = texture.image as HTMLImageElement;
          if (signal.aborted || !validSpeechSheet(sheet.naturalWidth, sheet.naturalHeight, count)) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.minFilter = THREE.LinearFilter;
          texture.generateMipmaps = false;
          neural.current = { texture, count };
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      })();
      return sheetPromise;
    };
    const prepareEnvelope = () => {
      if (envelopePromise) return envelopePromise;
      envelopePromise = (async () => {
        if ((cuesRef.current?.length && query) || analyserRef.current
            || !replyUrl.startsWith("/api/uploads/av_audio_")
            || typeof OfflineAudioContext === "undefined" || signal.aborted) return;
        const response = await fetch(replyUrl, { signal });
        if (!response.ok || signal.aborted) return;
        const decoder = new OfflineAudioContext(1, 1, 16000);
        const decoded = await decoder.decodeAudioData(await response.arrayBuffer());
        if (!signal.aborted) audioEnvelope.current = speechEnvelope(decoded.getChannelData(0), decoded.sampleRate);
      })();
      return envelopePromise;
    };
    let playback: ReturnType<typeof startReplyPlayback> | null = null;
    const startAudioPlayback = () => {
      if (signal.aborted || playback) return;
      playback = startReplyPlayback({
        audio,
        audioUrl: replyUrl,
        video: query && renderedSpeech && video?.canPlayType("video/mp4")
          ? { element: video, url: "/api/avatar/mouth?" + query + "&format=av" }
          : null,
        onAudioFallback: () => {
          setVideoPlaying(false);
          prepareAnalyser();
          void prepareSheet().catch(() => undefined);
          void prepareEnvelope().catch(() => undefined);
        },
        onPlaying: isVideo => {
          setVideoPlaying(isVideo);
          setAudioPlaying(true);
          setBlocked(!isVideo && audioCtxRef.current?.state === "suspended");
          playbackCallbacks.current.onSpeakingChange?.(true);
        },
        onEnded: () => {
          setVideoPlaying(false);
          setAudioPlaying(false);
          setBlocked(false);
          playbackCallbacks.current.onSpeakingChange?.(false);
        },
        onError: () => {
          setVideoPlaying(false);
          setAudioPlaying(false);
          setBlocked(false);
          const callbacks = playbackCallbacks.current;
          if (callbacks.onPlaybackError) callbacks.onPlaybackError();
          else callbacks.onSpeakingChange?.(false);
        },
        onBlocked: () => setBlocked(true),
      });
      playReplyRef.current = playback.play;
    };
    if (renderedSpeech && query) {
      startAudioPlayback();
    } else {
      // Pre-fetch neural Wav2Lip sheet & audio envelope briefly so syllable 1 starts in tight sync.
      const preloads: Promise<unknown>[] = [prepareEnvelope().catch(() => undefined)];
      if (query) preloads.push(prepareSheet().catch(() => undefined));
      const waitMs = query ? 1850 : !cuesRef.current?.length ? 350 : 0;
      if (waitMs > 0) {
        void Promise.race([
          Promise.all(preloads),
          new Promise<void>(resolve => setTimeout(resolve, waitMs)),
        ]).then(startAudioPlayback);
      } else {
        startAudioPlayback();
      }
    }
    return () => {
      controller.abort();
      playReplyRef.current = null;
      playback?.stop();
      neural.current?.texture.dispose();
      neural.current = null;
      audioEnvelope.current = null;
    };
  }, [replyUrl, companion, renderedSpeech]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      audio?.pause();
      void audioCtxRef.current?.close();
      audioCtxRef.current = null;
      analyserRef.current = null;
    };
  }, []);

  useEffect(() => {
    const liveAudio = liveAudioRef.current;
    if (!liveMediaStream) {
      liveAnalyserRef.current = null;
      if (liveAudio) liveAudio.srcObject = null;
      return;
    }

    if (liveAudio) {
      liveAudio.muted = muted;
      liveAudio.srcObject = liveMediaStream;
      void liveAudio.play().catch(() => undefined);
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = audioCtxRef.current || new AudioCtx();
    audioCtxRef.current = ctx;
    if (ctx.state === "suspended") ctx.resume().catch(() => undefined);

    const streamSrc = ctx.createMediaStreamSource(liveMediaStream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.45;
    streamSrc.connect(analyser);
    liveAnalyserRef.current = analyser;

    return () => {
      streamSrc.disconnect();
      analyser.disconnect();
      liveAnalyserRef.current = null;
    };
  }, [liveMediaStream, muted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.muted = muted;
    }
    if (liveAudioRef.current) {
      liveAudioRef.current.muted = muted;
    }
  }, [muted]);

  const handleExportGlb = () => {
    if (!headGroupRef.current) return;
    setExportingGlb(true);
    setGlbNote(null);
    const exporter = new GLTFExporter();
    exporter.parse(
      headGroupRef.current,
      (result) => {
        setExportingGlb(false);
        const buffer = result as ArrayBuffer;
        const blob = new Blob([buffer], { type: "model/gltf-binary" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const safeName = (avatarName || "echoself_avatar").replace(/[^a-z0-9_-]/gi, "_").toLowerCase();
        a.href = url;
        a.download = `${safeName}_3d_blender.glb`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setGlbNote(`Exported ${safeName}_3d_blender.glb (File -> Import -> glTF 2.0 in Blender)`);
      },
      (err) => {
        setExportingGlb(false);
        setGlbNote(err instanceof Error ? err.message : "Failed to export .glb");
      },
      { binary: true },
    );
  };

  return (
    <div className="group relative h-full w-full select-none">
      {staticPhoto && <img src={photoUrl} alt={avatarName} className="absolute inset-0 size-full object-cover" />}
      {blocked && replyUrl && (
        <button className="absolute inset-0 z-30 m-auto h-fit w-fit rounded-full bg-black/80 px-4 py-2 text-white"
          onClick={() => {
            void audioCtxRef.current?.resume().then(() => setBlocked(false)).catch(() => undefined);
            playReplyRef.current?.();
          }}>Play reply</button>
      )}
      <div
        ref={mountRef}
        onPointerDown={(e) => {
          orbitRef.current.dragging = true;
          orbitRef.current.lastX = e.clientX;
          orbitRef.current.lastY = e.clientY;
        }}
        onPointerMove={(e) => {
          if (!orbitRef.current.dragging) return;
          const dx = e.clientX - orbitRef.current.lastX;
          const dy = e.clientY - orbitRef.current.lastY;
          orbitRef.current.lastX = e.clientX;
          orbitRef.current.lastY = e.clientY;
          orbitRef.current.targetYaw = Math.max(-0.45, Math.min(0.45, orbitRef.current.targetYaw + dx * 0.007));
          orbitRef.current.targetPitch = Math.max(-0.25, Math.min(0.25, orbitRef.current.targetPitch + dy * 0.005));
        }}
        onPointerUp={() => {
          orbitRef.current.dragging = false;
        }}
        onPointerLeave={() => {
          orbitRef.current.dragging = false;
        }}
        className="h-full w-full cursor-grab active:cursor-grabbing"
      />

      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        className="hidden"
      />
      <audio ref={liveAudioRef} autoPlay playsInline className="hidden" />
      {renderedSpeech && <video ref={replyVideoRef} muted={muted} playsInline preload="auto" aria-hidden="true"
        data-playing={videoPlaying}
        className={`pointer-events-none absolute inset-0 size-full object-cover ${videoPlaying ? "opacity-100" : "opacity-0"}`} />}

      {!compact && <>
      <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 rounded-full bg-zinc-950/75 border border-white/10 px-2.5 py-0.5 text-[10px] font-medium text-slate-200 backdrop-blur-md">
        <span className={`h-1.5 w-1.5 rounded-full ${audioPlaying || state === "SPEAKING" ? "animate-pulse bg-emerald-400" : "bg-slate-400"}`} />
        <span>{avatarName}</span>
      </div>

      </>}
      {/* Top-Right Interactive Expression Pill (Auto Context or Manual Expression Preview) */}
      {!compact && <div className="absolute top-2.5 right-2.5 z-20">
        <button
          type="button"
          onClick={() => setExprMenuOpen((open) => !open)}
          title="Switch avatar expression (Auto adapts naturally to conversation)"
          className="flex items-center gap-1.5 rounded-full bg-zinc-950/75 border border-white/15 px-2.5 py-0.5 text-[10px] font-medium text-emerald-200 hover:bg-zinc-900 backdrop-blur-md transition cursor-pointer"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span className="capitalize">
            {activeExprMode === "auto" ? `Auto · ${resolvedExpr}` : resolvedExpr}
          </span>
        </button>

        {exprMenuOpen && (
          <div className="absolute right-0 mt-1.5 max-h-[min(42vh,240px)] w-36 overflow-auto rounded-xl bg-zinc-950/95 border border-white/15 p-1 shadow-xl backdrop-blur-xl">
            {AVATAR_EXPRESSION_OPTIONS.map((opt) => {
              const selected = activeExprMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    if (onExpressionModeChange) {
                      onExpressionModeChange(opt.value);
                    } else {
                      setLocalExprMode(opt.value);
                    }
                    setExprMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1 text-left text-[11px] transition cursor-pointer ${
                    selected
                      ? "bg-emerald-400/20 font-semibold text-emerald-200"
                      : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <span>{opt.label}</span>
                  {selected && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                </button>
              );
            })}
          </div>
        )}
      </div>}

      {!compact && <>
      <div className="pointer-events-none absolute bottom-2.5 right-2.5 z-20 flex items-center gap-1.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
        <button
          type="button"
          onClick={() => {
            orbitRef.current.targetYaw = 0;
            orbitRef.current.targetPitch = 0;
          }}
          className="pointer-events-auto rounded-full bg-zinc-950/85 border border-white/10 px-2.5 py-1 text-[10px] font-medium text-zinc-300 hover:bg-zinc-900 backdrop-blur-md transition cursor-pointer"
        >
          Reset Angle
        </button>
        <button
          type="button"
          disabled={exportingGlb}
          onClick={handleExportGlb}
          className="pointer-events-auto rounded-full bg-emerald-500/25 border border-emerald-400/40 px-2.5 py-1 text-[10px] font-medium text-emerald-100 hover:bg-emerald-500/40 backdrop-blur-md transition cursor-pointer disabled:opacity-50"
        >
          {exportingGlb ? "Exporting..." : "Export .glb"}
        </button>
      </div>

      {glbNote && (
        <div className="absolute top-10 left-3 right-3 z-20 rounded-lg bg-zinc-950/90 border border-emerald-500/30 px-3 py-1.5 text-[11px] text-emerald-200 backdrop-blur-md">
          {glbNote}
        </div>
      )}
      </>}
    </div>
  );
}
