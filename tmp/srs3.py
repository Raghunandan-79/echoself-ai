from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import simpleSplit
from pypdf import PdfReader,PdfWriter
from pypdf.generic import DecodedStreamObject,NameObject
import pathlib,io,subprocess
from PIL import Image
P=pathlib.Path
old=next(P('output/pdf/revision-1.3').glob('*.pdf'))
dst=P('output/pdf/revision-3.0')/old.name
dst.parent.mkdir(exist_ok=True)
cover=PdfReader(old).pages[0]
d=cover.get_contents().get_data().splitlines(True)
s=DecodedStreamObject()
s.set_data(d[0]+b''.join(f'BT /b 16 Tf 0.05 g 1 0 0 1 {(612-CanvasDummy)/2} {y} Tm ({t}) Tj ET\n'.encode() for t,y in [('Voice-Based Adaptive AI Startup Pitch Evaluation',687),('Pitch Studio   /   Version 3.0',659)] for CanvasDummy in [__import__('reportlab.pdfbase.pdfmetrics',fromlist=['stringWidth']).stringWidth(t,'Times-Bold',16)])+b''.join(d[4:]))
cover[NameObject('/Contents')]=s
buf=io.BytesIO()
c=Canvas(buf,pagesize=(612,792))
ink='#152D38';teal='#086A60';gray='#49616A'
def txt(x,y,v,z=11,f='Helvetica',col=ink):
 c.setFillColor(col);c.setFont(f,z);c.drawString(x,y,v)
def line(y):
 c.setStrokeColor('#BED3D1');c.line(48,y,564,y)
def page(n,title,sub):
 global y
 if n>1:c.showPage()
 txt(48,743,'ECHOSELF    /    SOFTWARE REQUIREMENTS SPECIFICATION',9,'Helvetica-Bold',teal)
 txt(474,743,'VERSION  3.0',10,'Helvetica-Bold',teal);line(728)
 txt(48,681,title,26,'Times-Bold');y=651
 for l in simpleSplit(sub,'Helvetica',12,510):
  txt(48,y,l,12,'Helvetica',gray);y-=17
 y-=17;line(58);txt(48,38,'MIET    /    Computer Science and Engineering                                      23 December 2026',9,'Helvetica',gray);txt(527,38,f'{n:02} / 09',9)
def row(a,b):
 global y
 ls=simpleSplit(b,'Helvetica',11,378)
 assert c.stringWidth(a,'Helvetica-Bold',10.5)<134,a
 line(y);y-=18;txt(48,y,a,10.5,'Helvetica-Bold',teal)
 for l in ls:txt(184,y,l,11);y-=14
 y-=6
 assert y>58,(a,y)
def rows(t):
 for r in t.split('\n'):row(*r.split('|'))
page(1,'01   Purpose and scope','EchoSelf Pitch Studio lets a student rehearse a startup pitch, defend assumptions in a timed interview and turn feedback into a sequence of measurable improvements.')
rows("""Revision 3.0|This specification replaces the academic guidance workflow in version 2.0. The unit of work is one pitch, its questions and answers, the resulting review and the student’s progress.
Primary user|A student founder chooses a duration and voice, explains a venture and answers follow-up questions. The student can switch to typing, inspect the transcript and end the interview early.
System boundary|The browser handles input, playback, local recovery and PDF generation. The application server coordinates inference and database access. MIET provides speech and language services.
Learning objective|Distinguish an observed result from a forecast. The student should leave knowing which claim needs evidence, how to gather it and how to revise the next pitch.
Example scenario|A team projects 20 paying restaurants from 100 visits. When the student admits there is no sales history, the coach should ask how a paid repeat order will be measured and what outcome would change the plan.
Exclusions|The release excludes avatar animation, video calls, voice cloning, PI360 access, formal grades and investment decisions. Session history belongs to a browser profile, with no institutional sign-in.
Document guide|Sections 2-3 define the interaction and architecture. Sections 4-6 cover inference, reports and storage. Sections 7-9 define interfaces, quality requirements and acceptance tests.""")
page(2,'02   Interview requirements','The interview runs for a selected duration. The number of questions depends on the length of the answers and the time remaining.')
rows("""FR-01   Setup|Offer 15, 18 and 20 minutes, defaulting to 18. Allow voice selection and preview before the first submission. The student may mute the coach or type without granting microphone access.
FR-02   Capture|Start the clock when the student starts recording or enters typing mode. Accept up to 5,000 characters per submission. Reject empty input and show the remaining time.
FR-03   Hands-free|With hands-free voice enabled, submit the initial pitch after about 2.1 seconds of silence and subsequent answers after about 1.5 seconds. Reopen the microphone after playback only when automatic capture is active.
FR-04   Manual input|Allow the student to stop a recording, inspect its transcription and edit before sending in manual mode. If recognition fails, offer retry or text entry without discarding submitted answers.
FR-05   Dialogue|Ask one grounded question at a time. Associate each accepted answer with its displayed question. Prevent duplicate submissions during processing. Continue past three questions while time remains.
FR-06   Playback|For a new voiced question, reveal the text when playback starts. Muted questions appear immediately. If audio fails, expose the text and a replay control so the student can continue.
FR-07   Completion|Finish on timeout or explicit request. Include a pending valid answer once and omit unanswered questions from the assessment. A failed question must not prevent early completion.""")
page(3,'03   System architecture','High-level design. Solid arrows show request or write direction. Each service returns results to its caller. The browser never receives database credentials or the MIET key.')
def box(x,y,w,h,title,lines):
 c.setFillColor('#EAF3F1');c.setStrokeColor('#97BBB6');c.roundRect(x,y,w,h,6,fill=1)
 txt(x+10,y+h-21,title,11,'Helvetica-Bold',teal)
 for i,t in enumerate(lines):txt(x+10,y+h-39-13*i,t,9)
