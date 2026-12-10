"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { AvatarLandmarks } from "@/lib/types";

export type Avatar3DStyle = "photo3d" | "animated";
export type AvatarExpression = "neutral" | "happy" | "curious" | "thinking" | "listening";

interface Avatar3DViewerProps {
  avatarName: string;
  photoUrl: string;
  landmarks?: AvatarLandmarks;
  state: "IDLE" | "LISTENING" | "PROCESSING" | "SPEAKING" | "INTERRUPTED" | "ERROR";
  expression?: AvatarExpression;
  audioUrl?: string | null;
  liveMediaStream?: MediaStream | null;
  muted?: boolean;
  defaultStyle?: Avatar3DStyle;
  onSpeakingChange?: (speaking: boolean) => void;
}

export function Avatar3DViewer({
  avatarName,
  photoUrl,
  landmarks,
  state,
  expression = "happy",
  audioUrl,
  liveMediaStream = null,
  muted = false,
  onSpeakingChange,
}: Avatar3DViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const liveAudioRef = useRef<HTMLAudioElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const liveAnalyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const headGroupRef = useRef<THREE.Group | null>(null);
  const stateRef = useRef(state);
  const exprRef = useRef<AvatarExpression>(expression);
  stateRef.current = state;
  exprRef.current = expression;

  const [exportingGlb, setExportingGlb] = useState(false);
  const [glbNote, setGlbNote] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const orbitRef = useRef({ targetYaw: 0, targetPitch: 0, dragging: false, lastX: 0, lastY: 0 });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;

    const width = Math.max(260, container.clientWidth);
    const height = Math.max(260, container.clientHeight);
    const viewAspect = width / height;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#111318");

    const fov = 32;
    const camera = new THREE.PerspectiveCamera(fov, viewAspect, 0.1, 50);
    camera.position.set(0, 0.06, 3.25);

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Bright natural studio illumination preserving exact skin & photo lighting
    const ambient = new THREE.AmbientLight(0xffffff, 2.35);
    const keyLight = new THREE.DirectionalLight(0xfffaf2, 0.55);
    keyLight.position.set(1.4, 2.0, 3.5);
    const fillLight = new THREE.DirectionalLight(0xeef6ff, 0.35);
    fillLight.position.set(-1.6, 0.5, 2.8);
    scene.add(ambient, keyLight, fillLight);

    const rootGroup = new THREE.Group();
    headGroupRef.current = rootGroup;
    scene.add(rootGroup);

    let photoMesh: THREE.Mesh | null = null;
    let basePos: Float32Array | null = null;
    let mouthLowerWeights: Float32Array | null = null;
    let mouthUpperWeights: Float32Array | null = null;
    let mouthCornerWeights: Float32Array | null = null;
    let mouthCornerSide: Float32Array | null = null;
    let browRightWeights: Float32Array | null = null;
    let browLeftWeights: Float32Array | null = null;
    let eyeWeights: Float32Array | null = null;
    let faceHeightWorld = 1.0;

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(
      photoUrl,
      (texture) => {
        if (disposed) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;

        const imgW = landmarks?.width || (texture.image as HTMLImageElement)?.width || 540;
        const imgH = landmarks?.height || (texture.image as HTMLImageElement)?.height || 720;
        const imgAspect = Math.max(0.55, Math.min(1.6, imgW / Math.max(1, imgH)));

        const visH = 2.0 * Math.tan((fov * Math.PI) / 360) * camera.position.z;
        const visW = visH * viewAspect;
        const planeW = Math.max(visW * 1.06, visH * imgAspect * 1.04);
        const planeH = planeW / imgAspect;

        const geom = new THREE.PlaneGeometry(planeW, planeH, 80, 80);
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

        mouthLowerWeights = new Float32Array(count);
        mouthUpperWeights = new Float32Array(count);
        mouthCornerWeights = new Float32Array(count);
        mouthCornerSide = new Float32Array(count);
        browRightWeights = new Float32Array(count);
        browLeftWeights = new Float32Array(count);
        eyeWeights = new Float32Array(count);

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

          // 1) Lower lip & chin jaw articulation
          const dJaw = Math.hypot((u - mx) / (mw * 0.90), (iy - (my + mw * 0.25)) / (mw * 0.62));
          if (dJaw < 1.0 && iy >= my - mw * 0.04) {
            mouthLowerWeights[i] = Math.pow(Math.cos((dJaw * Math.PI) / 2), 1.45);
          }
          // 2) Upper lip articulation
          const dUp = Math.hypot((u - mx) / (mw * 0.68), (iy - (my - mw * 0.06)) / (mw * 0.20));
          if (dUp < 1.0 && iy <= my + mw * 0.06) {
            mouthUpperWeights[i] = Math.pow(Math.cos((dUp * Math.PI) / 2), 1.6);
          }
          // 3) Smile corner & cheek lift around mouthRight & mouthLeft
          for (const [cx, cy, sgn] of [
            [mrPt[0], mrPt[1], -1],
            [mlPt[0], mlPt[1], 1],
          ] as const) {
            const dc = Math.hypot((u - cx) / (mw * 0.46), (iy - cy) / (mw * 0.36));
            if (dc < 1.0) {
              const wCorner = Math.pow(Math.cos((dc * Math.PI) / 2), 1.5);
              if (wCorner > mouthCornerWeights[i]) {
                mouthCornerWeights[i] = wCorner;
                mouthCornerSide[i] = sgn;
              }
            }
          }
          // 4) Eyebrow expression weights above right & left eyes
          const brD = Math.hypot(
            (u - rxEye[0]) / (frx * 0.28),
            (iy - (rxEye[1] - fry * 0.21)) / (fry * 0.11),
          );
          if (brD < 1.0) browRightWeights[i] = Math.cos((brD * Math.PI) / 2);

          const blD = Math.hypot(
            (u - lxEye[0]) / (frx * 0.28),
            (iy - (lxEye[1] - fry * 0.21)) / (fry * 0.11),
          );
          if (blD < 1.0) browLeftWeights[i] = Math.cos((blD * Math.PI) / 2);

          // 5) Upper eyelid blink weights
          for (const [ex, ey] of [rxEye, lxEye]) {
            const db = Math.hypot((u - ex) / (frx * 0.19), (iy - (ey - fry * 0.03)) / (fry * 0.09));
            if (db < 1.0 && iy <= ey + fry * 0.03) {
              eyeWeights[i] = Math.max(eyeWeights[i], Math.cos((db * Math.PI) / 2));
            }
          }
        }

        geom.computeVertexNormals();
        basePos = new Float32Array(pos.array);

        const material = new THREE.MeshStandardMaterial({
          map: texture,
          roughness: 0.78,
          metalness: 0.01,
          side: THREE.FrontSide,
        });
        photoMesh = new THREE.Mesh(geom, material);
        rootGroup.add(photoMesh);
      },
      undefined,
      () => {},
    );

    const freqBuf = new Uint8Array(128);
    let smoothMouth = 0;
    let smoothSmile = 0.2;
    let smoothBrowR = 0;
    let smoothBrowL = 0;
    const clockStart = performance.now();

    // Organic irregular single + double blink scheduler
    let nextBlinkAt = 2.4;
    let blinkEndAt = -1;
    let doDoubleBlink = false;

    const animate = () => {
      if (disposed) return;
      frameId = requestAnimationFrame(animate);

      const t = (performance.now() - clockStart) * 0.001;
      const curState = stateRef.current;
      const curExpr = exprRef.current;

      let rawOpen = 0;
      if (liveAnalyserRef.current) {
        liveAnalyserRef.current.getByteFrequencyData(freqBuf);
        let sum = 0;
        for (let b = 2; b < 28; b++) sum += freqBuf[b];
        rawOpen = Math.min(1.0, Math.pow(sum / (26 * 100), 1.15));
      } else if (analyserRef.current && audioRef.current && !audioRef.current.paused && !audioRef.current.ended) {
        analyserRef.current.getByteFrequencyData(freqBuf);
        let sum = 0;
        for (let b = 2; b < 28; b++) sum += freqBuf[b];
        rawOpen = Math.min(1.0, Math.pow(sum / (26 * 115), 1.15));
      } else if (curState === "SPEAKING") {
        rawOpen = 0.25 + 0.25 * Math.abs(Math.sin(t * 9.5) * Math.cos(t * 4.2));
      }

      smoothMouth = smoothMouth * 0.60 + rawOpen * 0.40;

      // Natural organic blinking with occasional double-blinks
      if (t >= nextBlinkAt && blinkEndAt < t) {
        blinkEndAt = t + 0.16;
        if (!doDoubleBlink && Math.random() < 0.22) {
          doDoubleBlink = true;
          nextBlinkAt = t + 0.28;
        } else {
          doDoubleBlink = false;
          nextBlinkAt = t + 2.6 + Math.random() * 2.4;
        }
      }
      let blinkVal = 0;
      if (t <= blinkEndAt) {
        blinkVal = Math.sin(((blinkEndAt - t) / 0.16) * Math.PI);
      }

      // Compute target natural facial expressions cleanly by state & emotion
      let targetSmile = curExpr === "happy" ? 0.55 : curExpr === "curious" ? 0.25 : 0.18;
      if (curState === "SPEAKING") {
        targetSmile = Math.max(0.2, targetSmile * (1.0 - smoothMouth * 0.45));
      } else if (curState === "PROCESSING") {
        targetSmile = 0.10;
      } else if (curState === "LISTENING") {
        targetSmile = 0.42;
      }

      let targetBrowR = smoothMouth * 0.55 + Math.sin(t * 0.9) * 0.08;
      let targetBrowL = smoothMouth * 0.55 + Math.sin(t * 0.9) * 0.08;
      if (curState === "LISTENING") {
        targetBrowR += 0.28;
        targetBrowL += 0.28;
      } else if (curState === "PROCESSING" || curExpr === "thinking") {
        targetBrowR += 0.45;
        targetBrowL -= 0.08;
      } else if (curExpr === "curious") {
        targetBrowR += 0.38;
        targetBrowL += 0.22;
      }

      smoothSmile += (targetSmile - smoothSmile) * 0.07;
      smoothBrowR += (targetBrowR - smoothBrowR) * 0.09;
      smoothBrowL += (targetBrowL - smoothBrowL) * 0.09;

      if (
        photoMesh &&
        basePos &&
        mouthLowerWeights &&
        mouthUpperWeights &&
        mouthCornerWeights &&
        mouthCornerSide &&
        browRightWeights &&
        browLeftWeights &&
        eyeWeights
      ) {
        const pos = photoMesh.geometry.attributes.position as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        const jawDrop = smoothMouth * faceHeightWorld * 0.052;
        const upperLift = smoothMouth * faceHeightWorld * 0.012;
        const cornerLift = smoothSmile * faceHeightWorld * 0.014;
        const browAmp = faceHeightWorld * 0.018;
        const lidDrop = blinkVal * faceHeightWorld * 0.022;

        for (let i = 0; i < pos.count; i++) {
          const i3 = i * 3;
          const mwLow = mouthLowerWeights[i];
          const mwUp = mouthUpperWeights[i];
          const cw = mouthCornerWeights[i];
          const cSide = mouthCornerSide[i];
          const brw = browRightWeights[i];
          const blw = browLeftWeights[i];
          const ew = eyeWeights[i];

          arr[i3] = basePos[i3] + cw * cSide * cornerLift * 0.35;
          arr[i3 + 1] =
            basePos[i3 + 1] -
            mwLow * jawDrop +
            mwUp * upperLift +
            cw * cornerLift +
            brw * smoothBrowR * browAmp +
            blw * smoothBrowL * browAmp -
            ew * lidDrop;
          arr[i3 + 2] = basePos[i3 + 2] - mwLow * jawDrop * 0.42;
        }
        pos.needsUpdate = true;
      }

      // Expressive video-call posture: subtle nod while listening, curious tilt while thinking, dynamic emphasis when speaking
      const nodPhase = curState === "LISTENING" ? Math.max(0, Math.sin(t * 2.1)) * 0.024 : 0;
      const thinkRoll = curState === "PROCESSING" ? 0.042 : Math.sin(t * 0.55) * 0.014;
      const speakSway = curState === "SPEAKING" ? 1.55 : 0.9;
      const idleYaw = Math.sin(t * 0.72) * 0.028 * speakSway;
      const idlePitch =
        Math.cos(t * 0.54) * 0.016 * speakSway +
        nodPhase +
        (curState === "SPEAKING" ? smoothMouth * 0.018 : 0);

      rootGroup.rotation.y += (orbitRef.current.targetYaw + idleYaw - rootGroup.rotation.y) * 0.08;
      rootGroup.rotation.x += (orbitRef.current.targetPitch + idlePitch - rootGroup.rotation.x) * 0.08;
      rootGroup.rotation.z += (thinkRoll - rootGroup.rotation.z) * 0.07;

      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = Math.max(260, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", handleResize);
      if (photoMesh) {
        photoMesh.geometry.dispose();
        const mat = photoMesh.material as THREE.MeshStandardMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
      renderer.dispose();
    };
  }, [photoUrl, landmarks]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;

    audio.muted = muted;
    audio.src = audioUrl;

    if (!analyserRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = audioCtxRef.current || new AudioCtx();
        const src = ctx.createMediaElementSource(audio);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.55;
        src.connect(analyser);
        analyser.connect(ctx.destination);
        audioCtxRef.current = ctx;
        sourceNodeRef.current = src;
        analyserRef.current = analyser;
      }
    }

    if (audioCtxRef.current?.state === "suspended") {
      audioCtxRef.current.resume().catch(() => undefined);
    }

    audio.play().catch(() => undefined);
  }, [audioUrl, muted]);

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
    analyser.fftSize = 256;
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
      if (state === "INTERRUPTED") {
        audio.pause();
        audio.currentTime = 0;
        setAudioPlaying(false);
      }
    }
    if (liveAudioRef.current) {
      liveAudioRef.current.muted = muted;
    }
  }, [state, muted]);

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
        onPlay={() => {
          setAudioPlaying(true);
          onSpeakingChange?.(true);
        }}
        onEnded={() => {
          setAudioPlaying(false);
          onSpeakingChange?.(false);
        }}
        onPause={() => {
          setAudioPlaying(false);
          onSpeakingChange?.(false);
        }}
        className="hidden"
      />
      <audio ref={liveAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Name Badge matching webcam tile */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 rounded-full bg-zinc-950/75 border border-white/10 px-2.5 py-0.5 text-[10px] font-medium text-slate-200 backdrop-blur-md">
        <span className={`h-1.5 w-1.5 rounded-full ${audioPlaying || state === "SPEAKING" ? "animate-pulse bg-emerald-400" : "bg-slate-400"}`} />
        <span>{avatarName}</span>
      </div>

      {/* Subtle hover-only 3D angle & Blender export controls */}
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
    </div>
  );
}
