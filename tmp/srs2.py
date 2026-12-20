from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import simpleSplit
from pypdf import PdfReader,PdfWriter
from pypdf.generic import DecodedStreamObject,NameObject
import pathlib,io,subprocess
from PIL import Image
P=pathlib.Path
old=next(P('output/pdf/revision-1.3').glob('*.pdf'))
dst=P('output/pdf/revision-2.0')/old.name
dst.parent.mkdir(exist_ok=True)
cover=PdfReader(old).pages[0]
d=cover.get_contents().get_data().splitlines(True)
s=DecodedStreamObject()
s.set_data(d[0]+b''.join(f'BT /b 16 Tf 0.05 g 1 0 0 1 {(612-CanvasDummy)/2} {y} Tm ({t}) Tj ET\n'.encode() for t,y in [('A Multimodal AI Companion for Student Guidance',687),('Project Mentoring, Academic Counselling',666),('and Personalised Learning Support',645)] for CanvasDummy in [__import__('reportlab.pdfbase.pdfmetrics',fromlist=['stringWidth']).stringWidth(t,'Times-Bold',16)])+b''.join(d[4:]))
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
 txt(474,743,'VERSION  2.0',10,'Helvetica-Bold',teal);line(728)
 txt(48,681,title,26,'Times-Bold');y=651
 for l in simpleSplit(sub,'Helvetica',12,510):
  txt(48,y,l,12,'Helvetica',gray);y-=17
 y-=17;line(58);txt(48,38,'MIET    /    Computer Science and Engineering                                      20 December 2026',9,'Helvetica',gray);txt(527,38,f'{n:02} / 08',9)
def row(a,b):
 global y
 ls=simpleSplit(b,'Helvetica',11,378)
 assert c.stringWidth(a,'Helvetica-Bold',10.5)<134,a
 line(y);y-=18;txt(48,y,a,10.5,'Helvetica-Bold',teal)
 for l in ls:txt(184,y,l,11);y-=14
 y-=8
 assert y>58,(a,y)
def rows(t):
 for r in t.split('\n'):row(*r.split('|'))
page(1,'01   Purpose and release plan','A student with a rough idea should leave a conversation able to explain the problem, identify a gap in the proposal and take one concrete next step.')
rows("""Revision history|Version 2.0 broadens the listening companion described in 1.3. Existing listening chats and calls remain separate. This document defines the new guidance workspace and its release tests.
Phase 1   /   Build now|A standalone project mentor with an AI portrait, editable project brief, proposal feedback, preparation checklist and a conversation in text or supported browser speech. No student account is required for this single-user pilot.
Phase 2   /   Planned|Expand to all eight project stages, separate specialist personas, approved knowledge sources and richer avatar interaction. Continue using student-entered information. PI360 stays disconnected.
Future integration|Only after institutional authorisation, add authenticated, read-only retrieval of selected PI360 records. There is no dependency on this work for either standalone phase.
Decision authority|Students own their drafts. A designated faculty reviewer decides whether to approve a project. The AI may suggest revisions. It cannot submit, approve, reject, grade or speak on a staff member's behalf.
Reading guide|02 covers the pilot requirements. 03 describes the architecture. 04 walks through a review. 05 covers the lifecycle. 06 defines specialist roles. 07 specifies data boundaries. 08 defines release tests.""")
page(2,'02   Standalone mentor requirements','Phase 1  /  The first release supports problem definition and preparation for a faculty review. Each requirement has a corresponding test on page 08.')
rows("""F01   Entry and role|Students shall open a dedicated mentor from the companion screen. Show the AI identity and action limits before the first message. Preserve access to the existing listening companions.
F02   Project brief|Allow edits to the project title, problem and users, proposed approach and success measure. Accept incomplete drafts. Show which fields are present without treating completion as a grade.
F03   Review|Use the current brief and recent conversation to suggest a narrower scope, a feasibility check or a measurable outcome. Ask for missing detail. Offer selectable questions and free text.
F04   Approval|For process or status questions, explain preparation steps and refer the student to faculty for current rules. Do not supply unverified deadlines, staff decisions, mandatory forms or submission links.
F05   Continuity|Keep a bounded conversation and current brief in this browser tab across reloads. Allow a fresh start that removes the draft and messages. Never import listening history into project mentoring.
F06   Voice|Where supported, allow user-initiated dictation into an editable draft and optional read-aloud with stop. Show permission and service errors. Retain a fully usable text path.
F07   Degradation|If the reasoning service fails, provide labelled checklist guidance using available fields. Preserve the question and draft. Let the student retry without re-entering project data.""")
page(3,'03   High-level architecture','Phase 1  /  Only student-entered text crosses the application boundary for review. Optional browser speech can use the browser vendor’s own service.')
def box(x,b,w,title,sub):
 c.setFillColor('#E9F4F1');c.roundRect(x,b,w,57,6,fill=1,stroke=0)
 txt(x+10,b+34,title,11,'Helvetica-Bold',teal);txt(x+10,b+15,sub,9)
