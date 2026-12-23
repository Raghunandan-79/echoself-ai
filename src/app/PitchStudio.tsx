"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  AudioLines,
  ArrowRight,
  Check,
  Download,
  Keyboard,
  Mic,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  Play,
  FileText,
  X,
} from "lucide-react";
import {
  localReview,
  validSession,
  reviewSections,
  addAnswer,
  durations,
  timeLeft,
  type Interview,
  type ResponseTurn,
  type Review,
  type Session,
} from "@/lib/pitch";
import { voices, voiceFor } from "@/lib/pitch-voices";
import { usePitchMic } from "./usePitchMic";
import { History, Trash2, ChevronRight } from "lucide-react";
import {
  archive,
  historyList,
  mergeHistory,
  removePitch,
  type Entry,
  type Progress,
  type RecordEntry,
} from "@/lib/pitch-history";
import { Plan } from "./Plan";
import s from "./pitch.module.css";

function Wave({ active }: { active: boolean }) {
  return (
    <svg
      className={active ? s.active : s.wave}
      viewBox="0 0 1000 220"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="fire">
          <stop stopColor="#ff6240" stopOpacity="0" />
          <stop offset=".2" stopColor="#ff522c" />
          <stop offset=".48" stopColor="#ffba77" />
          <stop offset=".68" stopColor="#ff7845" />
          <stop offset="1" stopColor="#ff481d" stopOpacity="0" />
        </linearGradient>
      </defs>
      {Array.from({ length: 44 }, (_, i) => {
        const k = i / 43;
        return (
          <path
            key={i}
            fill="none"
            stroke="url(#fire)"
            opacity={0.28 + k * 0.53}
            strokeWidth=".95"
            d={`M0 110 C120 110 142 ${95 + 25 * k} 204 110 S285 ${200 - 165 * k} 370 110 S470 ${-119 + 345 * k} 551 110 S660 ${295 - 332 * k} 743 110 S845 ${84 + 64 * k} 1000 110`}
          />
        );
      })}
    </svg>
  );
}

const checkpointKey = "pitch.last-turn.v1";
const empty: Session = { pitch: "", rounds: [] };
const welcome =
  "Who has the problem, what’s your solution, and why does it matter?";
