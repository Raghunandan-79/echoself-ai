"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { AvatarLandmarks } from "@/lib/types";

export type Avatar3DStyle = "animated" | "photo3d";

interface Avatar3DViewerProps {
  avatarName: string;
  photoUrl: string;
  landmarks?: AvatarLandmarks;
  state: "IDLE" | "LISTENING" | "PROCESSING" | "SPEAKING" | "INTERRUPTED" | "ERROR";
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
  audioUrl,
  liveMediaStream = null,
  muted = false,
  defaultStyle = "animated",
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

  const [styleMode, setStyleMode] = useState<Avatar3DStyle>(defaultStyle);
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

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#07090d");

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 50);
    camera.position.set(0, 0.08, styleMode === "animated" ? 4.35 : 4.15);

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Three-point studio lighting + emerald conversational aura rim light
    const ambient = new THREE.AmbientLight(0xf8fafc, styleMode === "animated" ? 1.1 : 1.35);
    const keyLight = new THREE.DirectionalLight(0xfff5ea, styleMode === "animated" ? 1.35 : 0.95);
    keyLight.position.set(2.0, 2.5, 3.8);
    const rimLight = new THREE.DirectionalLight(0x34d399, styleMode === "animated" ? 1.15 : 0.45);
    rimLight.position.set(-2.6, 1.5, -2.0);
    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    fillLight.position.set(-1.8, -0.6, 2.6);
    scene.add(ambient, keyLight, rimLight, fillLight);

    const rootGroup = new THREE.Group();
    headGroupRef.current = rootGroup;
    scene.add(rootGroup);

    // --- State for Animated Character Mode ---
    let animPivot: THREE.Group | null = null;
    let eyelidL: THREE.Mesh | null = null;
    let eyelidR: THREE.Mesh | null = null;
    let browL: THREE.Mesh | null = null;
    let browR: THREE.Mesh | null = null;
    let lowerLipMesh: THREE.Mesh | null = null;
    let upperLipMesh: THREE.Mesh | null = null;
    let mouthInterior: THREE.Mesh | null = null;
    let teethLower: THREE.Mesh | null = null;
    let pupilL: THREE.Mesh | null = null;
    let pupilR: THREE.Mesh | null = null;
    let auraRing: THREE.Mesh | null = null;
    const animDisposables: Array<{ dispose: () => void }> = [];

    // --- State for Photo 3D Mode ---
    let photoMesh: THREE.Mesh | null = null;
    let basePos: Float32Array | null = null;
    let mouthLowerWeights: Float32Array | null = null;
    let mouthUpperWeights: Float32Array | null = null;
    let eyeWeights: Float32Array | null = null;
    let faceHeightWorld = 1.0;

    if (styleMode === "animated") {
      // Stylized expressive 3D companion (looks clean, expressive, zero seam artifacts)
      const skinMat = new THREE.MeshStandardMaterial({
        color: 0xe6baa0,
        roughness: 0.48,
        metalness: 0.04,
      });
      const hairMat = new THREE.MeshStandardMaterial({
        color: 0x181c26,
        roughness: 0.65,
        metalness: 0.12,
      });
      const outfitMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.55,
        metalness: 0.15,
      });
      const collarMat = new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x064e3b,
        emissiveIntensity: 0.45,
        roughness: 0.35,
        metalness: 0.25,
      });
      const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.15 });
      const irisMat = new THREE.MeshStandardMaterial({
        color: 0x1e3a5f,
        roughness: 0.2,
        metalness: 0.1,
      });
      const pupilMat = new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.1 });
      const lipMat = new THREE.MeshStandardMaterial({ color: 0xb96865, roughness: 0.42 });
      const cavityMat = new THREE.MeshBasicMaterial({ color: 0x1d090b });
      const teethMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25 });
      const auraMat = new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
      });
      animDisposables.push(
        skinMat,
        hairMat,
        outfitMat,
        collarMat,
        scleraMat,
        irisMat,
        pupilMat,
        lipMat,
        cavityMat,
        teethMat,
        auraMat,
      );

      // Halo ring behind companion reacting to voice energy
      const ringGeo = new THREE.RingGeometry(1.06, 1.11, 64);
      auraRing = new THREE.Mesh(ringGeo, auraMat);
      auraRing.position.set(0, 0.14, -0.65);
      rootGroup.add(auraRing);
      animDisposables.push(ringGeo);

      // Shoulders / hoodie torso (static anchor, subtle breathing)
      const neckGeo = new THREE.CylinderGeometry(0.22, 0.25, 0.46, 28);
      const neck = new THREE.Mesh(neckGeo, skinMat);
      neck.position.set(0, -0.62, -0.02);
      rootGroup.add(neck);

      const torsoGeo = new THREE.SphereGeometry(0.95, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.55);
      const torso = new THREE.Mesh(torsoGeo, outfitMat);
      torso.scale.set(1.08, 0.65, 0.52);
      torso.position.set(0, -1.25, -0.05);
      rootGroup.add(torso);

      const collarGeo = new THREE.TorusGeometry(0.27, 0.048, 16, 36);
      const collar = new THREE.Mesh(collarGeo, collarMat);
      collar.rotation.x = Math.PI * 0.52;
      collar.position.set(0, -0.78, 0.02);
      rootGroup.add(collar);
      animDisposables.push(neckGeo, torsoGeo, collarGeo);

      // Animated head pivot
      animPivot = new THREE.Group();
      animPivot.position.set(0, 0.18, 0);
      rootGroup.add(animPivot);

      // Stylized sculpted cranium
      const headGeo = new THREE.SphereGeometry(0.74, 48, 42);
      const headMesh = new THREE.Mesh(headGeo, skinMat);
      headMesh.scale.set(0.86, 1.06, 0.90);
      animPivot.add(headMesh);
      animDisposables.push(headGeo);

      // Jaw / chin contour
      const chinGeo = new THREE.SphereGeometry(0.45, 32, 24);
      const chinMesh = new THREE.Mesh(chinGeo, skinMat);
      chinMesh.scale.set(0.96, 0.85, 0.88);
      chinMesh.position.set(0, -0.34, 0.12);
      animPivot.add(chinMesh);
      animDisposables.push(chinGeo);

      // Ears
      const earGeo = new THREE.SphereGeometry(0.14, 20, 16);
      const earL = new THREE.Mesh(earGeo, skinMat);
      earL.scale.set(0.45, 1.15, 0.68);
      earL.position.set(-0.63, -0.02, 0.0);
      const earR = earL.clone();
      earR.position.x = 0.63;
      animPivot.add(earL, earR);
      animDisposables.push(earGeo);

      // Stylized hair cap + fringe volume
      const hairCapGeo = new THREE.SphereGeometry(0.77, 40, 32, 0, Math.PI * 2, 0, Math.PI * 0.58);
      const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
      hairCap.scale.set(0.88, 1.06, 0.92);
      hairCap.rotation.x = -0.18;
      hairCap.position.set(0, 0.07, -0.02);
      const crestGeo = new THREE.SphereGeometry(0.36, 28, 22);
      const crest = new THREE.Mesh(crestGeo, hairMat);
      crest.scale.set(1.25, 0.65, 1.15);
      crest.position.set(0.04, 0.58, 0.20);
      animPivot.add(hairCap, crest);
      animDisposables.push(hairCapGeo, crestGeo);

      // Nose bridge & tip
      const noseGeo = new THREE.ConeGeometry(0.085, 0.28, 20);
      const nose = new THREE.Mesh(noseGeo, skinMat);
      nose.rotation.x = 0.38;
      nose.position.set(0, -0.03, 0.69);
      animPivot.add(nose);
      animDisposables.push(noseGeo);

      // Expressive Left & Right Eyes + Eyelids
      const eyeGeo = new THREE.SphereGeometry(0.115, 24, 20);
      const irisGeo = new THREE.CircleGeometry(0.068, 24);
      const pupilGeo = new THREE.CircleGeometry(0.036, 20);
      const lidGeo = new THREE.SphereGeometry(0.123, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52);
      animDisposables.push(eyeGeo, irisGeo, pupilGeo, lidGeo);

      const makeEye = (side: -1 | 1) => {
        const g = new THREE.Group();
        g.position.set(side * 0.24, 0.14, 0.55);

        const globe = new THREE.Mesh(eyeGeo, scleraMat);
        globe.scale.set(1.0, 0.92, 0.72);
        g.add(globe);

        const iris = new THREE.Mesh(irisGeo, irisMat);
        iris.position.set(0, 0, 0.085);
        g.add(iris);

        const pupil = new THREE.Mesh(pupilGeo, pupilMat);
        pupil.position.set(0, 0, 0.088);
        g.add(pupil);

        const lid = new THREE.Mesh(lidGeo, skinMat);
        lid.scale.set(1.03, 0.96, 0.76);
        lid.rotation.x = -0.78;
        g.add(lid);

        animPivot!.add(g);
        return { pupil, lid };
      };

      const eyeL = makeEye(-1);
      const eyeR = makeEye(1);
      pupilL = eyeL.pupil;
      pupilR = eyeR.pupil;
      eyelidL = eyeL.lid;
      eyelidR = eyeR.lid;

      // Expressive Eyebrows
      const browGeo = new THREE.CapsuleGeometry(0.024, 0.16, 8, 12);
      browL = new THREE.Mesh(browGeo, hairMat);
      browL.rotation.z = Math.PI * 0.48;
      browL.position.set(-0.24, 0.30, 0.59);
      browR = new THREE.Mesh(browGeo, hairMat);
      browR.rotation.z = -Math.PI * 0.48;
      browR.position.set(0.24, 0.30, 0.59);
      animPivot.add(browL, browR);
      animDisposables.push(browGeo);

      // Articulated 3D Mouth (Interior Cavity + Upper Teeth + Upper Lip + Articulated Lower Jaw/Lip)
      const cavGeo = new THREE.SphereGeometry(0.14, 24, 16);
      mouthInterior = new THREE.Mesh(cavGeo, cavityMat);
      mouthInterior.scale.set(1.25, 0.22, 0.5);
      mouthInterior.position.set(0, -0.30, 0.59);
      animPivot.add(mouthInterior);

      const teethGeo = new THREE.BoxGeometry(0.18, 0.036, 0.04);
      const upperTeeth = new THREE.Mesh(teethGeo, teethMat);
      upperTeeth.position.set(0, -0.275, 0.625);
      teethLower = new THREE.Mesh(teethGeo, teethMat);
      teethLower.position.set(0, -0.32, 0.62);
      animPivot.add(upperTeeth, teethLower);

      const lipArcGeo = new THREE.CapsuleGeometry(0.025, 0.19, 8, 16);
      upperLipMesh = new THREE.Mesh(lipArcGeo, lipMat);
      upperLipMesh.rotation.z = Math.PI * 0.5;
      upperLipMesh.position.set(0, -0.275, 0.65);

      lowerLipMesh = new THREE.Mesh(lipArcGeo, lipMat);
      lowerLipMesh.rotation.z = Math.PI * 0.5;
      lowerLipMesh.position.set(0, -0.322, 0.648);
      animPivot.add(upperLipMesh, lowerLipMesh);
      animDisposables.push(cavGeo, teethGeo, lipArcGeo);
    } else {
      // Landmark-sculpted photorealistic portrait mesh mode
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

          const geom = new THREE.PlaneGeometry(planeW, planeH, 72, 72);
          const pos = geom.attributes.position as THREE.BufferAttribute;
          const uv = geom.attributes.uv as THREE.BufferAttribute;
          const count = pos.count;

          const fBox = landmarks?.faceBox;
          const fcx = fBox ? (fBox[0] + fBox[2] * 0.5) / imgW : 0.5;
          const fcy = fBox ? (fBox[1] + fBox[3] * 0.52) / imgH : 0.42;
          const frx = fBox ? Math.max(0.14, (fBox[2] * 0.54) / imgW) : 0.24;
          const fry = fBox ? Math.max(0.18, (fBox[3] * 0.58) / imgH) : 0.30;
          faceHeightWorld = fry * 2.0 * planeH;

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
              z += 0.38 * Math.sqrt(Math.max(0, 1.0 - normD * normD));
            }
            if (iy > fcy + fry * 0.72) {
              const bodyDrop = Math.min(1.0, (iy - (fcy + fry * 0.72)) / 0.42);
              const torsoArch = Math.max(0, 1.0 - Math.pow((u - fcx) / 0.52, 2));
              z += 0.16 * torsoArch * bodyDrop;
            }
            const edgeFade = Math.min(u, 1 - u, v, 1 - v);
            if (edgeFade < 0.08) z *= edgeFade / 0.08;

            const dNoseX = (u - nosePt[0]) / (frx * 0.22);
            const bridgeY = (iy - (nosePt[1] - fry * 0.12)) / (fry * 0.32);
            const dNose = Math.hypot(dNoseX, bridgeY);
            if (dNose < 1.0) z += 0.15 * Math.pow(Math.cos((dNose * Math.PI) / 2), 1.6);

            for (const [ex, ey] of [rxEye, lxEye]) {
              const de = Math.hypot((u - ex) / (frx * 0.22), (iy - ey) / (fry * 0.14));
              if (de < 1.0) z -= 0.032 * Math.cos((de * Math.PI) / 2);
            }

            pos.setZ(i, z);

            const dJaw = Math.hypot((u - mx) / (mw * 0.92), (iy - (my + mw * 0.26)) / (mw * 0.65));
            if (dJaw < 1.0 && iy >= my - mw * 0.05) {
              mouthLowerWeights[i] = Math.pow(Math.cos((dJaw * Math.PI) / 2), 1.4);
            }
            const dUp = Math.hypot((u - mx) / (mw * 0.72), (iy - (my - mw * 0.06)) / (mw * 0.22));
            if (dUp < 1.0 && iy <= my + mw * 0.06) {
              mouthUpperWeights[i] = Math.pow(Math.cos((dUp * Math.PI) / 2), 1.6);
            }
            for (const [ex, ey] of [rxEye, lxEye]) {
              const db = Math.hypot((u - ex) / (frx * 0.19), (iy - (ey - fry * 0.04)) / (fry * 0.09));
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
          photoMesh = new THREE.Mesh(geom, material);
          rootGroup.add(photoMesh);
        },
        undefined,
        () => {},
      );
    }

    const freqBuf = new Uint8Array(128);
    let smoothMouth = 0;
    const clockStart = performance.now();

    const animate = () => {
      if (disposed) return;
      frameId = requestAnimationFrame(animate);

      const t = (performance.now() - clockStart) * 0.001;
      const curState = stateRef.current;

      // Measure audio vocal energy (live WebRTC MediaStream first, otherwise recorded clip)
      let rawOpen = 0;
      if (liveAnalyserRef.current) {
        liveAnalyserRef.current.getByteFrequencyData(freqBuf);
        let sum = 0;
        for (let b = 2; b < 28; b++) sum += freqBuf[b];
        rawOpen = Math.min(1.0, Math.pow(sum / (26 * 105), 1.15));
      } else if (analyserRef.current && audioRef.current && !audioRef.current.paused && !audioRef.current.ended) {
        analyserRef.current.getByteFrequencyData(freqBuf);
        let sum = 0;
        for (let b = 2; b < 28; b++) sum += freqBuf[b];
        rawOpen = Math.min(1.0, Math.pow(sum / (26 * 120), 1.15));
      } else if (curState === "SPEAKING") {
        rawOpen = 0.28 + 0.30 * Math.abs(Math.sin(t * 9.5) * Math.cos(t * 4.2));
      }

      smoothMouth = smoothMouth * 0.62 + rawOpen * 0.38;

      // Natural blink every ~3.4s
      const blinkCycle = t % 3.4;
      let blinkVal = 0;
      if (blinkCycle > 3.22) {
        blinkVal = Math.sin(((blinkCycle - 3.22) / 0.18) * Math.PI);
      }

      if (styleMode === "animated" && animPivot) {
        // Expressive eyelid blinks
        const lidRot = -0.82 + blinkVal * 0.92;
        if (eyelidL) eyelidL.rotation.x = lidRot;
        if (eyelidR) eyelidR.rotation.x = lidRot;

        // Subtle lifelike eye gaze shift
        const gazeX = Math.sin(t * 0.65) * 0.012;
        const gazeY = curState === "PROCESSING" ? 0.014 : Math.cos(t * 0.42) * 0.006;
        if (pupilL) pupilL.position.set(gazeX, gazeY, 0.088);
        if (pupilR) pupilR.position.set(gazeX, gazeY, 0.088);

        // Expressive eyebrows based on state + speech emphasis
        const browRaise =
          curState === "PROCESSING"
            ? 0.025
            : curState === "LISTENING"
              ? 0.016
              : smoothMouth * 0.024;
        const browTilt = curState === "PROCESSING" ? 0.14 : 0.0;
        if (browL) {
          browL.position.y = 0.30 + browRaise;
          browL.rotation.z = Math.PI * 0.48 - browTilt;
        }
        if (browR) {
          browR.position.y = 0.30 + browRaise;
          browR.rotation.z = -Math.PI * 0.48 + browTilt;
        }

        // Articulated 3D mouth cavity, teeth & jaw
        const openAmt = smoothMouth * 0.095;
        if (lowerLipMesh) lowerLipMesh.position.y = -0.322 - openAmt;
        if (teethLower) teethLower.position.y = -0.318 - openAmt * 0.85;
        if (upperLipMesh) upperLipMesh.position.y = -0.275 + smoothMouth * 0.014;
        if (mouthInterior) {
          mouthInterior.position.y = -0.298 - openAmt * 0.48;
          mouthInterior.scale.set(1.22 - smoothMouth * 0.14, 0.22 + smoothMouth * 0.72, 0.5);
        }

        // Expressive head tilt & voice halo
        const swayAmp = curState === "SPEAKING" ? 1.55 : curState === "LISTENING" ? 0.7 : 1.0;
        animPivot.rotation.z = Math.sin(t * 0.85) * 0.032 * swayAmp + (curState === "PROCESSING" ? 0.06 : 0);
        animPivot.rotation.x = Math.cos(t * 0.65) * 0.025 * swayAmp + smoothMouth * 0.035;
        animPivot.rotation.y = Math.sin(t * 0.52) * 0.04 * swayAmp;

        if (auraRing) {
          const s = 1.0 + smoothMouth * 0.08 + Math.sin(t * 2.2) * 0.012;
          auraRing.scale.set(s, s, 1);
          const m = auraRing.material as THREE.MeshBasicMaterial;
          m.opacity = curState === "SPEAKING" ? 0.42 + smoothMouth * 0.35 : curState === "LISTENING" ? 0.45 : 0.18;
          m.color.setHex(curState === "LISTENING" ? 0xf43f5e : 0x34d399);
        }
      } else if (photoMesh && basePos && mouthLowerWeights && mouthUpperWeights && eyeWeights) {
        const pos = photoMesh.geometry.attributes.position as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        const jawDrop = smoothMouth * faceHeightWorld * 0.055;
        const upperLift = smoothMouth * faceHeightWorld * 0.012;
        const lidDrop = blinkVal * faceHeightWorld * 0.022;

        for (let i = 0; i < pos.count; i++) {
          const i3 = i * 3;
          const mwLow = mouthLowerWeights[i];
          const mwUp = mouthUpperWeights[i];
          const ew = eyeWeights[i];

          arr[i3] = basePos[i3];
          arr[i3 + 1] = basePos[i3 + 1] - mwLow * jawDrop + mwUp * upperLift - ew * lidDrop;
          arr[i3 + 2] = basePos[i3 + 2] - mwLow * jawDrop * 0.45;
        }
        pos.needsUpdate = true;
      }

      const swayScale = curState === "SPEAKING" ? 1.35 : 0.9;
      const idleYaw = Math.sin(t * 0.72) * 0.04 * swayScale;
      const idlePitch = Math.cos(t * 0.55) * 0.02 * swayScale + (curState === "LISTENING" ? 0.03 : 0);

      rootGroup.rotation.y += (orbitRef.current.targetYaw + idleYaw - rootGroup.rotation.y) * 0.08;
      rootGroup.rotation.x += (orbitRef.current.targetPitch + idlePitch - rootGroup.rotation.x) * 0.08;
      rootGroup.position.y = Math.sin(t * 1.1) * 0.015;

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
      for (const d of animDisposables) d.dispose();
      if (photoMesh) {
        photoMesh.geometry.dispose();
        const mat = photoMesh.material as THREE.MeshStandardMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
      renderer.dispose();
    };
  }, [photoUrl, landmarks, styleMode]);

  // Play recorded audio clip via Web Audio AnalyserNode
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

  // Attach live WebRTC MediaStream for real-time lip sync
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
        a.download = `${safeName}_${styleMode}_blender.glb`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setGlbNote(`Exported ${safeName}_${styleMode}_blender.glb (File -> Import -> glTF 2.0 in Blender)`);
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

      {/* Top Style Switch inside 3D Stage */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1 rounded-full bg-zinc-950/80 border border-white/10 p-0.5 text-[10px] backdrop-blur-md">
        <button
          type="button"
          onClick={() => setStyleMode("animated")}
          className={`rounded-full px-2.5 py-1 font-medium transition ${
            styleMode === "animated" ? "bg-emerald-400 text-slate-950" : "text-slate-300 hover:text-white"
          }`}
        >
          Animated 3D
        </button>
        <button
          type="button"
          onClick={() => setStyleMode("photo3d")}
          className={`rounded-full px-2.5 py-1 font-medium transition ${
            styleMode === "photo3d" ? "bg-white text-slate-950" : "text-slate-300 hover:text-white"
          }`}
        >
          Photo 3D
        </button>
      </div>

      {/* Bottom 3D & Blender Export Overlay Controls */}
      <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-zinc-950/80 border border-white/10 px-2.5 py-1 text-[10px] text-zinc-300 backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span>Drag to rotate</span>
          {(audioPlaying || Boolean(liveMediaStream)) && (
            <span className="text-emerald-300 font-medium">
              · {liveMediaStream ? "Real-Time WebRTC Sync" : "3D Lip Sync Active"}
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
            {exportingGlb ? "Exporting..." : "Export .glb (Blender)"}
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
