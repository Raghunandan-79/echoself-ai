# DGX Voice Cloning, TTS, STT & Latency Audit Report

**Project:** `echoself-ai-project` (Next.js 16 + Bun + MIET Jammu DGX Gateway)  
**Audit Date:** 2026-12-09 (executed before 18:00 IST DGX shutdown window)  
**DGX Gateway Base URLs:**
- LLM / VLM (OpenAI-compatible): `https://ai-services.mietjmu.in/gateway/v1`
- Voice Cloning / TTS / STT / Voice Agents: `https://ai-services.mietjmu.in/gateway`

---

## 1. Executive Summary

Your Next.js full-stack application (`echoself-ai-project`) previously queried only `/gateway/v1/models` (LLMs/VLM) and therefore did not expose DGX **Qwen3-TTS Voice Cloning** (`/voice/clones`), **Kokoro / AI4Bharat Indic TTS** (`/voice/tts`), or **Whisper / IndicConformer STT** (`/voice/stt`).

Your app has now been upgraded to **1:1 parity** with the documented MIET DGX Voice Cloning & Speech APIs using your server-side `DGX_API_KEY` (stored strictly in `.env.local`, never exposed to browser JS):

1. **DGX Voice Cloning Studio (`ProfilesTab` + `/api/voice/clones`)**: Replicates `POST /gateway/voice/clones`, `GET /gateway/voice/clones`, `PATCH /gateway/voice/clones/:id`, `DELETE /gateway/voice/clones/:id`, and `GET /gateway/voice/options`.
2. **Real DGX Speech Synthesis (`POST /api/voice/tts`) & Cross-Modal Director Stage 4 (`POST /api/director`)**: Generates playable MP3 speech using your cloned `vc_...` Qwen3-TTS voices, Kokoro English voices (`hf_beta`, `af_heart`, etc.), or AI4Bharat Indic voices (`hi_divya`, `doi_female`, etc.).
3. **Round-Trip Speech Recognition (`POST /api/voice/stt`)**: Supports both Whisper (`auto`-detect English) and AI4Bharat IndicConformer (`?backend=indic&language=<code>`) to transcribe and verify synthesized audio.

---

## 2. Live Measured Latencies (Measured on 2026-12-09 IST)

Every latency figure below was directly measured end-to-end against `https://ai-services.mietjmu.in/gateway` and through the local Next.js server routes (`http://localhost:3005/api/...`):

### A. Control Plane & Discovery Endpoints
| Endpoint | Direct DGX Latency | Next.js Proxy Latency | Result / Notes |
| --- | --- | --- | --- |
| `GET /gateway/voice/clones` | **971 ms** | **1,599 – 1,674 ms** | Returned `6` visible clones (`4/5` owned slots + `2` shared) and full `limits` metadata |
| `GET /gateway/voice/options` | **312 ms** | **486 – 1,663 ms** | Returned **46** preset TTS voices (`31` Kokoro, `6` Indic, `9` Qwen built-in) + 2 STT backends |
| `GET /gateway/voice-agent/options` | **309 ms** | N/A | Returned Voice Agent LLMs (`phi4-mini:3.8b`, `qwen3.5:9b`, `llama3.1:8b`) & WebRTC limits |

### B. Voice Cloning Lifecycle (`Qwen3-TTS` via `/gateway/voice/clones`)
| Operation | Measured Latency | HTTP Status | Observed Details |
| --- | --- | --- | --- |
| `POST /gateway/voice/clones` (9.58s MP3, no transcript) | **16,960 ms** (~17.0s) | `201 Created` | Auto-Whisper generated transcript (`transcript_source: "auto (Whisper)"`), `mode: "full"`, `voice_id: "vc_b224542f958d"` |
| `DELETE /gateway/voice/clones/:id` | **1,142 ms** (~1.1s) | `200 OK` | Immediately freed temporary test slot; account restored cleanly to `4 / 5` owned voices |

### C. Text-to-Speech (`POST /gateway/voice/tts`)
| Engine / Voice | Text Length | Direct DGX Latency | Next.js `/api/voice/tts` Latency | Audio Output | Real-Time Factor / Behavior |
| --- | --- | --- | --- | --- | --- |
| **Kokoro** (`hf_beta`, Indian English) | 7–10 words | **5,336 ms** (cold) | **1,703 ms** (warm) | 25.1 – 36.4 KB MP3 | Fast real-time synthesis (~1.7s warm) |
| **Kokoro** (`af_heart`, US English) | 10 words | **2,167 ms** (warm) | — | 40.1 KB MP3 | Consistent ~2.1s |
| **Indic VITS Rasa** (`doi_female`, Dogri) | 4 words Hindi/Dogri script | **2,108 ms** | — | 10.9 KB MP3 | Fast (~2.1s), plain TTS only (not in voice-agent calls) |
| **Indic Parler-TTS** (`hi_divya`, Hindi) | 9 words Hindi | **19,117 ms** (~19.1s) | — | 43.6 KB MP3 | High quality Hindi, noticeably slow (~19s) |
| **Qwen3 Built-in** (`qwen_ryan`) | 9 words English | **7,812 ms** | — | 61.4 KB MP3 | Warm ~7.8s |
| **Qwen3 Cloned** (`vc_f73a54c732e4`) | 9 words (cold) | **6,987 ms** | **2,795 ms** (warm) | 36.5 – 38.2 KB MP3 | ~7.0s cold, **2.8s warm** |
| **Qwen3 Cloned** (`vc_f73a54c732e4`) | 21 words (9.58s clip) | **7,653 ms** | **1,919 ms** (via `/api/director`) | 40.1 – 95.8 KB MP3 | **0.80x RTF** (7.65s gen for 9.58s speech) |