export default function PitchStudio() {
  const [session, setSession] = useState(empty);
  const [question, setQuestion] = useState("");
  const [progress, setProgress] = useState<Progress[]>([]);
  const [saving, setSaving] = useState(false);
  const [local, setLocal] = useState(false);
  const [review, setReview] = useState<Review>();
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState("");
  const [source, setSource] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [voice, setVoice] = useState("hf_beta");
  const [live, setLive] = useState(false);
  const [device, setDevice] = useState(false);
  const [dictationSupported, setDictationSupported] = useState(false);
  const english = voiceFor(voice)?.code === "en";
  const locale = voice.startsWith("h")
    ? "en-IN"
    : voice.startsWith("b")
      ? "en-GB"
      : "en-US";
  const pauseMs = question ? 1500 : 2100;
  const replay = useRef<{ voice: string; text: string; blob: Blob } | null>(
    null,
  );
  useEffect(() => {
    setDictationSupported(
      "SpeechRecognition" in window || "webkitSpeechRecognition" in window,
    );
  }, []);
  const [failure, setFailure] = useState("");
  const [loadingVoice, setLoadingVoice] = useState(false);
  const speech = useRef<AbortController | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const before = useRef("");
  const [minutes, setMinutes] = useState(18);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [handsFree, setHandsFree] = useState(true);
  const [ending, setEnding] = useState(false);
  const deadline = useRef(0);
  const auto = useRef(false);
  const voiceOn = useRef(true);
  const pending = useRef(false);
  const finishing = useRef(false);
  const handled = useRef(0);
  const mic = usePitchMic(
    (text) => setDraft((before.current + " " + text).trim().slice(0, 5000)),
    handsFree && sound,
    voice,
    english && live ? locale : "",
    pauseMs,
  );
  const countdown = remaining ?? minutes * 60;
  const timer =
    Math.floor(countdown / 60) + ":" + String(countdown % 60).padStart(2, "0");
  const history = useRef<HTMLDialogElement>(null);
  const id = useRef("");
  const [records, setRecords] = useState<RecordEntry[]>([]);
  const [sync, setSync] = useState("Saved in this browser");
  const [filter, setFilter] = useState("");
  const [events, setEvents] = useState<RecordEntry["events"]>([]);
  const syncTimer = useRef<number>(0);
  function save(entry: Entry) {
    try {
      sessionStorage.setItem(checkpointKey, JSON.stringify(entry));
    } catch {}
    void archive(entry)
      .then(() => {
        setSync("Saved on device · Sync pending");
        window.clearTimeout(syncTimer.current);
        syncTimer.current = window.setTimeout(() => void syncHistory(), 700);
      })
      .catch(() => setSync("Could not save history on this device"));
  }
  const retryAfter=useRef(0);
  async function syncHistory(force=false) {
    if(!force&&Date.now()<retryAfter.current){
      setSync("Saved on device · Sync paused");return;
    }
    try {
      setRecords(await mergeHistory());
      retryAfter.current=0;setSync("Synced to PostgreSQL");
    } catch (err) {
      retryAfter.current=Date.now()+60000;
      setSync("Saved on device · "+(err instanceof Error&&err.message==="setup"?"Run npm run db:init":"Database offline"));
    }
  }
  async function openHistory() {
    setFilter("");
    history.current?.showModal();
    try {
      setRecords(await historyList());
    } catch {
      setSync("Device storage unavailable");
    }
    void syncHistory(true);
  }
  function restore(saved: Entry) {
    id.current = saved.id || crypto.randomUUID();
    const { pitch, rounds, minutes, remaining } = saved.payload;
    setSession({ pitch, rounds });
    setMinutes(minutes);
    setRemaining(remaining);
    setVoice(saved.voice);
    setReview(saved.review);
    let unlocked=true;
    setProgress((saved.progress||[]).map(p=>{
      const work=unlocked&&(p.work??p.done);
      const proof=work&&(p.proof??p.done);
      unlocked=proof;
      return {...p,work,proof,done:proof};
    }));
    setLocal(!!saved.local);
    setSource(saved.source || "");
    setQuestion(saved.question || "");
    setDraft("");
    setEditing(false);
    setNotice("");
    setEnding(false);
    deadline.current = 0;
    auto.current = false;
    finishing.current = !saved.review;
    setFailure(
      saved.review
        ? ""
        : "Your transcript was recovered. Generate feedback from the saved answers.",
    );
    try {
      sessionStorage.setItem(
        checkpointKey,
        JSON.stringify({ ...saved, id: id.current }),
      );
    } catch {}
  }
  // Restore only this tab. Never restart recording or submit a draft on reload.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(checkpointKey) || "null");
      if (!saved || !validSession(saved.payload) || !voiceFor(saved.voice))
        return;
      restore(saved);
    } catch {
      /* Storage may be disabled. */
    }
  }, []);
  useEffect(() => {
    if (!review) return;
    save({
      id: id.current,
      payload: { ...session, minutes, remaining: 0, finish: true },
      voice,
      review,
      progress,
      source,
      local,
    });
  }, [session, minutes, voice, review, progress, source, local]);
  useEffect(() => {
    if (review) window.scrollTo({ top: 0 });
  }, [review]);
  function startClock() {
    if (deadline.current) return;
    deadline.current = Date.now() + minutes * 60000;
    setRemaining(minutes * 60);
  }
  useEffect(() => {
    if (remaining === null || review || ending || failure || mic.retry) return;
    const id = setInterval(() => {
      const left = timeLeft(deadline.current, Date.now());
      setRemaining(left);
      if (!left) {
        finishing.current = true;
        setEnding(true);
      }
    }, 250);
    return () => clearInterval(id);
  }, [remaining === null, review, ending, failure, mic.retry]);
  const advance = useEffectEvent(() => {
    if (review || failure || pending.current) return;
    if (ending) {
      if (mic.retry && !session.pitch) {
        setEnding(false);
        finishing.current = false;
        return;
      }
      quiet();
      if (mic.state === "listening") {
        mic.stop();
        return;
      }
      if (mic.state === "starting") {
        mic.cancel();
        return;
      }
      if (mic.state === "processing") return;
      handled.current = mic.completed;
      if (session.pitch || draft.trim()) void send(true);
      else {
        deadline.current = 0;
        finishing.current = false;
        setRemaining(null);
        setEnding(false);
        setNotice("No pitch captured. Start a new recording to try again.");
      }
    } else if (mic.state === "idle" && handled.current !== mic.completed) {
      handled.current = mic.completed;
      if (auto.current && draft.trim()) void send(false);
    }
  });
  useEffect(() => {
    advance();
  }, [ending, mic.state, mic.completed, busy, review]);
  const listening = mic.state === "listening",
    locked = mic.state !== "idle" || busy;
  const prompt = review ? review.next : question || welcome;
  const step = review ? 2 : question ? 1 : 0;
  useEffect(
    () => () => {
      speech.current?.abort();
    },
    [],
  );
  const [waitingForAudio,setWaitingForAudio]=useState(false);
  function quiet() {
    setWaitingForAudio(false);
    speech.current?.abort();
    speech.current = null;
    setLoadingVoice(false);
    setSpeaking(false);
  }
  async function say(text: string, resume = false, preview = false, reveal = false) {
    quiet();
    setNotice("");
    setLoadingVoice(true);
    setWaitingForAudio(reveal);
    const controller = new AbortController();
    speech.current = controller;
    const started=()=>{
      if(controller.signal.aborted)return;
      setWaitingForAudio(false);
      setLoadingVoice(false);
      setSpeaking(true);
    };
    const finished = () => {
      if (controller.signal.aborted) return;
      quiet();
      if (
        resume &&
        auto.current &&
        !finishing.current &&
        Date.now() < deadline.current
      ) {
        before.current = "";
        setEditing(true);
        void mic.start();
      }
    };
    if (english && device && !preview && window.speechSynthesis) {
      const synth = window.speechSynthesis;
      const local =
        synth.getVoices().find((v) => v.localService && v.lang === locale) ??
        synth
          .getVoices()
          .find((v) => v.localService && v.lang.startsWith("en"));
      if (local) {
        const line = new SpeechSynthesisUtterance(text);
        line.voice = local;
        line.lang = local.lang;
        controller.signal.onabort = () => {
          line.onend = null;
          line.onerror = null;
          synth.cancel();
        };
        line.onend = finished;
        line.onerror = () => {
          if (!controller.signal.aborted) void say(text, resume, true,reveal);
        };
        line.onstart=started;
        synth.speak(line);
        const watchdog=window.setTimeout(()=>{
          if(!controller.signal.aborted&&!synth.speaking)void say(text,resume,true,reveal);
        },3000);
        controller.signal.addEventListener("abort",()=>window.clearTimeout(watchdog));
        return;
      }
      setNotice(
        "No local English voice available. Using the selected MIET voice.",
      );
    }
    const audio = (player.current ??= new Audio());
    try {
      let cached = replay.current;
      if (!cached || cached.voice !== voice || cached.text !== text) {
        const res = await fetch("/api/pitch/speech", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ input: text, voice }),
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(35000),
          ]),
        });
        if (!res.ok) throw Error();
        const blob = await res.blob();
        if (controller.signal.aborted) return;
        cached = { voice, text, blob };
        replay.current = cached;
      }
      const url = URL.createObjectURL(cached.blob);
      controller.signal.onabort = () => {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.removeAttribute("src");
        URL.revokeObjectURL(url);
      };
      audio.onended = finished;
      audio.onerror = () => {
        quiet();
        setNotice("Could not play the recording. Press Play to retry.");
      };
      audio.src = url;
      await audio.play();
      started();
    } catch {
      if (!controller.signal.aborted) {
        quiet();
        setNotice(
          "MIET voice unavailable. Press Play to retry or continue with text.",
        );
      }
    }
  }
  function record() {
    quiet();
    setNotice("");
    setEditing(true);
    before.current = draft;
    auto.current = handsFree && voiceOn.current;
    startClock();
    void mic.start();
  }
  async function send(finish = false) {
    if (pending.current || (!finish && (finishing.current || !draft.trim())))
      return;
    if (failure && remaining !== null)
      deadline.current = Date.now() + remaining * 1000;
    setFailure("");
    pending.current = true;
    startClock();
    quiet();
    mic.clear();
    setBusy(true);
    setNotice("");
    const next = addAnswer(session, question, draft);
    const payload: Interview = {
      ...next,
      minutes,
      remaining: timeLeft(deadline.current, Date.now()),
      finish,
    };
    const final = finish || payload.remaining === 0;
    id.current ||= crypto.randomUUID();
    if (!review) save({ id: id.current, payload, voice, progress: [] });
    let turn: ResponseTurn;
    try {
      const res = await fetch("/api/pitch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, voice }),
        signal: AbortSignal.timeout(
          finish || !payload.remaining ? 95000 : 33000,
        ),
      });
      if (!res.headers.get("content-type")?.includes("application/json"))
        throw Error("server");
      const data = await res.json();
      if (!res.ok)
        throw Error(
          res.status === 502
            ? "invalid"
            : res.status === 503
              ? "model"
              : "server",
        );
      if (final ? !Array.isArray(data?.review?.actions) : !data?.question)
        throw Error("server");
      turn = data;
      setSource(data.source);
      setLocal(false);
    } catch (error) {
      if (final) {
        setSession(next);
        setDraft("");
        setEditing(false);
        if (!review) {
          const summary = localReview(next);
          setProgress(summary.actions.map(() => ({ note: "", done: false })));
          setReview(summary);
        }
        setLocal(true);
        setSource("Local transcript review");
        setNotice(
          "The AI report was unavailable. These notes are based on your transcript. You can retry the AI review.",
        );
        pending.current = false;
        auto.current = false;
        setBusy(false);
        setEnding(false);
        return;
      }
      if (finishing.current || Date.now() >= deadline.current) {
        pending.current = false;
        setBusy(false);
        finishing.current = true;
        setEnding(true);
        return;
      }
      pending.current = false;
      setBusy(false);
      setSource("");
      setRemaining(timeLeft(deadline.current, Date.now()));
      const reason =
        error instanceof TypeError
          ? "Cannot reach Pitch Studio at " +
            window.location.origin +
            ". Check the local server, then retry."
          : error instanceof Error && error.name === "TimeoutError"
            ? "The pitch request timed out. Please retry."
            : error instanceof Error && error.message === "invalid"
              ? "The model returned an invalid or repeated response."
              : error instanceof Error && error.message === "model"
                ? "Pitch Studio could not get a response from the MIET model."
                : "The local server returned an unexpected response. Check that this port is running Pitch Studio.";
      setFailure(
        reason + " The timer is paused and your answer is still in this tab.",
      );
      return;
    }
    pending.current = false;
    setSession(next);
    setDraft("");
    setEditing(false);
    setBusy(false);
    if ("review" in turn) {
      setProgress(turn.review.actions.map(() => ({ note: "", done: false })));
      setReview(turn.review);
      setEnding(false);
      auto.current = false;
      if (voiceOn.current) say(turn.review.next);
    } else if (finishing.current || Date.now() >= deadline.current) {
      // The final answer is committed. Discard a question that arrived too late.
      finishing.current = true;
      setEnding(true);
    } else {
      save({
        id: id.current,
        payload,
        voice,
        progress: [],
        question: turn.question,
        source: (turn as { source?: string }).source,
      });
      setQuestion(turn.question);
      if (voiceOn.current) say(turn.question, true,false,true);
    }
  }
  function reset() {
    if (
      !review &&
      !window.confirm("Start over? Submitted turns remain in History.")
    )
      return;
    try {
      sessionStorage.removeItem(checkpointKey);
    } catch {}
    setLocal(false);
    id.current = "";
    replay.current = null;
    deadline.current = 0;
    finishing.current = false;
    auto.current = false;
    setRemaining(null);
    setEnding(false);
    setFailure("");
    quiet();
    mic.clear();
    setSession(empty);
    setQuestion("");
    setDraft("");
    setReview(undefined);
    setProgress([]);
    setEditing(false);
    setNotice("");
    setSource("");
  }
  const feedback = review ? reviewSections(review) : [];
  const completed = progress.filter((item) => item.done).length;
  async function download() {
    if (!review) return;
    setSaving(true);
    setNotice("");
    try {
      const { improvements } = await import("@/lib/improvements");
      await improvements(
        session.pitch,
        review,
        progress,
        source || "Pitch review",
      );
    } catch {
      setNotice("Could not generate the PDF. Please try again.");
    } finally {
      setSaving(false);
    }
  }
  const clock =
    Math.floor(mic.seconds / 60) +
    ":" +
    String(mic.seconds % 60).padStart(2, "0");
  return (
    <main className={s.page}>
      <header className={s.header}>
        <div className={s.logo}>
          <AudioLines size={29} strokeWidth={2.8} />
          EchoSelf<span>Pitch Studio</span>
        </div>
        <div className={s.actions}>
          <button aria-label="History" onClick={openHistory}>
            <History />
            <span>History</span>
          </button>
          {session.pitch && (
            <button
              onClick={() => {
                setEvents([]);
                void historyList()
                  .then((rows) =>
                    setEvents(
                      rows.find((r) => r.id === id.current)?.events || [],
                    ),
                  )
                  .catch(() => {});
                dialog.current?.showModal();
              }}
              aria-label="Transcript"
            >
              <FileText /> <span>Transcript</span>
            </button>
          )}
          <button
            aria-label={sound ? "Mute coach" : "Enable coach voice"}
            onClick={() => {
              quiet();
              voiceOn.current = !sound;
              auto.current = false;
              setSound(!sound);
              if (!sound && !locked) say(prompt);
            }}
          >
            {sound ? <Volume2 /> : <VolumeX />}
            <span>Voice {sound ? "on" : "off"}</span>
          </button>
          {!review && (editing || question) && (
            <button disabled={locked} onClick={reset} aria-label="Start over">
              <RotateCcw />
            </button>
          )}
        </div>
      </header>
      <div className={s.studio}>
        <ol className={s.steps}>
          {["Your pitch", "Q&A", "Feedback"].map((label, i) => (
            <li
              key={label}
              aria-current={step === i ? "step" : undefined}
              className={i <= step ? s.current : ""}
            >
              <b>{i < step ? <Check size={14} /> : i + 1}</b>
              {label}
            </li>
          ))}
        </ol>
        <section className={s.stage}>
          <div className={s.tag}>
            {source ? source + " / " : ""}
            {review
              ? "Session complete"
              : ending
                ? "Preparing feedback"
                : question
                  ? "Question " + (session.rounds.length + 1)
                  : "Startup pitch practice"}
          </div>
          <div aria-live="polite">
            <h1 className={question && !review ? s.question : ""}>
              {review
                ? "Your feedback"
                : ending
                  ? "Preparing feedback..."
                  : waitingForAudio ? "Preparing your question…" : question || "Pitch your idea."}
            </h1>
            {!question && !review && !ending && <p>{welcome}</p>}
          </div>
          {!review && (
            <div className={s.timing}>
              {remaining === null ? (
                <div role="group" aria-label="Interview duration">
                  {durations.map((d) => (
                    <button
                      key={d}
                      aria-pressed={minutes === d}
                      onClick={() => setMinutes(d)}
                    >
                      {d} min
                    </button>
                  ))}
                </div>
              ) : (
                <strong role="timer">{timer} left</strong>
              )}
              {remaining !== null &&
                !ending &&
                !failure &&
                (session.pitch || draft.trim() || busy) && (
                  <button
                    onClick={() => {
                      mic.clear();
                      finishing.current = true;
                      auto.current = false;
                      setEnding(true);
                    }}
                  >
                    Finish &amp; get feedback
                  </button>
                )}
            </div>
          )}
          {!review && (
            <div className={s.voice}>
              <select
                aria-label="Coach voice"
                value={voice}
                disabled={
                  locked ||
                  speaking ||
                  loadingVoice ||
                  !!session.pitch ||
                  !!mic.retry
                }
                onChange={(e) => {
                  quiet();
                  setVoice(e.target.value);
                }}
              >
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
              {!session.pitch && (
                <button
                  disabled={locked}
                  onClick={() =>
                    speaking || loadingVoice
                      ? quiet()
                      : say(voiceFor(voice)?.sample || welcome, false, true)
                  }
                >
                  {speaking || loadingVoice ? "Stop" : "Preview voice"}
                </button>
              )}
            </div>
          )}
          {english && !review && (
            <div className={s.fast}>
              <label>
                <input
                  type="checkbox"
                  disabled={locked || !dictationSupported}
                  checked={live}
                  onChange={(e) => setLive(e.target.checked)}
                />{" "}
                Live dictation
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={locked || speaking || loadingVoice}
                  checked={device}
                  onChange={(e) => setDevice(e.target.checked)}
                />{" "}
                Device voice
              </label>
            </div>
          )}
          {review ? (
            <div className={s.report}>
              {local && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (
                      progress.some((p) => p.done || p.note) &&
                      !window.confirm(
                        "A new AI report will replace this checklist. Download PDF first if you need these notes. Continue?",
                      )
                    )
                      return;
                    void send(true);
                  }}
                >
                  {busy ? "Requesting AI feedback..." : "Retry AI feedback"}
                </button>
              )}
              <div className={s.exportRow}>
                <button
                  className={s.primary}
                  disabled={saving}
                  onClick={download}
                >
                  <Download />
                  {saving ? "Creating PDF..." : "Download PDF"}
                </button>
                <span className={s.sync}>{sync}</span>
              </div>
              {feedback.map(([title, body]) => (
                <article key={title}>
                  <div>
                    <h2>{title}</h2>
                    <button
                      aria-label={"Listen to " + title}
                      onClick={() => say(body)}
                    >
                      <Play />
                      Listen
                    </button>
                  </div>
                  <p dir="auto">{body}</p>
                </article>
              ))}
              <div className={s.checklist}>
                <h2>
                  Before your next pitch{" "}
                  <span>
                    {completed} of {progress.length} done
                  </span>
                </h2>
                <progress
                  value={completed}
                  max={progress.length || 1}
                  aria-label="Action plan progress"
                />
                <Plan items={progress} change={setProgress} review={review} />
                <small>
                  Complete each action, then confirm its evidence. To undo progress, uncheck the most recent step first.
                </small>
              </div>
            </div>
          ) : (
            <div className={s.visual}>
              <Wave active={listening || speaking} />
            </div>
          )}
          <div className={s.status} role="status">
            {failure
              ? "Interview paused"
              : loadingVoice
                ? "Preparing voice…"
                : busy
                  ? "Reviewing your response…"
                  : listening
                    ? "Listening · " + clock
                    : mic.state === "starting"
                      ? "Opening microphone…"
                      : mic.state === "processing"
                        ? "Transcribing…"
                        : speaking
                          ? "Coach speaking"
                          : review
                            ? "Review your notes"
                            : question
                              ? "Your turn"
                              : "Pitch your idea, then take questions until time runs out."}
            {!locked &&
              (!review || speaking || loadingVoice) &&
              (question || review) &&
              !failure && (
                <button
                  onClick={() =>
                    speaking || loadingVoice
                      ? quiet()
                      : say(prompt, !!question && !review && !editing)
                  }
                >
                  {speaking || loadingVoice ? <Square /> : <Play />}
                  {speaking || loadingVoice ? "Stop" : "Play"}
                </button>
              )}
          </div>
          {editing && (
            <textarea
              ref={box}
              maxLength={5000}
              aria-label="Your response"
              readOnly={locked || !!failure}
              placeholder={
                listening
                  ? "Speak now…"
                  : question
                    ? "Your answer…"
                    : "Describe your idea…"
              }
              value={mic.interim ? (draft + " " + mic.interim).trim() : draft}
              onChange={(e) => {
                if (mic.retry) mic.clear();
                setDraft(e.target.value);
              }}
            />
          )}
          {(notice || mic.error) && (
            <p role="alert" className={s.error}>
              {notice || mic.error}
            </p>
          )}
          <div className={s.controls}>
            {failure ? (
              <>
                <p role="alert" className={s.error}>
                  {failure}
                </p>
                <button
                  className={s.primary}
                  onClick={() => send(finishing.current || remaining === 0)}
                >
                  {finishing.current || remaining === 0
                    ? "Generate feedback"
                    : "Retry"}
                </button>
                {!finishing.current && remaining !== 0 && (
                  <button onClick={() => send(true)}>
                    Finish &amp; get feedback
                  </button>
                )}
              </>
            ) : review ? (
              <>
                <button className={s.primary} disabled={busy} onClick={reset}>
                  <RotateCcw />
                  Pitch again
                </button>
                <button disabled={saving} onClick={download}>
                  <Download />
                  Download PDF
                </button>
              </>
            ) : (
              <>
                {mic.retry && (
                  <button
                    onClick={() => {
                      deadline.current = Date.now() + countdown * 1000;
                      mic.retry?.();
                    }}
                  >
                    Retry recording
                  </button>
                )}
                <button
                  className={editing && !listening ? s.secondary : s.primary}
                  disabled={ending || (!listening && locked)}
                  onClick={listening ? mic.stop : record}
                >
                  {listening ? <Square fill="currentColor" /> : <Mic />}
                  {listening
                    ? auto.current
                      ? "Done speaking"
                      : "Stop recording"
                    : editing
                      ? "Record"
                      : question
                        ? "Record answer"
                        : "Start pitch"}
                </button>
                {editing ? (
                  <button
                    className={s.primary}
                    disabled={locked || ending || !draft.trim()}
                    onClick={() => send()}
                  >
                    {!question ? "Send pitch" : "Send answer"}
                    <ArrowRight />
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      quiet();
                      auto.current = false;
                      startClock();
                      setEditing(true);
                      requestAnimationFrame(() => box.current?.focus());
                    }}
                  >
                    <Keyboard />
                    Type instead
                  </button>
                )}
              </>
            )}
          </div>
          {!review && (
            <>
              <label className={s.mode}>
                <input
                  type="checkbox"
                  checked={handsFree && sound}
                  disabled={!sound || busy || ending}
                  onChange={(e) => {
                    setHandsFree(e.target.checked);
                    auto.current = e.target.checked && (listening || speaking);
                  }}
                />
                Hands-free voice
              </label>
              <small>
                {handsFree && sound
                  ? "A " +
                    pauseMs / 1000 +
                    "-second pause sends your speech. The mic reopens after each spoken question."
                  : "Review your answer before sending."}{" "}
                {english && live
                  ? "Your browser’s speech service processes audio. MIET receives text and transcribes audio if needed."
                  : "MIET processes recordings and transcripts."}
              </small>
              <small>
                Submitted text and progress are saved on this device and synced
                to PostgreSQL when available.
              </small>
            </>
          )}
        </section>
      </div>
      <dialog ref={history} className={s.dialog} aria-label="Pitch history">
        <button
          aria-label="Close history"
          onClick={() => history.current?.close()}
        >
          <X />
        </button>
        <div className={s.tag}>Practice library</div>
        <h2>Pitch history</h2>
        <div className={s.sync}>{sync} · Private to this browser profile</div>
        <button className={s.retrySync} onClick={()=>void syncHistory(true)}>Retry sync</button>
        <input
          className={s.search}
          placeholder="Search pitches and answers"
          aria-label="Search history"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {(locked || ending || (!review && !!draft)) && (
          <p>Finish your current response before opening a saved pitch.</p>
        )}
        {!records.length && <p>Send your first pitch to start your history.</p>}
        {records
          .filter((r) =>
            JSON.stringify(r.payload)
              .toLowerCase()
              .includes(filter.toLowerCase()),
          )
          .map((r) => (
            <div key={r.id} className={s.saved}>
              <button
                disabled={locked || ending || (!review && !!draft)}
                onClick={() => {
                  quiet();
                  mic.clear();
                  restore(r);
                  history.current?.close();
                  window.scrollTo(0, 0);
                }}
              >
                <div>
                  <small>
                    {new Date(r.created).toLocaleString()} ·{" "}
                    {r.payload.rounds.length} answers
                  </small>
                  <strong>{r.payload.pitch}</strong>
                  <small>
                    {r.review
                      ? r.progress.filter((p) => p.done).length +
                        " of 5 tasks complete"
                      : "Open transcript for feedback"}
                  </small>
                </div>
                <ChevronRight />
              </button>
              <button
                aria-label="Delete pitch"
                disabled={busy}
                onClick={async () => {
                  if (
                    !confirm(
                      "Delete this pitch locally? The database copy will be removed on the next successful sync.",
                    )
                  )
                    return;
                  try {
                    await removePitch(r.id);
                    void syncHistory();
                    if (id.current === r.id) {
                      setReview(undefined);
                      try {
                        sessionStorage.removeItem(checkpointKey);
                      } catch {}
                      window.location.reload();
                      return;
                    }
                    setRecords(await historyList());
                  } catch {
                    setSync("Could not delete on this device");
                  }
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
      </dialog>
      <dialog ref={dialog} className={s.dialog} aria-label="Session transcript">
        <button
          aria-label="Close transcript"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <div className={s.tag}>
          {session.rounds.length} answers · {minutes} min session
        </div>
        <h2>Session transcript</h2>
        <div className={s.message}>
          <b>Your pitch</b>
          <p dir="auto">{session.pitch}</p>
        </div>
        {session.rounds.map((r, i) => (
          <div key={i}>
            <div className={s.coach}>
              <b>Coach · {String(i + 1).padStart(2, "0")}</b>
              <p dir="auto">{r.question}</p>
            </div>
            <div className={s.message}>
              <b>You</b>
              <p dir="auto">{r.answer}</p>
            </div>
          </div>
        ))}
        {question && !review && !waitingForAudio && (
          <div className={s.coach}>
            <b>Coach · Awaiting answer</b>
            <p>{question}</p>
          </div>
        )}
        <details className={s.log}>
          <summary>Session activity ({events.length})</summary>
          {events.map((e, i) => (
            <div key={i}>
              {e.label}
              <time>{new Date(e.time).toLocaleString()}</time>
            </div>
          ))}
        </details>
      </dialog>
    </main>
  );
}
