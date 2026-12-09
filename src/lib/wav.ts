import type { WavAnalysis } from "./types";

function defaultDsp(summary: string): WavAnalysis["recommendedDsp"] {
  return {
    highpassHz: 85,
    reverbRoomSize: 0.22,
    reverbWetLevel: 0.14,
    compressorThresholdDb: -18,
    gainBoostDb: 0,
    summary,
  };
}

/**
 * Pure TypeScript PCM WAV analyzer for extracting acoustic room/level metrics
 * (RMS dB, peak dB, silence ratio, noise floor) and generating a matching
 * Pedalboard DSP recommendation without external binaries.
 */
export function analyzeWavBuffer(buf: Buffer): WavAnalysis {
  if (
    buf.length < 44 ||
    buf.toString("ascii", 0, 4) !== "RIFF" ||
    buf.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return {
      isWav: false,
      recommendedDsp: defaultDsp("Uploaded audio is not uncompressed PCM WAV; using balanced voice preset."),
    };
  }

  let offset = 12;
  let audioFormat = 1;
  let channels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    if (chunkId === "fmt " && bodyStart + 16 <= buf.length) {
      audioFormat = buf.readUInt16LE(bodyStart);
      channels = buf.readUInt16LE(bodyStart + 2);
      sampleRate = buf.readUInt32LE(bodyStart + 4);
      bitsPerSample = buf.readUInt16LE(bodyStart + 14);
    } else if (chunkId === "data") {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, buf.length - bodyStart);
      break;
    }
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset === -1 || dataSize <= 0 || (audioFormat !== 1 && audioFormat !== 3)) {
    return {
      isWav: false,
      recommendedDsp: defaultDsp("Compressed or unsupported WAV encoding; using balanced voice preset."),
    };
  }

  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const totalFrames = Math.floor(dataSize / (bytesPerSample * channels));
  if (totalFrames === 0 || sampleRate === 0) {
    return {
      isWav: false,
      recommendedDsp: defaultDsp("Empty WAV audio; using default DSP preset."),
    };
  }

  const samples = new Float32Array(totalFrames);
  const stride = bytesPerSample * channels;

  for (let i = 0; i < totalFrames; i++) {
    const pos = dataOffset + i * stride;
    if (pos + bytesPerSample > buf.length) break;
    if (audioFormat === 3 && bitsPerSample === 32) {
      samples[i] = buf.readFloatLE(pos);
    } else if (bitsPerSample === 16) {
      samples[i] = buf.readInt16LE(pos) / 32768;
    } else if (bitsPerSample === 24) {
      const b0 = buf[pos] ?? 0;
      const b1 = buf[pos + 1] ?? 0;
      const b2 = buf[pos + 2] ?? 0;
      let val = (b2 << 16) | (b1 << 8) | b0;
      if (val & 0x800000) val |= ~0xffffff;
      samples[i] = val / 8388608;
    } else if (bitsPerSample === 32) {
      samples[i] = buf.readInt32LE(pos) / 2147483648;
    } else {
      samples[i] = ((buf[pos] ?? 128) - 128) / 128;
    }
  }

  let sumSq = 0;
  let peak = 0;
  const frameSize = Math.max(1, Math.floor(sampleRate * 0.02));
  const frameRmsValues: number[] = [];

  for (let start = 0; start < totalFrames; start += frameSize) {
    const end = Math.min(totalFrames, start + frameSize);
    let fSq = 0;
    for (let j = start; j < end; j++) {
      const s = samples[j] ?? 0;
      sumSq += s * s;
      fSq += s * s;
      const abs = Math.abs(s);
      if (abs > peak) peak = abs;
    }
    frameRmsValues.push(Math.sqrt(fSq / Math.max(1, end - start)));
  }

  const rms = Math.sqrt(sumSq / totalFrames);
  const toDb = (v: number) => Math.round(20 * Math.log10(Math.max(v, 1e-6)) * 10) / 10;

  const rmsDb = toDb(rms);
  const peakDb = toDb(peak);

  const sortedFrames = [...frameRmsValues].sort((a, b) => a - b);
  const p15 = sortedFrames[Math.floor(sortedFrames.length * 0.15)] ?? 1e-5;
  const estimatedNoiseFloorDb = toDb(p15);

  const silenceThreshold = 0.01; // -40 dB
  const silentCount = frameRmsValues.filter((v) => v < silenceThreshold).length;
  const silenceRatio = Math.round((silentCount / Math.max(1, frameRmsValues.length)) * 100) / 100;
  const durationSec = Math.round((totalFrames / sampleRate) * 100) / 100;

  const gainBoostDb = Math.max(-6, Math.min(10, Math.round((-20 - rmsDb) * 10) / 10));
  const noisyRoom = estimatedNoiseFloorDb > -48;
  const reverbRoomSize = noisyRoom ? 0.32 : 0.18;
  const reverbWetLevel = noisyRoom ? 0.18 : 0.1;

  return {
    isWav: true,
    sampleRate,
    channels,
    bitsPerSample,
    durationSec,
    rmsDb,
    peakDb,
    silenceRatio,
    estimatedNoiseFloorDb,
    recommendedDsp: {
      highpassHz: noisyRoom ? 105 : 80,
      reverbRoomSize,
      reverbWetLevel,
      compressorThresholdDb: rmsDb < -24 ? -22 : -16,
      gainBoostDb,
      summary: `${durationSec}s @ ${sampleRate} Hz, RMS ${rmsDb} dB, noise floor ~${estimatedNoiseFloorDb} dB. Recommend ${gainBoostDb >= 0 ? "+" : ""}${gainBoostDb} dB normalization and ${noisyRoom ? "105 Hz rumble cut + room match" : "clean studio 80 Hz HPF"}.`,
    },
  };
}