### D. Speech-to-Text (`POST /gateway/voice/stt`)
| Engine | Audio Sample | Measured Latency | Observed Transcript / Notes |
| --- | --- | --- | --- |
| **AI4Bharat IndicConformer** (`?backend=indic&language=hi`) | `hi_divya` MP3 (9 words Hindi) | **5,649 ms** (~5.6s) | Exact Hindi text (`"नमस्ते मैं दिव्या हूँ और यह आवास परीक्षण है"` — 1 minor consonant substitution `आवाज़` -> `आवास`) |
| **Whisper STT** (Next.js `/api/voice/stt`, cold/warm) | Kokoro & Cloned MP3s | **14,513 ms** (first) / **14,966 ms** (second) | Clean English transcription (`"Hello from Echo Self Studio on CollegeDGX."`, `"Testing my clone voice directly inside Echo Self Studio."`) |
| **Whisper STT** (direct `curl.exe` burst earlier) | 21w MP3 | `HTTP 000` (connection reset at ~19.7s) | Transient DGX gateway reset/restart observed once at ~14:22 IST; Node `fetch` + DGX recovered within ~30s |

### E. Combined End-to-End Director Run (`POST /api/director`)
- Prompt (`"Write a 5-second crisp greeting for MIET Demo Day."`) -> `llama3.1:8b` script + DSP + visual cues -> `llama3.1:8b` critique -> `qwen3-tts-clone (vc_f73a54c732e4)` MP3 synthesis (`40,080` bytes):
  - **TTS stage alone:** `1,919 ms` (`qwen3-tts-clone`)
  - **UI playable MP3:** Served cleanly at `/api/uploads/director_*.mp3`

---

## 3. Parity Audit: System vs. MIET DGX Portal Documentation

| Feature / Specification | DGX Documentation | Current Studio (`echoself-ai-project`) Status |
| --- | --- | --- |
| Server-side Bearer Auth | `Authorization: Bearer <DGX_API_KEY>`, server-only | **Matched** (`src/lib/dgx.ts` reads `.env.local` server-side only) |
| Gateway Base URL Separation | `/gateway/v1` (LLMs) vs `/gateway` (Voice) | **Matched** (`DGX_BASE_URL` + `DGX_GATEWAY_URL`) |
| `POST /voice/clones` fields | `audio_file` (3–30s, <=10 MB, 8 formats), `name` (<=60), `consent="true"`, `transcript` (<=600, optional), `language` (10 langs, not Hindi) | **Matched 1:1** (validated in `/api/voice/clones/route.ts` & UI form in `ProfilesTab.tsx`) |
| `mode` & Auto-Whisper Feedback | Returns `mode: "full" \| "timbre-only"`, `transcript_source`, `duration_secs` | **Matched 1:1** (displayed as status badges on each cloned voice card) |
| Account Slots & Sharing | Max `5` private voices/account; `PATCH` `{ shared }` + `DELETE` owner-only | **Matched 1:1** (enforced & surfaced with Share / Stop sharing / Delete controls) |
| Existing Clones Preserved | Account currently owns `4 / 5` voices + sees `2` shared | **Preserved** (`vc_f73a54c732e4`, `vc_8968f39bbdd7`, `vc_873352e109fa`, `vc_2ce9455ec1bf` intact) |
| TTS Character & Backend Rules | Max `1500` chars; `backend="indic"` only for Indic voices, no `backend` for Kokoro/`vc_...`/`qwen_...` | **Matched 1:1** in `synthesizeDgxTts` & `/api/voice/tts` |
| STT Query Routing | `?backend=indic&language=<code>` for IndicConformer vs no params for Whisper | **Matched 1:1** in `transcribeDgxStt` & `/api/voice/stt` |
| Live WebRTC Call Agent (`/voice-agent/sessions`) | 2-min real-time Pipecat WebRTC interviews | *Not integrated yet* (optional for Video-only workflow; straightforward future addition) |
| Digital Avatar Video Renderer | Lip-synced MP4 video generation | *Not available on DGX Gateway* (still requires separate GPU service such as MuseTalk / LivePortrait) |

---

## 4. Operational Constraints & Recommendations Verified

1. **Daily DGX Schedule (`18:00 IST`):** DGX gateways power off daily at `18:00 IST`, returning `503` outside active hours. Keep clean fallback messaging in UI.
2. **CDN `100 s` Timeout (`524`) & Transient Restarts:** Avoid sending >30–40s of speech in a single Qwen3-TTS request (keep segments <=500 chars for fast `<8s` generation). Use Kokoro (`~1.7–2.2s`) for instant previews and Qwen3-TTS (`vc_...`, `~2–8s`) for final cloned speaker renders.
3. **Hindi vs. Qwen3-TTS:** Qwen3-TTS voice cloning supports **10 languages** (`english, chinese, french, german, italian, japanese, korean, portuguese, russian, spanish`) and **does not support Hindi**. Route Hindi/Dogri/Urdu/Kashmiri outputs through `backend: "indic"` (`hi_divya`, `hi_rohit`, `doi_female`, `doi_karan`).
4. **Remaining Slot Notice:** Your account (`parth.cse@mietjammu.in` key) currently uses **4 / 5** private clone slots. Only 1 private slot remains free unless an existing test clone is deleted.
