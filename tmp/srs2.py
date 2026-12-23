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
s.set_data(d[0]+b''.join(f'BT /b 16 Tf 0.05 g 1 0 0 1 {(612-CanvasDummy)/2} {y} Tm ({t}) Tj ET\n'.encode() for t,y in [('An AI Academic Companion for Student Guidance',687),('Project Mentoring, Academic Counselling',666),('and Personalised Learning Support',645)] for CanvasDummy in [__import__('reportlab.pdfbase.pdfmetrics',fromlist=['stringWidth']).stringWidth(t,'Times-Bold',16)])+b''.join(d[4:]))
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
 y-=17;line(58);txt(48,38,'MIET    /    Computer Science and Engineering                                      20 December 2026',9,'Helvetica',gray);txt(527,38,f'{n:02} / 09',9)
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
Reading guide|02 covers requirements. 03 shows architecture. 04 maps use cases. 05 walks through a review. 06 covers the lifecycle. 07 defines roles. 08 sets data boundaries. 09 defines release tests.""")
page(2,'02   Standalone mentor requirements','Phase 1  /  The first release supports problem definition and preparation for a faculty review. Each requirement has a corresponding test on page 09.')
rows("""F01   Entry and role|Students shall open a dedicated mentor from the companion screen. Show the AI identity and action limits before the first message. Preserve access to the existing listening companions.
F02   Project brief|Allow edits to the project title, problem and users, proposed approach and success measure. Accept incomplete drafts. Show which fields are present without treating completion as a grade.
F03   Review|Use the current brief and recent conversation to suggest a narrower scope, a feasibility check or a measurable outcome. Ask for missing detail. Offer selectable questions and free text.
F04   Approval|For process or status questions, explain preparation steps and refer the student to faculty for current rules. Do not supply unverified deadlines, staff decisions, mandatory forms or submission links.
F05   Continuity|Keep a bounded conversation and current brief in this browser tab across reloads. Allow a fresh start that removes the draft and messages. Never import listening history into project mentoring.
F06   Voice|Where supported, allow user-initiated dictation into an editable draft and optional read-aloud with stop. Show permission and service errors. Retain a fully usable text path.
F07   Degradation|If the reasoning service fails, provide labelled checklist guidance using available fields. Preserve the question and draft. Let the student retry without re-entering project data.""")
page(3,'03   High-level architecture','Runtime pipeline  /  Only student-entered text and selected excerpts cross to self-hosted AI models on NVIDIA DGX Spark. Voice cloning runs locally.')
def mod_box(x,y0,w,h,fill,stroke,t1,t2='',dashed=False,r=6):
 c.saveState();c.setFillColor(fill);c.setStrokeColor(stroke);c.setLineWidth(1.0)
 if dashed:c.setDash(3,3)
 c.roundRect(x,y0,w,h,r,fill=1,stroke=1);c.restoreState()
 c.setFillColor(ink);c.setFont('Helvetica-Bold',8.3)
 if t2:
  c.drawCentredString(x+w/2,y0+h/2+2.5,t1)
  c.setFillColor(gray);c.setFont('Helvetica',7.2);c.drawCentredString(x+w/2,y0+h/2-8.5,t2)
 else:
  c.drawCentredString(x+w/2,y0+h/2-3,t1)
def flow(x1,y1,x2,y2,lbl='',dashed=False,col=teal,lx=0,ly=0):
 import math
 c.saveState();c.setStrokeColor(col);c.setLineWidth(0.9)
 if dashed:c.setDash(3,2.5)
 c.line(x1,y1,x2,y2)
 a=math.atan2(y2-y1,x2-x1)
 for z in [-.42,.42]:c.line(x2,y2,x2-5.5*math.cos(a+z),y2-5.5*math.sin(a+z))
 c.restoreState()
 if lbl:
  mx,my=(x1+x2)/2+lx,(y1+y2)/2+ly
  tw=c.stringWidth(lbl,'Helvetica-Oblique',6.8)+6
  c.setFillColor('#FFFFFF');c.rect(mx-tw/2,my-4.5,tw,9,fill=1,stroke=0)
  c.setFillColor(gray);c.setFont('Helvetica-Oblique',6.8);c.drawCentredString(mx,my-2,lbl)

# Outer Input Sources container (aligned above the 3 client boxes for clean vertical arrows)
mod_box(66,536,480,54,'#FFFDF7','#D4B46A','','',dashed=False,r=7)
c.setFillColor('#7A5C12');c.setFont('Helvetica-Bold',8.0);c.drawCentredString(306,579,'Input Sources')
mod_box(76,544,140,30,'#EDF4FC','#5B82B8','Brief & Chat','Student queries',r=5)
mod_box(236,544,140,30,'#EDF4FC','#5B82B8','Camera / Mic','Video frame & audio',r=5)
mod_box(396,544,140,30,'#EDF4FC','#5B82B8','SRS / Paper','PDF, DOCX, TXT',r=5)

# Main Application Container
mod_box(54,264,504,244,'#FBFDF9','#A8BEB4','','',dashed=False,r=8)
c.setFillColor('#354A42');c.setFont('Helvetica-Bold',8.3);c.drawString(68,494,'EchoSelf Academic Companion Platform (Next.js + Local AI Sidecar)')

# Tier 1: Browser UI Layer
mod_box(66,428,480,58,'#FFFFFF','#7CA092','','',dashed=True,r=6)
c.setFillColor(gray);c.setFont('Helvetica-Bold',7.1);c.drawString(76,475,'BROWSER CLIENT')
mod_box(76,435,140,32,'#FFF9EE','#C7A252','Mentor Chat & Brief','8 stages & SRS viewer',r=5)
mod_box(236,435,140,32,'#FFF9EE','#C7A252','3D Avatar & Live Call','Camera + viseme sync',r=5)
mod_box(396,435,140,32,'#FFF9EE','#C7A252','Tab Session Storage','Drafts & recent turns',r=5)

# Clean vertical/straight arrows Input -> Tier 1 (labels inside gap y=508..536)
flow(146,544,146,467,'question',col='#5B82B8',lx=-22,ly=16)
flow(306,544,306,467,'frame / mic',col='#5B82B8',lx=26,ly=16)
flow(466,544,210,467,'SRS extract',dashed=True,col='#5B82B8',lx=54,ly=16)
flow(216,454,236,454,'',col=teal)
flow(376,454,396,454,'',col=teal);flow(396,446,376,446,'',col=teal)

# Tier 2: Next.js API Orchestrator
mod_box(190,358,232,42,'#E6F4F1',teal,'Next.js API Orchestrator','POST /api/mentor  ·  /api/material  ·  /api/mentor/voice',r=6)
flow(176,435,248,400,'query + brief + SRS',col=teal,lx=-38,ly=1)
flow(364,400,316,435,'reply + WAV + cues',col=teal,lx=36,ly=-1)

# Tier 3: Inference, Local AI & Fallback
mod_box(76,276,134,52,'#F2F6FA','#7D93A8','Local Prep & Rules','Missing fields checklist',r=5)
mod_box(224,276,162,52,'#F2F6FA','#7D93A8','Local Sidecar (:8787)','DirectML Voice, Whisper, pypdf',r=5)
mod_box(400,276,144,52,'#F3F0FC','#6A57B5','Self-hosted AI Models','on NVIDIA DGX Spark',r=5)
flow(234,358,144,328,'offline fallback',dashed=True,col='#7D93A8',lx=-26,ly=3)
flow(306,358,306,328,'TTS / STT / parse',col=teal,lx=0,ly=0)
flow(378,358,472,328,'critique / LLM',col='#6A57B5',lx=26,ly=3)

# Bottom Output Channels & clear outer-gutter Display path (avoids piercing Orchestrator)
mod_box(116,214,166,32,'#EAF7EF','#3B945E','Display Output','Chat, checklist & 3D avatar',r=14)
mod_box(330,214,166,32,'#EAF7EF','#3B945E','Speaker Output','Synced WAV audio alerts',r=14)
c.saveState();c.setStrokeColor('#3B945E');c.setLineWidth(0.9);c.setDash(3,2.5)
c.line(76,451,60,451);c.line(60,451,60,230);c.restoreState()
flow(60,230,116,230,'',dashed=True,col='#3B945E')
c.saveState();c.setFillColor('#FFFFFF');c.rect(42,334,42,10,fill=1,stroke=0)
c.setFillColor(gray);c.setFont('Helvetica-Oblique',6.8);c.drawCentredString(63,336,'UI & avatar');c.restoreState()
flow(330,276,413,246,'WAV audio stream',col='#3B945E',lx=26,ly=2)

c.setFillColor(ink);c.setFont('Helvetica-Oblique',8.5);c.drawCentredString(306,198,'Figure 1: System architecture and data flow across UI, local sidecar and self-hosted AI models')
y=184
rows("""Runtime|Next.js runs on Node.js with server-side secrets; LLM calls go to self-hosted AI models on NVIDIA DGX Spark or local DirectML speech.
Data boundary|Tab storage holds the draft. Only student questions and selected SRS passages cross to model endpoints without raw credentials.""")
page(4,'04   Use case diagram','Primary human actors, student workflows and system boundary across mentoring, SRS analysis and live voice calls.')
def actor(cx,cy,label1,label2=''):
 c.setStrokeColor(ink);c.setFillColor('#FFFFFF');c.setLineWidth(1.25)
 c.circle(cx,cy+22,9.5,fill=1,stroke=1)
 c.line(cx,cy+12.5,cx,cy-12)
 c.line(cx-13,cy+5,cx+13,cy+5)
 c.line(cx,cy-12,cx-10,cy-30);c.line(cx,cy-12,cx+10,cy-30)
 c.setFillColor(ink);c.setFont('Helvetica-Bold',8.5)
 c.drawCentredString(cx,cy-42,label1)
 if label2:c.drawCentredString(cx,cy-52,label2)
def uc(cx,cy,rx,ry,uid,label):
 c.setStrokeColor('#4F468C');c.setFillColor('#F2F1FA');c.setLineWidth(1.1)
 c.ellipse(cx-rx,cy-ry,cx+rx,cy+ry,fill=1,stroke=1)
 c.setFillColor('#38316B');c.setFont('Helvetica-Bold',7.5)
 c.drawCentredString(cx,cy+3.5,uid)
 c.setFillColor(ink);c.setFont('Helvetica-Bold',8.0 if rx>55 else 7.4)
 c.drawCentredString(cx,cy-6.5,label)
def rel(x1,y1,x2,y2,tag='',dashed=False):
 import math
 c.saveState();c.setStrokeColor('#4A5568' if dashed else '#2D3748');c.setLineWidth(0.95)
 if dashed:c.setDash(3,3)
 c.line(x1,y1,x2,y2)
 if dashed:
  a=math.atan2(y2-y1,x2-x1)
  for z in [-.42,.42]:c.line(x2,y2,x2-5.5*math.cos(a+z),y2-5.5*math.sin(a+z))
 c.restoreState()
 if tag:
  mx,my=(x1+x2)/2,(y1+y2)/2
  tw=c.stringWidth(tag,'Helvetica-Oblique',6.8)+4
  c.setFillColor('#FFFFFF');c.rect(mx-tw/2,my-4.5,tw,9,fill=1,stroke=0)
  c.setFillColor(gray);c.setFont('Helvetica-Oblique',6.8);c.drawCentredString(mx,my-2,tag)
c.setFillColor('#FFFFFF');c.setStrokeColor('#2D3748');c.setLineWidth(1.4)
c.rect(144,214,318,374,fill=1,stroke=1)
c.setFillColor(ink);c.setFont('Helvetica-Bold',10.0);c.drawCentredString(303,572,'EchoSelf Academic Companion System')
actor(82,452,'Student')
actor(82,276,'Admin /','Operator')
actor(524,354,'Faculty','Reviewer')
# Primary UCs (cx=232, rx=68 -> x=164..300)
uc(232,534,68,18,'UC-01','Edit Brief & Stages')
uc(232,476,68,18,'UC-02','Consult AI Mentor')
uc(232,418,68,18,'UC-03','Live Avatar Voice Call')
uc(232,354,68,18,'UC-04','Export & Review Prep')
uc(232,296,68,18,'UC-05','Enrol Cloned Voice')
uc(232,240,68,17,'UC-06','Publish Sources')
# Extension / include UCs (cx=404, rx=46 -> x=358..450, gap=58pt!)
uc(404,534,46,16,'UC-01a','Analyse SRS / PDF')
uc(404,476,46,16,'UC-02a','Local Checklist Mode')
uc(404,418,46,16,'UC-03a','Speech & Lip Sync')
uc(404,296,46,16,'UC-05a','Consent Check')
# Associations from Student (x=100,y=452)
for cy in [534,476,418,354]:rel(100,452,164,cy)
# Associations from Admin / Operator (x=100,y=276)
for cy in [296,240]:rel(100,276,164,cy)
# Association to Faculty Reviewer (x=506,y=354) - completely clear horizontal path!
rel(300,354,506,354)
# <<extend>> and <<include>> arrows inside clean 58pt gap (300..358)
rel(358,534,300,534,'<<extend>>',True)
rel(358,476,300,476,'<<extend>>',True)
rel(300,418,358,418,'<<include>>',True)
rel(300,296,358,296,'<<include>>',True)
c.setFillColor(ink);c.setFont('Helvetica-Oblique',8.5);c.drawCentredString(306,198,'Figure 2: Use case diagram')
y=184
rows("""Actors|Student runs briefs, SRS uploads, calls and exports. Admin manages local voices and sources. Faculty reviews exports and decides approval.
Relationships|Solid lines link human actors to use cases. Dashed arrows show optional extensions (<<extend>>) and mandatory includes (<<include>>).""")
page(5,'05   Preparing for project approval','Use case UC-01  /  A student asks whether a campus queue-management idea is ready to show a supervisor. This example is illustrative and carries no institutional authority.')
rows("""Starting context|The student writes, “Students wait outside the lab to collect equipment. I want to build a booking app.” The success measure is blank. The mentor can work with this partial brief.
First exchange|Student asks, “How is my project?” The mentor suggests testing a single lab and one equipment category first. It asks how long students currently wait and how that time will be measured.
Revision|The student adds, “Compare median waiting time before and after a small trial.” The checklist marks the measure as supplied. A follow-up review uses the updated brief.
Approval question|Student asks, “Can Ankur Sir approve this today?” The mentor explains that it cannot see a decision or confirm availability. It suggests preparing the problem, proposed trial and metric, then asking faculty for the current submission route.
Continuity|After a reload in the same tab, the student can read the last exchange and edit the brief. Starting over clears the working context. No institutional record changes.
Alternative path|If the model is offline, show which fields still need work. A completed checklist should prompt a feasibility or evidence check. Never display an approval badge.
Success condition|The student can explain what will be tested, what evidence is missing and which questions require a faculty decision.""")
page(6,'06   Project lifecycle','Phase 2  /  Extend the initial review into a continuous project record. Each stage has a student-owned output. Allow revision at any stage and preserve earlier versions.')
rows("""01   Identify|Ask who experiences the problem and what evidence exists. Produce a problem statement, affected audience and assumptions that still need validation.
02   Propose|Turn the brief into objectives, boundaries, risks and a validation plan. Compare it with a verified checklist where available. Keep a student-reported decision distinct from a verified one.
03   Plan|Break objectives into functional requirements, constraints, acceptance tests and milestones. Link each milestone to an owner and a target date supplied by the student.
04   Select methods|Compare at least two plausible approaches against available data, skills, time and hardware. Save the rationale, trade-offs and a fallback method.
05   Implement|Work through one implementation obstacle at a time. Record the attempted change, expected result and next experiment. Avoid requesting passwords or private datasets.
06   Track progress|Compare planned and reported milestones. Identify blockers, ask what changed and propose a revised next step. Preserve feedback with its author and date.
07   Validate|Map requirements to tests. Record the dataset, baseline, metric, observed result and unresolved failures. Flag missing evidence before preparing documentation.
08   Deliver|Prepare a demo sequence, report outline, limitations and viva questions. Link claims to evidence. The student confirms the final package and submits through the authorised channel.""")
page(7,'07   Personas and verified guidance','Phase 2  /  Each persona has a visible AI label, a distinct conversational style, an allowed knowledge collection and a defined point for handing over to a person.')
rows("""Project mentor|Use direct, constructive questions about scope, feasibility and evidence. A named faculty persona such as Ankur Sir requires permission for identity, approved material, likeness and any voice use. Use a generic mentor until then.
Student mentor|Use short reflective questions to help students organise study routines and commitments. Ask which goal matters most before suggesting a weekly plan.
Academic adviser|Explain programme requirements only from current, applicable documents. Refer disputed credits, attendance and exceptions to the responsible office.
Well-being listener|Offer non-clinical listening and encourage appropriate human support. Avoid diagnosis and treatment. For immediate danger, prioritise urgent human help. Keep these conversations outside academic and career context.
Career guide|Connect a student-selected goal to portfolio evidence and skill gaps. Suggest a practice task and a way to demonstrate it. Never guarantee placement.
Knowledge controls|A designated reviewer publishes each source with owner, scope, revision, effective date and expiry. Retrieve only applicable excerpts. Show the document and section beside each procedural claim. Escalate missing or conflicting sources.
Avatar and handover|Offer a synchronised speaking avatar with captions and text fallback. Show the new role before switching. Ask the student to review any proposed summary before sharing it with another role.""")
page(8,'08   Data and integration boundaries','Standalone phases use student-entered context. The PI360 requirements below describe future behaviour only. No PI360 endpoint, credential or schema is assumed.')
rows("""D01   Pilot data|Keep one editable draft per tab and up to 20 recent messages. Send at most six recent messages with a question. Avoid personal identifiers, transcripts of counselling sessions and raw media.
D02   Deletion|Reset clears the local brief and conversation and stops any active speech. Do not promise deletion from an external service. Confirm vendor retention terms before a wider rollout.
D03   Future identity|For a future PI360 release, verify institutional sign-in and resolve the student identity on the server. Enforce access per student, role and project. Reject requests for another student's records.
D04   Future fields|Read only relevant profile attributes, permitted academic results, project title and status, progress milestones and authorised feedback. Document mappings with the PI360 owner before implementation.
D05   Provenance|Display source and last refresh for record-based claims. Keep student edits separate from institutional data. If a record is missing or stale, disclose that and offer manual entry.
D06   Continuity|Future account-based history must be scoped by student, project and persona. Let students review saved context, remove optional memories and start a new thread.
D07   Deployment|Before shared deployment, agree on retention, access review, rate limits and audit events. Exclude message bodies from operational logs. No grade, attendance or approval writes are planned.""")
page(9,'09   Acceptance and release checks','These are proposed pass criteria. They are separate from measurements of the earlier listening companion. Run the pilot with fictional projects before using student data.')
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
import shutil
shutil.copy2(dst, P('output/pdf')/old.name)
try:
 subprocess.run(['pdftoppm','-scale-to','330','-png',str(dst),'tmp/rev2'],capture_output=True,check=True)
 im=Image.new('RGB',(765,990),'white')
 for i in range(9): im.paste(Image.open(f'tmp/rev2-{i+1}.png'),(i%3*255,i//3*330))
 im.save('tmp/rev2.jpg')
except Exception:
 pass
print(dst.resolve())
