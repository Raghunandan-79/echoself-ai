# EchoSelf standalone guidance

Run `npm run dev` and open `/mentor`. The project workspace accepts the existing brief and stages. Other roles open directly at `/mentor?role=study`, `academic`, `career` and `wellbeing`. The project and guidance routes do not connect to PI360.

## Data and voice

Each guide keeps 20 messages in its own session storage entry. Project messages share that limit across stages. Each request sends at most six earlier turns from the active role and stage. Project reviews include the brief and adjacent stage notes. Start over clears the active guide in the current tab. Use Export notes before closing a project tab. Never use shared accounts for personal conversations.

Browser speech may use vendor services. Dictation produces editable text. Read aloud uses the selected browser voice and illustrated speech animation. Timing varies with browser events. The existing video calls are separate.

## Publishing a reviewed answer

Only trusted operators with filesystem access should edit the server file `data/guidance-sources.json`. This is a single-user pilot. File access is the trust boundary. Do not expose the data directory publicly. A designated reviewer must confirm the exact excerpt and dates against the current document. Keep only one current answer per role and exact question. Authorise aliases explicitly. An example of the schema follows, deliberately disabled.

```json
[
  {
    "approved": false,
    "role": "academic",
    "title": "Example document",
    "owner": "Document owner",
    "reviewer": "Designated reviewer",
    "revision": "1",
    "section": "Section reference",
    "effective": "2026-01-01",
    "expires": "2026-12-31",
    "questions": ["How do I check my credits?"],
    "excerpt": "Replace with the reviewed passage before publication."
  }
]
```

Save reviewed entries as UTF-8. Use an allowed role other than wellbeing. The server matches questions case-insensitively, ignoring final question marks, periods and exclamation marks. It uses the calendar date in India. Missing, expired, conflicting or unapproved records cannot return a source label. Exact excerpts bypass the model. Revoke by setting approved to false. Historical replies retain their original source and expiry.

## Deployment checks

Use a fresh server-only DGX key in .env.local and restart Next.js after changes. Without a reachable gateway, local prompts and general guidance remain available. Test with `bun test src/lib` and `node node_modules/typescript/bin/tsc --noEmit`. Before campus rollout, add institutional sign-in, rate limits, an audited publishing process and retention controls. No live student records, staff likenesses or official approval actions are included.

If Windows reports a transient EPERM creating nested .next folders, run npm run build:windows. The build helper retries only recursive folder creation under .next. It leaves file permissions unchanged.
## Mentor audio and project review

The project mentor uses a graduation cap icon. Device speech and authorised local voice playback work without a portrait. Do not publish or use an institutional identity or cloned voice without the relevant permission. Generated clone audio is stored in data/uploads on this pilot system.

The student can attach a single image using Show project or Attach image. Photos are resized locally, previewed before submission and omitted from project backups. A submitted frame is sent to the configured campus vision model. The app keeps an unsuccessful frame for retry. No screenshot or camera stream is sent in the background.

Save or reopen a project downloads a private JSON file containing the current draft, stage versions and 20 recent project messages. Opening it in another session restores these items as student-provided context. The text export is for faculty review. Exporting does not transmit or approve the proposal.

## Local reasoning

When the gateway is unavailable, project text questions can use Qwen 2.5 7B through Ollama on 127.0.0.1 port 11434. If Ollama is stopped on this machine, start it from PowerShell in a separate terminal.

```powershell
$env:OLLAMA_HOST='127.0.0.1:11434'
$env:OLLAMA_NO_CLOUD='1'
& "$env:USERPROFILE\tools\ollama\ollama.exe" serve
```

Set DISABLE_LOCAL_MENTOR=1 to omit this model. The first cold start may exceed the local timeout. A failed model call falls back to labelled rules. These are distinct from a verified institutional answer. Local inference uses the first 2300 characters of the system prompt and the last two relevant turns. No visual question is routed to a text-only model.

## Proposed PI360 read-only adapter contract