def arrow(x,y,u,v):
 c.setStrokeColor(teal);c.line(x,y,u,v)
 dx=(u-x)/max(abs(u-x),abs(v-y));dy=(v-y)/max(abs(u-x),abs(v-y))
 for k in [-4,4]:c.line(u,v,u-7*dx+k*dy,v-7*dy+k*dx)
box(48,528,290,75,'Student browser   /   React',['Pitch Studio, microphone, timer and audio player','Transcript, progress tree and PDF export'])
box(384,528,180,75,'Local storage',['IndexedDB session records','Tab checkpoint and sync queue'])
arrow(338,565,384,565)
arrow(185,528,185,475)
txt(194,499,'HTTPS   /   JSON or multipart audio',9)
box(48,399,516,76,'Next.js application server   /   TypeScript',['POST /api/pitch                              POST /api/pitch/speech                      /api/pitch/history','Session validation, server credentials and browser-specific history access'])
for x in (124,305,486):arrow(x,399,x,355);arrow(x,290,x,244)
for x,t,l,b,m in [(48,'LangGraph',['Prepare, infer, validate','One conditional retry'],'MIET DGX inference',['Qwen primary','Llama backup']),(229,'Speech adapter',['Voice and language routing','Transcription and synthesis'],'MIET voice services',['Whisper or IndicConformer','Kokoro or Indic TTS']),(410,'Prisma Client',['Owner and session lookup','Transactional updates'],'Neon PostgreSQL',['StudioInterview','StudioChange'])]:
 box(x,290,154,65,t,l);box(x,179,154,65,b,m)
