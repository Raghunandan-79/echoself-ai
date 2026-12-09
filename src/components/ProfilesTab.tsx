"use client";

import { useRef, useState } from "react";
import { Mic, Square, Trash2, Upload, UserCheck } from "lucide-react";
import type { VoiceAvatarProfile } from "@/lib/types";

interface ProfilesTabProps {
  profiles: VoiceAvatarProfile[];
  onChanged: () => void;
}

export default function ProfilesTab({ profiles, onChanged }: ProfilesTabProps) {
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("en");
  const [referenceText, setReferenceText] = useState("");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const startRecording = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        setAudioFile(new File([blob], "mic_sample.webm", { type: "audio/webm" }));
        stream.getTracks().forEach((t) => t.stop());
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
    } catch {
      setError("Microphone permission denied or unavailable.");
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Profile name is required.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("name", name.trim());
      fd.set("language", language);
      fd.set("referenceText", referenceText.trim());
      if (audioFile) fd.set("audio", audioFile);
      if (avatarFile) fd.set("avatar", avatarFile);

      const res = await fetch("/api/profiles", { method: "POST", body: fd });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to save profile");

      setName("");
      setReferenceText("");
      setAudioFile(null);
      setAvatarFile(null);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/profiles?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    onChanged();
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-5"
      >
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          <UserCheck className="h-4 w-4 text-emerald-400" />
          Create Voice &amp; Avatar Profile
        </h2>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-300">Profile Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Raghu Presenter"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-slate-100"
            >
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="es">Spanish</option>
              <option value="ja">Japanese</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            Exact Reference Transcript
          </label>
          <textarea
            rows={3}
            value={referenceText}
            onChange={(e) => setReferenceText(e.target.value)}
            placeholder="Word-for-word transcript of the uploaded WAV sample..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
          />
        </div>

        <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">
              Voice Sample (WAV recommended for acoustic analysis)
            </span>
            {!recording ? (
              <button
                type="button"
                onClick={startRecording}
                className="flex items-center gap-1 rounded bg-rose-600/20 px-2 py-1 text-xs text-rose-300 hover:bg-rose-600/30"
              >
                <Mic className="h-3 w-3" /> Record
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="flex items-center gap-1 rounded bg-rose-600 px-2 py-1 text-xs text-white"
              >
                <Square className="h-3 w-3" /> Stop
              </button>
            )}
          </div>
          <input
            type="file"
            accept="audio/*"
            onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
            className="block w-full text-xs text-slate-400 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2 file:py-1 file:text-xs file:text-slate-200"
          />
          {audioFile && <p className="text-[11px] text-emerald-400">Selected: {audioFile.name}</p>}
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
          <label className="mb-1 block text-xs font-medium text-slate-300">
            Avatar Reference Image or 10–15s MP4 Video
          </label>
          <input
            type="file"
            accept="image/*,video/mp4"
            onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
            className="block w-full text-xs text-slate-400 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2 file:py-1 file:text-xs file:text-slate-200"
          />
          {avatarFile && <p className="mt-1 text-[11px] text-blue-400">Selected: {avatarFile.name}</p>}
        </div>

        {error && <p className="text-xs text-rose-400">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          <Upload className="h-4 w-4" />
          {submitting ? "Analyzing & Saving..." : "Save & Analyze Profile"}
        </button>
      </form>

      <div className="space-y-3 lg:col-span-7">
        {profiles.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
            No profiles saved yet. Upload a PCM <code>.wav</code> sample to run automatic room-noise
            &amp; DSP matching analysis.
          </div>
        ) : (
          profiles.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  {p.avatarFileName && !p.avatarFileName.endsWith(".mp4") && (
                    <img
                      src={`/api/uploads/${p.avatarFileName}`}
                      alt={p.name}
                      className="h-12 w-12 rounded-lg border border-slate-700 object-cover"
                    />
                  )}
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      {p.name}{" "}
                      <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                        {p.language}
                      </span>
                    </h3>
                    {p.referenceText && (
                      <p className="mt-1 text-xs text-slate-400">&ldquo;{p.referenceText}&rdquo;</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(p.id)}
                  className="rounded p-1.5 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {p.audioFileName && (
                <audio
                  controls
                  src={`/api/uploads/${p.audioFileName}`}
                  className="mt-3 h-8 w-full"
                />
              )}

              {p.wavAnalysis && (
                <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
                  <div className="font-semibold text-emerald-400">
                    Server-Side Acoustic Analysis
                  </div>
                  <p className="mt-1 text-slate-300">{p.wavAnalysis.recommendedDsp.summary}</p>
                  {p.wavAnalysis.isWav && (
                    <div className="mt-2 grid grid-cols-4 gap-2 text-[11px] text-slate-400">
                      <span>Duration: {p.wavAnalysis.durationSec}s</span>
                      <span>Rate: {p.wavAnalysis.sampleRate} Hz</span>
                      <span>RMS: {p.wavAnalysis.rmsDb} dB</span>
                      <span>Noise: {p.wavAnalysis.estimatedNoiseFloorDb} dB</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