No official API contract was available during development. PI360_SELF_ADAPTER must be a fixed trusted HTTPS endpoint controlled by the college. The same-origin campus sign-in service must issue a Secure, HttpOnly, SameSite=Strict __Host-pi360-session cookie scoped to the application. This is a dedicated short-lived opaque credential for the adapter, never a general campus password or a student ID. EchoSelf sends it as a bearer token and sends X-Guidance-Role. The adapter must authenticate the session, enforce self-only access, restrict returned fields to the requested role and return an accurate record refresh time. No student ID or arbitrary remote URL is accepted from the browser.

Example contract using fictional data

```json
{
  "scope": "self",
  "updatedAt": "2026-12-20T06:00:00Z",
  "student": {
    "programme": "Example programme, semester 5",
    "goals": "Prototype a lab reservation tool",
    "project": "Lab booking",
    "progress": "Test duplicate reservations"
  }
}
```

Programme and goals apply to non-listening guides. Academic and study roles accept academics instead of project and progress. Well-being receives no student record. The preview rejects responses older than one day. Accepted notes are editable and treated as unverified in prompts. Sign-out must clear any browser-tab data before another student accesses a shared device. No PI360 writes, signed-in deployment or authoritative approval decisions are implemented. Test the adapter with campus IT using separate test identities before rollout.
## Account workspace and review pilot

Use Node.js 26, Python 3 and pypdf for PDF extraction. Set DOCUMENT_PYTHON to the Python executable with pypdf if automatic discovery fails. From the project directory run npm run build:windows and then node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000. Open /workspace to register a student account. Use a unique pilot password. Role, session, snapshot, submission and publication records live in data/workspace/guidance.sqlite. Back up the database before moving the pilot. This app is for a local pilot. Do not expose the older unauthenticated voice, studio, upload and avatar endpoints on a shared network.

The host operator assigns the first administrator by verifying the registered username and running the following command with that username in place of USERNAME.

    node scripts/workspace-admin.cjs USERNAME

Sign in again. In Administration, verify each faculty account before selecting Make faculty. Administrators can publish a dated excerpt, add alternative questions, revoke a passage and enrol a speaker-authorised voice with the exact transcript. Never upload a recording without consent. Staff and administrator accounts do not receive private student snapshots.

In /mentor, sign in before drafting a project. Guest drafts are kept separate. Open Account to save or restore a snapshot. Only the selected guide is stored. There is no account sync for well-being conversations. Start over clears the current tab. Delete saved copy separately to remove the account snapshot. For faculty review, fill all four project brief fields, choose the reviewer and confirm the submission. A submitted version includes the brief and stage notes only. Faculty log in to /workspace to record a decision and feedback. Students may then revise and resubmit. These decisions have no official effect in PI360.

Document review accepts text-bearing PDF, DOCX, TXT or Markdown files. DOCX and plain-text references are numbered sections. PDF references use physical page numbers. Documents are parsed on the application server and held in the current browser view. Up to two passages are retrieved for each project question by cosine similarity over normalised terms and a domain concept dictionary. The same dictionary also supports conservative paraphrases of approved questions. This is a sparse retrieval implementation, without a neural embedding service. No referenced source is allowed to establish institutional facts from a student upload. Responses can include student material, so check the contents of snapshots and exports before sharing.

The local object detector is an optional fallback for pictures if the DGX vision endpoint fails. An optional Windows OCR helper requires a host that permits the compiled helper. The current host blocked the executable and OCR is off. No Windows policy changes are needed to use the rest of the app.

## Reproducing checks

Run bun test src/lib and python -B -m unittest discover -s python -p test_live_mouth.py. For an isolated integration run, set ECHO_WORKSPACE_DIR to the absolute path of tmp/qa-workspace in the project directory and start the app on loopback port 3001. Initialise the test database by visiting the workspace and registering a test student. Run node scripts/workspace-check.mjs only against that temporary instance. For timing, use node scripts/benchmark-mentor.mjs against port 3000. It writes data/mentor-benchmarks.json. The measurements cover request to text response only. Procedure checks verify routing and referral language. They do not measure correctness of institutional rules, real speech timing or diagnostic accuracy.