y=148
row('Turn sequence','Speech becomes text before inference. A validated question returns to the browser, which requests speech and plays it. Typed answers skip recognition. History sync runs independently of the interview.')
page(4,'04   Adaptive questioning','The agent uses the latest answer and interview context to select a follow-up. A fixed sequence of investor questions would miss changes in the student’s assumptions.')
rows("""AI-01   Prepare|Build a bounded context from the pitch, earlier exchanges, recent answers and seconds remaining. Preserve the latest answer when shortening older turns. Treat student text as data rather than system instructions.
AI-02   Reasoning|Use the configured MIET DGX model. The default primary model is qwen3.8-flash-next and the backup is llama3.1:8b. Ask for a short source quotation and one question in the chosen language.
AI-03   Grounding|Check that the quotation occurs in the latest answer or initial pitch after normalizing whitespace and punctuation. Reject empty, malformed or repeated questions. A quote match alone cannot guarantee relevance.
AI-04   Retry|The LangGraph validation step routes an invalid reply to one more inference attempt. Provide short candidate phrases from the latest submission. If both attempts fail, preserve the response and pause for retry or feedback.
AI-05   Arithmetic|Calculate percentages only when the base is explicit. Compare figures over consistent periods. Separate fixed costs from contribution per booking and avoid presenting model estimates as measurements.
AI-06   Topic coverage|When the student resolves a concern, move to the next material risk. Review sessions for repeated paraphrases, especially after several financial questions. Exact duplicate checks do not detect every paraphrase.
AI-07   Example|At 100 visits and a proposed 20% conversion rate, 20 customers are a forecast. A relevant follow-up asks which paid behaviour counts as conversion. It must not imply that 20 customers have already signed up.""")
page(5,'05   Feedback and progress','The report combines a written assessment with a five-task improvement plan. Students can return to an unfinished plan and add evidence as they complete each task.')
rows("""FR-08   Review|Request three substantive paragraphs covering what worked, what needs improvement and what to try next. Cite the student’s claims, identify missing evidence and propose a measurable test.
FR-09   Recovery|Keep valid paragraphs when individual task objects are malformed. Retain unique valid tasks and fill missing positions from local guidance. Label the full transcript-based fallback and provide a retry option if inference fails.
FR-10   Task tree|Display five ordered tasks. Each branch contains an action and an evidence requirement. Parent checkboxes indicate aggregate completion and cannot bypass the order. Allow branches to expand and collapse.
FR-11   Unlocking|Enable the first action initially. Completing it unlocks its evidence step. Confirming evidence unlocks the next action. Permit reversal only from the most recently completed step. Relock subsequent steps on reversal.
FR-12   Notes|Accept up to 500 characters per task. Retain notes on reversal. Show both steps completed out of ten and tasks completed out of five. The student confirms evidence manually.
FR-13   PDF|Generate an A4 report in the browser with the pitch excerpt, review, numbered improvements, evidence descriptions and notes. Omit checkbox symbols and interactive controls from the PDF.
FR-14   Transcript|Separate the opening pitch, numbered coach prompts and student responses visually. Distinguish any unanswered prompt. Provide a dated activity log for session and task changes.""")
page(6,'06   Persistence and recovery','History combines an immediate local save with asynchronous PostgreSQL synchronization. A database outage must not prevent a student from completing a pitch.')
rows("""DB-01   Checkpoint|Store the most recent submission in sessionStorage. On reload, offer feedback from saved answers or reopen a completed report. Never start recording or resubmit automatically during restoration.
DB-02   Local archive|Store records in IndexedDB under a unique session ID. Save the submitted interview, selected voice, review source, task status, notes and dated events. Raw microphone recordings are outside the history schema.
DB-03   Interview|StudioInterview has a composite primary key of owner and id. The owner is derived from a browser-specific key. The updated field stores an integer timestamp and snapshot holds the session as JSON.
DB-04   Activity|StudioChange uses owner, id and ordinal as its primary key. Each record holds an event time and label. The composite foreign key references StudioInterview and cascades on deletion.
DB-05   Transaction|Write the interview snapshot and replace its event rows inside one serializable Prisma transaction. Ignore an older incoming snapshot. If an operation fails, the transaction must leave the previous record intact.
DB-06   Sync|Compare update timestamps and retain the newer record. Indicate local save, pending sync, offline status or successful sync. Back off for 60 seconds after failure and allow manual retry.
DB-07   History|Search by pitch or answer, reopen a session and delete with confirmation. Queue offline deletions for the next sync before importing remote rows. Clearing browser storage can remove the key needed to recover remote history.""")
page(7,'07   Interfaces and dependencies','The browser communicates with same-origin Next.js routes. Model calls and PostgreSQL access run on the application server.')
rows("""IF-01   Interview|POST /api/pitch receives pitch, rounds, minutes, remaining seconds, finish flag and voice ID. Return either one question or a review with model source and inference latency in milliseconds.
IF-02   Recognition|POST multipart audio to /api/pitch/speech with the audio_file and voice fields. Reject empty files and files over 32 MiB. The server forwards audio to the MIET gateway and returns transcript text.
IF-03   Synthesis|POST JSON with input and voice to the same speech route. Accept up to 1,500 characters. Return audio bytes for playback. Cache the most recent matching text and voice in memory for replay.
IF-04   Languages|Use Whisper and Kokoro for English. Route supported Indian language voices to IndicConformer and Indic TTS with matching language codes. Treat Kashmiri synthesis as experimental. Voice availability depends on MIET.
IF-05   History|GET, PUT and DELETE /api/pitch/history require the browser key in x-studio-key. GET returns the profile’s interviews and ordered activity. PUT saves one snapshot. DELETE removes one session and its events.
IF-06   Failures|Reject invalid input with HTTP 400 and missing history credentials with 401. Distinguish unusable model output (502) from unavailable services (503). Keep available local data on a failed remote write.
IF-07   Deployment|Use Next.js, React, TypeScript, LangGraph, Prisma Client and Neon PostgreSQL. Configure the MIET key and database URL through server environment variables. Generate the Prisma client and provision the two history tables.""")
page(8,'08   Quality and constraints','These requirements define release checks and operational limits. Proposed performance targets require measurement on the intended network and hardware.')
rows("""NFR-01   Timing|Measure end of student speech, transcription completion, validated question, playback start and microphone reopening. Report median and 95th percentile by voice and language over at least 30 turns per tested configuration.
NFR-02   Alignment|Target a gap of at most 250 ms between playback start and question display in 95% of voiced turns. Measure separately from total response delay. A delayed speech service may still make the student wait.
NFR-03   Continuity|Avoid recording the coach’s voice as a student answer. Stop playback when the student interrupts. Preserve submitted text on transient failure and prevent duplicate requests while a turn is pending.
NFR-04   Privacy|Explain audio processing and storage before recording. Keep credentials out of the browser, transcript and PDF. The browser key provides possession-based access. A shared profile exposes its history to other users of that profile.
NFR-05   Accessibility|Provide text input, mute, replay and keyboard-accessible controls. Use visible labels for recording, processing, completion and failure. At 375 CSS pixels, allow wrapping without horizontal page scrolling.
NFR-06   Limitations|Speech recognition can mishear numbers. A model may repeat a topic or infer a fact incorrectly. Students should check the transcript and calculations. The current PDF uses rendered page images with limited text accessibility.
NFR-07   Rollout|Before a multi-user institutional deployment, add authenticated accounts, a retention policy, explicit access controls and monitoring. Do not treat the browser key as proof of student identity.""")
page(9,'09   Acceptance and verification','Each test links to a requirement above. These are acceptance criteria, not a statement that every environment, model or language has passed certification.')
rows("""AT-01   FR-01 to 05|Choose each duration. Submit a typed pitch and answer four questions. Confirm that the fourth answer does not force a report and that only one question is pending at a time.
AT-02   FR-06, NFR-02|Delay synthesized audio. Verify question text appears with playback, appears immediately when muted and remains available on failure. Capture timing for the alignment target.
AT-03   AI-03 to 06|Return an incorrect quotation and then a valid question. Expect one retry. Return a duplicate twice and confirm the draft survives. Review a full interview for repeated topics and unsupported claims.
AT-04   FR-07 to 09|Finish early, then repeat at timeout. Confirm the last valid answer appears once. Supply incomplete task JSON and check that all three valid paragraphs survive. Disable inference and verify the local label.
AT-05   FR-10 to 13|Attempt step three before step two. Verify it stays locked. Complete two steps, undo the second and reload. Confirm saved notes and the lock state. Inspect the PDF for numbered actions without checkbox lines.
AT-06   DB-01 to 07|Disconnect PostgreSQL, save a review, reconnect and sync. Reopen it and compare answers, task states and event order. Confirm another browser key cannot read it. Delete the session and verify child rows are removed.
AT-07   IF-01 to 06|Submit invalid timing, empty audio and missing history credentials. Check rejection codes. Verify English and one Indic voice round trip from microphone to playback.
AT-08   NFR-03 to 05|At phone width, navigate by keyboard, open the transcript, stop audio and return to the report. Verify that no microphone access occurs on reload and no secrets appear in the downloaded file.""")
c.save()
writer=PdfWriter()
writer.add_page(cover)
for p in PdfReader(buf).pages:writer.add_page(p)
writer.add_metadata({'/Title':'EchoSelf - Voice-Based Adaptive AI Startup Pitch Evaluation','/Author':'Raghunandan Sharma','/Subject':'Software Requirements Specification 3.0'})
with dst.open('wb') as out:writer.write(out)
doc=PdfReader(dst)
assert len(doc.pages)==10 and '2023A7R020' in doc.pages[0].extract_text()
print(doc.pages[0].extract_text()[:160])
(dst.parent.parent/dst.name).write_bytes(dst.read_bytes())

