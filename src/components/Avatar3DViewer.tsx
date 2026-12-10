"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { AvatarLandmarks } from "@/lib/types";

interface Avatar3DViewerProps {
  avatarName: string;
  photoUrl: string;
  landmarks?: AvatarLandmarks;
  state: "IDLE" | "LISTENING" | "PROCESSING" | "SPEAKING" | "INTERRUPTED" | "ERROR";
  audioUrl?: string | null;
  liveMediaStream?: MediaStream | null;
  muted?: boolean;
  onSpeakingChange?: (speaking: boolean) => void;
}

export function Avatar3DViewer({
  avatarName,
  photoUrl,
  landmarks,
  state,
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
  stateRef.current = state;

  const [exportingGlb, setExportingGlb] = useState(false);
  const [glbNote, setGlbNote] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const orbitRef = useRef({ targetYaw: 0, targetPitch: 0, dragging: false, lastX: 0, lastY: 0 });

  // Build Three.js sculpted 3D relief head & animation loop
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;

    const width = Math.max(260, container.clientWidth);
    const height = Math.max(260, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#09090b");

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 50);
    camera.position.set(0, 0.04, 4.15);

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Studio 3-point lighting for natural facial relief
    const ambient = new THREE.AmbientLight(0xffffff, 1.35);
    const keyLight = new THREE.DirectionalLight(0xfff4e8, 0.95);
    keyLight.position.set(1.8, 2.2, 3.6);
    const rimLight = new THREE.DirectionalLight(0x34d399, 0.45);
    rimLight.position.set(-2.5, 1.2, -1.6);
    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.35);
    fillLight.position.set(-1.6, -0.8, 2.4);
    scene.add(ambient, keyLight, rimLight, fillLight);

    const headGroup = new THREE.Group();
    headGroupRef.current = headGroup;
    scene.add(headGroup);

    let mesh: THREE.Mesh | null = null;
    let basePos: Float32Array | null = null;
    let mouthLowerWeights: Float32Array | null = null;
    let mouthUpperWeights: Float32Array | null = null;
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

        const imgW = landmarks?.width || (texture.image as HTMLImageElement)?.width || 512;
        const imgH = landmarks?.height || (texture.image as HTMLImageElement)?.height || 512;
        const aspect = Math.max(0.6, Math.min(1.5, imgW / Math.max(1, imgH)));
        const planeH = 2.45;
        const planeW = planeH * aspect;

        const segsX = 72;
        const segsY = 72;
        const geom = new THREE.PlaneGeometry(planeW, planeH, segsX, segsY);
        const pos = geom.attributes.position as THREE.BufferAttribute;
        const uv = geom.attributes.uv as THREE.BufferAttribute;
        const count = pos.count;

        // Landmark normalized coordinates (u: 0..1 left->right, iy: 0..1 top->bottom)
        const fBox = landmarks?.faceBox;
        const fcx = fBox ? (fBox[0] + fBox[2] * 0.5) / imgW : 0.5;
        const fcy = fBox ? (fBox[1] + fBox[3] * 0.52) / imgH : 0.42;
        const frx = fBox ? Math.max(0.14, (fBox[2] * 0.54) / imgW) : 0.24;
        const fry = fBox ? Math.max(0.18, (fBox[3] * 0.58) / imgH) : 0.30;
        faceHeightWorld = fry * 2.0 * planeH;

        const rxEye = landmarks?.rightEye ? [landmarks.rightEye[0] / imgW, landmarks.rightEye[1] / imgH] : [fcx - frx * 0.34, fcy - fry * 0.22];
        const lxEye = landmarks?.leftEye ? [landmarks.leftEye[0] / imgW, landmarks.leftEye[1] / imgH] : [fcx + frx * 0.34, fcy - fry * 0.22];
        const nosePt = landmarks?.nose ? [landmarks.nose[0] / imgW, landmarks.nose[1] / imgH] : [fcx, fcy + fry * 0.08];
        const mrPt = landmarks?.mouthRight ? [landmarks.mouthRight[0] / imgW, landmarks.mouthRight[1] / imgH] : [fcx - frx * 0.26, fcy + fry * 0.42];
        const mlPt = landmarks?.mouthLeft ? [landmarks.mouthLeft[0] / imgW, landmarks.mouthLeft[1] / imgH] : [fcx + frx * 0.26, fcy + fry * 0.42];
        const mx = (mrPt[0] + mlPt[0]) * 0.5;
        const my = (mrPt[1] + mlPt[1]) * 0.5;
        const mw = Math.max(0.06, Math.hypot(mlPt[0] - mrPt[0], mlPt[1] - mrPt[1]));

        mouthLowerWeights = new Float32Array(count);
        mouthUpperWeights = new Float32Array(count);
        eyeWeights = new Float32Array(count);

        for (let i = 0; i < count; i++) {
          const u = uv.getX(i);
          const v = uv.getY(i);
          const iy = 1.0 - v; // top-down image Y

          // Soft cylindrical torso/neck relief beneath head
          const dxFace = (u - fcx) / frx;
          const dyFace = (iy - fcy) / fry;
          const dFace = Math.hypot(dxFace, dyFace);

          let z = 0;
          if (dFace < 1.15) {
            const normD = Math.min(1.0, dFace / 1.15);
            z += 0.38 * Math.sqrt(Math.max(0, 1.0 - normD * normD));
          }

          // Smooth shoulder / chest curve under head so portrait sits in 3D space naturally
          if (iy > fcy + fry * 0.72) {
            const bodyDrop = Math.min(1.0, (iy - (fcy + fry * 0.72)) / 0.42);
            const torsoArch = Math.max(0, 1.0 - Math.pow((u - fcx) / 0.52, 2));
            z += 0.16 * torsoArch * bodyDrop;
          }

          // Subtle background taper so borders recede cleanly
          const edgeFade = Math.min(u, 1 - u, v, 1 - v);
          if (edgeFade < 0.08) {
            z *= edgeFade / 0.08;
          }

          // Nose bridge & tip protrusion
          const dNoseX = (u - nosePt[0]) / (frx * 0.22);
          const bridgeY = (iy - (nosePt[1] - fry * 0.12)) / (fry * 0.32);
          const dNose = Math.hypot(dNoseX, bridgeY);
          if (dNose < 1.0) {
            z += 0.15 * Math.pow(Math.cos((dNose * Math.PI) / 2), 1.6);
          }

          // Eye socket subtle recess
          for (const [ex, ey] of [rxEye, lxEye]) {
            const de = Math.hypot((u - ex) / (frx * 0.22), (iy - ey) / (fry * 0.14));
            if (de < 1.0) {
              z -= 0.032 * Math.cos((de * Math.PI) / 2);
            }
          }

          // Brow ridge & cheekbones
          const lipDist = Math.hypot((u - mx) / (mw * 0.7), (iy - my) / (mw * 0.32));
          if (lipDist < 1.0) {
            z += 0.025 * Math.cos((lipDist * Math.PI) / 2);
          }

          pos.setZ(i, z);

          // Precompute real-time deformation weights
          // 1) Lower lip + jaw weight for audio-driven opening
          const jawDx = (u - mx) / (mw * 0.92);
          const jawDy = (iy - (my + mw * 0.26)) / (mw * 0.65);
          const dJaw = Math.hypot(jawDx, jawDy);
          if (dJaw < 1.0 && iy >= my - mw * 0.05) {
            mouthLowerWeights[i] = Math.pow(Math.cos((dJaw * Math.PI) / 2), 1.4);
          }

          // 2) Subtle upper lip lift during wide vowels
          const upDx = (u - mx) / (mw * 0.72);
          const upDy = (iy - (my - mw * 0.06)) / (mw * 0.22);
          const dUp = Math.hypot(upDx, upDy);
          if (dUp < 1.0 && iy <= my + mw * 0.06) {
            mouthUpperWeights[i] = Math.pow(Math.cos((dUp * Math.PI) / 2), 1.6);
          }

          // 3) Upper eyelid blink weights
          for (const [ex, ey] of [rxEye, lxEye]) {
            const bDx = (u - ex) / (frx * 0.19);
            const bDy = (iy - (ey - fry * 0.04)) / (fry * 0.09);
            const db = Math.hypot(bDx, bDy);
            if (db < 1.0 && iy <= ey + fry * 0.03) {
              eyeWeights[i] = Math.max(eyeWeights[i], Math.cos((db * Math.PI) / 2));
            }
          }
        }

        geom.computeVertexNormals();
        basePos = new Float32Array(pos.array);

        const material = new THREE.MeshStandardMaterial({
          map: texture,
          roughness: 0.68,
          metalness: 0.03,
          side: THREE.DoubleSide,
        });

        mesh = new THREE.Mesh(geom, material);
        headGroup.add(mesh);
      },
      undefined,
      () => {
        // Ignore transient image load cancel
      },
    );

    const freqBuf = new Uint8Array(128);
    let smoothMouth = 0;
    const clockStart = performance.now();

    const animate = () => {
      if (disposed) return;
      frameId = requestAnimationFrame(animate);

      const t = (performance.now() - clockStart) * 0.001;
      const curState = stateRef.current;

      // Measure audio vocal energy from live WebRTC stream first, otherwise recorded clip analyser
      let rawOpen = 0;
      if (liveAnalyserRef.current) {
        liveAnalyserRef.current.getByteFrequencyData(freqBuf);
        let sum = 0;
        for (let b = 2; b < 28; b++) {
          sum += freqBuf[b];
        }
        rawOpen = Math.min(1.0, Math.pow(sum / (26 * 110), 1.15));
      } else if (analyserRef.current && audioRef.current && !audioRef.current.paused && !audioRef.current.ended) {
        analyserRef.current.getByteFrequencyData(freqBuf);
        let sum = 0;
        // Focus bins ~2..28 covering fundamental & speech formants
        for (let b = 2; b < 28; b++) {
          sum += freqBuf[b];
        }
        rawOpen = Math.min(1.0, Math.pow(sum / (26 * 125), 1.15));
      } else if (curState === "SPEAKING") {
        // Gentle fallback cadence if WebAudio CORS/mute prevents analyser amplitude
        rawOpen = 0.25 + 0.25 * Math.abs(Math.sin(t * 9.5) * Math.cos(t * 4.2));
      }

      smoothMouth = smoothMouth * 0.68 + rawOpen * 0.32;

      // Blink every ~3.4s for 140ms
      const blinkCycle = t % 3.4;
      let blinkVal = 0;
      if (blinkCycle > 3.22) {
        blinkVal = Math.sin(((blinkCycle - 3.22) / 0.18) * Math.PI);
      }

      if (mesh && basePos && mouthLowerWeights && mouthUpperWeights && eyeWeights) {
        const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        const jawDrop = smoothMouth * faceHeightWorld * 0.055;
        const upperLift = smoothMouth * faceHeightWorld * 0.012;
        const lidDrop = blinkVal * faceHeightWorld * 0.022;

        for (let i = 0; i < pos.count; i++) {
          const i3 = i * 3;
          const bx = basePos[i3];
          const by = basePos[i3 + 1];
          const bz = basePos[i3 + 2];

          const mwLow = mouthLowerWeights[i];
          const mwUp = mouthUpperWeights[i];
          const ew = eyeWeights[i];

          arr[i3] = bx;
          arr[i3 + 1] = by - mwLow * jawDrop + mwUp * upperLift - ew * lidDrop;
          arr[i3 + 2] = bz - mwLow * jawDrop * 0.45;
        }
        pos.needsUpdate = true;
      }

      // Natural head micro-motion + mouse drag orbit
      const swayScale = curState === "SPEAKING" ? 1.5 : curState === "PROCESSING" ? 0.5 : 1.0;
      const idleYaw = Math.sin(t * 0.75) * 0.045 * swayScale;
      const idlePitch = Math.cos(t * 0.55) * 0.025 * swayScale + (curState === "LISTENING" ? 0.03 : 0);

      headGroup.rotation.y += (orbitRef.current.targetYaw + idleYaw - headGroup.rotation.y) * 0.08;
      headGroup.rotation.x += (orbitRef.current.targetPitch + idlePitch - headGroup.rotation.x) * 0.08;
      headGroup.position.y = Math.sin(t * 1.1) * 0.015;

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
      if (mesh) {
        mesh.geometry.dispose();
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
      renderer.dispose();
    };
  }, [photoUrl, landmarks]);

  // Play incoming synthesized audio via Web Audio AnalyserNode
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;

    audio.muted = muted;
    audio.src = audioUrl;

    const ensureAnalyser = () => {
      if (analyserRef.current) return;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const src = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.55;
      src.connect(analyser);
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      sourceNodeRef.current = src;
      analyserRef.current = analyser;
    };

    ensureAnalyser();
    if (audioCtxRef.current?.state === "suspended") {
      audioCtxRef.current.resume().catch(() => undefined);
    }

    audio.play().catch(() => undefined);
  }, [audioUrl, muted]);

  // Attach live WebRTC incoming MediaStream -> hidden <audio> + Web Audio AnalyserNode for zero-latency 3D lip-sync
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
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => undefined);
    }

    const streamSrc = ctx.createMediaStreamSource(liveMediaStream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.45;
    // Note: liveAudio plays the stream cleanly; don't connect analyser to ctx.destination to avoid double echo
    streamSrc.connect(analyser);
    liveAnalyserRef.current = analyser;

    return () => {
      streamSrc.disconnect();
      analyser.disconnect();
      liveAnalyserRef.current = null;
    };
  }, [liveMediaStream, muted]);

  // Interrupt playback cleanly if user triggers interrupt or mute changes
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
        setGlbNote(`Exported ${safeName}_3d_blender.glb (open in Blender via File -> Import -> glTF 2.0)`);
      },
      (err) => {
        setExportingGlb(false);
        setGlbNote(err instanceof Error ? err.message : "Failed to export .glb");
      },
      { binary: true },
    );
  };

  return (
    <div className="relative h-full w-full select-none">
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
          orbitRef.current.targetYaw = Math.max(-0.62, Math.min(0.62, orbitRef.current.targetYaw + dx * 0.008));
          orbitRef.current.targetPitch = Math.max(-0.35, Math.min(0.35, orbitRef.current.targetPitch + dy * 0.006));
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

      {/* Interactive 3D & Blender Export Overlay Controls */}
      <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-zinc-950/80 border border-white/10 px-2.5 py-1 text-[10px] text-zinc-300 backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span>Drag to rotate 3D mesh</span>
          {(audioPlaying || Boolean(liveMediaStream)) && (
            <span className="text-emerald-300 font-medium">
              · {liveMediaStream ? "Real-Time WebRTC Call Sync" : "Live 3D Lip Sync"}
            </span>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              orbitRef.current.targetYaw = 0;
              orbitRef.current.targetPitch = 0;
            }}
            className="rounded-lg bg-zinc-950/85 border border-white/10 px-2.5 py-1 text-[10px] font-medium text-zinc-300 hover:bg-zinc-900 backdrop-blur-md transition cursor-pointer"
          >
            Reset Angle
          </button>
          <button
            type="button"
            disabled={exportingGlb}
            onClick={handleExportGlb}
            className="rounded-lg bg-emerald-500/20 border border-emerald-400/35 px-2.5 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-500/30 backdrop-blur-md transition cursor-pointer disabled:opacity-50"
          >
            {exportingGlb ? "Exporting..." : "Export 3D (.glb) for Blender"}
          </button>
        </div>
      </div>

      {glbNote && (
        <div className="absolute top-12 left-3 right-3 z-20 rounded-lg bg-zinc-950/90 border border-emerald-500/30 px-3 py-1.5 text-[11px] text-emerald-200 backdrop-blur-md">
          {glbNote}
        </div>
      )}
    </div>
  );
}