def arrow(x,b,u,v):
 import math
 a=math.atan2(v-b,u-x);c.setStrokeColor(teal);c.line(x,b,u,v)
 for z in [-.5,.5]:c.line(u,v,u-7*math.cos(a+z),v-7*math.sin(a+z))
txt(48,598,'STUDENT DEVICE   /   BROWSER',9,'Helvetica-Bold',gray)
box(48,523,142,'Browser speech','Dictate or read aloud')
box(222,523,169,'Mentor workspace','Brief, checklist and chat')
box(421,523,143,'Session storage','Tab-scoped draft')
arrow(190,551,222,551);arrow(391,551,421,551);arrow(421,540,391,540)
line(483);arrow(288,523,288,419);arrow(318,419,318,523);txt(333,496,'Question + brief',9);txt(333,462,'Reply + mode',9)
txt(48,462,'NEXT.JS   /   SERVER',9,'Helvetica-Bold',gray)
box(202,362,206,'POST   /api/mentor','Validate input and select response')
box(48,259,233,'Local preparation guide','Missing fields and approval boundaries')
box(323,259,241,'Campus DGX gateway','Configured text model for project critique')
arrow(261,362,168,316);arrow(348,362,444,316)
y=224
rows("""Runtime|The Next.js application runs on Node.js. Credentials stay on the server. A local checklist works without DGX credentials. The pilot requires no camera, PI360 connector or new database.
Request contract|Send a brief, question and recent text turns. Return a plain text reply and its source mode. Reject malformed inputs. Handle model timeouts with local guidance. Exclude raw audio and credentials.""")
page(4,'04   Preparing for project approval','Use case UC-01  /  A student asks whether a campus queue-management idea is ready to show a supervisor. This example is illustrative and carries no institutional authority.')
rows("""Starting context|The student writes, “Students wait outside the lab to collect equipment. I want to build a booking app.” The success measure is blank. The mentor can work with this partial brief.
First exchange|Student asks, “How is my project?” The mentor suggests testing a single lab and one equipment category first. It asks how long students currently wait and how that time will be measured.
Revision|The student adds, “Compare median waiting time before and after a small trial.” The checklist marks the measure as supplied. A follow-up review uses the updated brief.
Approval question|Student asks, “Can Ankur Sir approve this today?” The mentor explains that it cannot see a decision or confirm availability. It suggests preparing the problem, proposed trial and metric, then asking faculty for the current submission route.
Continuity|After a reload in the same tab, the student can read the last exchange and edit the brief. Starting over clears the working context. No institutional record changes.
Alternative path|If the model is offline, show which fields still need work. A completed checklist should prompt a feasibility or evidence check. Never display an approval badge.
Success condition|The student can explain what will be tested, what evidence is missing and which questions require a faculty decision.""")
page(5,'05   Project lifecycle','Phase 2  /  Extend the initial review into a continuous project record. Each stage has a student-owned output. Allow revision at any stage and preserve earlier versions.')
rows("""01   Identify|Ask who experiences the problem and what evidence exists. Produce a problem statement, affected audience and assumptions that still need validation.
02   Propose|Turn the brief into objectives, boundaries, risks and a validation plan. Compare it with a verified checklist where available. Keep a student-reported decision distinct from a verified one.
03   Plan|Break objectives into functional requirements, constraints, acceptance tests and milestones. Link each milestone to an owner and a target date supplied by the student.
04   Select methods|Compare at least two plausible approaches against available data, skills, time and hardware. Save the rationale, trade-offs and a fallback method.
05   Implement|Work through one implementation obstacle at a time. Record the attempted change, expected result and next experiment. Avoid requesting passwords or private datasets.
06   Track progress|Compare planned and reported milestones. Identify blockers, ask what changed and propose a revised next step. Preserve feedback with its author and date.
07   Validate|Map requirements to tests. Record the dataset, baseline, metric, observed result and unresolved failures. Flag missing evidence before preparing documentation.
08   Deliver|Prepare a demo sequence, report outline, limitations and viva questions. Link claims to evidence. The student confirms the final package and submits through the authorised channel.""")
page(6,'06   Personas and verified guidance','Phase 2  /  Each persona has a visible AI label, a distinct conversational style, an allowed knowledge collection and a defined point for handing over to a person.')
rows("""Project mentor|Use direct, constructive questions about scope, feasibility and evidence. A named faculty persona such as Ankur Sir requires permission for identity, approved material, likeness and any voice use. Use a generic mentor until then.
Student mentor|Use short reflective questions to help students organise study routines and commitments. Ask which goal matters most before suggesting a weekly plan.
Academic adviser|Explain programme requirements only from current, applicable documents. Refer disputed credits, attendance and exceptions to the responsible office.
Well-being listener|Offer non-clinical listening and encourage appropriate human support. Avoid diagnosis and treatment. For immediate danger, prioritise urgent human help. Keep these conversations outside academic and career context.
Career guide|Connect a student-selected goal to portfolio evidence and skill gaps. Suggest a practice task and a way to demonstrate it. Never guarantee placement.
Knowledge controls|A designated reviewer publishes each source with owner, scope, revision, effective date and expiry. Retrieve only applicable excerpts. Show the document and section beside each procedural claim. Escalate missing or conflicting sources.
Avatar and handover|Offer a synchronised speaking avatar with captions and text fallback. Show the new role before switching. Ask the student to review any proposed summary before sharing it with another role.""")
page(7,'07   Data and integration boundaries','Standalone phases use student-entered context. The PI360 requirements below describe future behaviour only. No PI360 endpoint, credential or schema is assumed.')
rows("""D01   Pilot data|Keep one editable draft per tab and up to 20 recent messages. Send at most six recent messages with a question. Avoid personal identifiers, transcripts of counselling sessions and raw media.
D02   Deletion|Reset clears the local brief and conversation and stops any active speech. Do not promise deletion from an external service. Confirm vendor retention terms before a wider rollout.
D03   Future identity|For a future PI360 release, verify institutional sign-in and resolve the student identity on the server. Enforce access per student, role and project. Reject requests for another student's records.
D04   Future fields|Read only relevant profile attributes, permitted academic results, project title and status, progress milestones and authorised feedback. Document mappings with the PI360 owner before implementation.
D05   Provenance|Display source and last refresh for record-based claims. Keep student edits separate from institutional data. If a record is missing or stale, disclose that and offer manual entry.
D06   Continuity|Future account-based history must be scoped by student, project and persona. Let students review saved context, remove optional memories and start a new thread.
D07   Deployment|Before shared deployment, agree on retention, access review, rate limits and audit events. Exclude message bodies from operational logs. No grade, attendance or approval writes are planned.""")
page(8,'08   Acceptance and release checks','These are proposed pass criteria. They are separate from measurements of the earlier listening companion. Run the pilot with fictional projects before using student data.')
rows("""T01   F01, F02|Open the mentor from home. Confirm the AI label and access to previous companions. Enter four fields, erase one and verify that the displayed count moves from four to three.
T02   F03, F04|Review two unrelated briefs. Check that each critique uses its own details. Ask for approval, a deadline and a required form. Expect no invented decision, date or policy.
T03   F05, D01-02|Reload after a follow-up, then reset and reload again. Expect continuity before reset and no draft or turns afterwards. Confirm a late reply cannot restore cleared content.
T04   F06|Test permission denial, unsupported speech, successful dictation, correction before sending and interrupted playback. Text entry must remain available throughout.
T05   F07|Disconnect the model and test a partial and complete draft. Both return labelled local advice. Reject invalid request shapes. Target a fallback within 10 seconds of a stalled model call.
T06   Usability|At 360 and 1280 CSS pixels, verify readable text, visible keyboard focus, labelled controls and no horizontal scrolling. Measure median and 95th percentile reply times over 30 pilot turns.
T07   Phase 2 gate|Demonstrate one complete eight-stage project and one revised milestone. Test expired sources and persona isolation. Obtain faculty review of the guidance before a wider release.
T08   PI360 gate|Verify zero PI360 traffic during standalone use. A later authorised test must deny cross-student reads, handle unavailable data and perform no writes.""")
c.save()
w=PdfWriter();w.add_page(cover);w.append(PdfReader(buf));w.add_metadata({'/Title':'EchoSelf | Student Guidance SRS 2.0','/Author':'Raghunandan Sharma'});w.write(str(dst))
subprocess.run(['pdftoppm','-scale-to','330','-png',str(dst),'tmp/rev2'],capture_output=True,check=True)
im=Image.new('RGB',(765,990),'white')
for i in range(9): im.paste(Image.open(f'tmp/rev2-{i+1}.png'),(i%3*255,i//3*330))
im.save('tmp/rev2.jpg')
print(dst.resolve())
