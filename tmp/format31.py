import ast
from srs_vg_format import *
import srs_vg_format as vg
import re
vg.TITLE_SHORT='EchoSelf: Voice-Based Adaptive AI Startup Pitch Evaluation'
vg.DST_REV2=P('output/pdf/revision-3.1')/REV13.name
source=P('tmp/srs3.py').read_text(encoding='utf8')
data=[dict(r.split('|') for r in ast.literal_eval(n.value.args[0]).splitlines()) for n in ast.parse(source).body if isinstance(n,ast.Expr) and isinstance(n.value,ast.Call) and getattr(n.value.func,'id','')=='rows']
scope,fr,ai,report,db,api,quality,tests=data
class Diagram(Flowable):
 def __init__(self,uc=False):
  super().__init__();self.width=460;self.height=235 if uc else 512;self.uc=uc
 def draw(self):
  c=self.canv;c.setStrokeColorRGB(.16,.16,.16);c.setLineWidth(.85)
  def label(x,y,t,b=False):
   c.setFont('Times-Bold' if b else 'Times-Roman',10);c.drawCentredString(x,y,t)
  def box(x,y,t,l,w=136):
   c.roundRect(x-w/2,y-21,w,42,4);label(x,y+3,t,1);label(x,y-11,l)
  def arrow(x,y,u,v):
   c.line(x,y,u,v)
   for k in [-3,3]:
    if x==u:c.line(u,v,u+k,v+6)
    else:c.line(u,v,u-6,v+k)
  if self.uc:
   c.rect(108,6,340,223);label(278,210,'EchoSelf Pitch Studio',1)
   c.circle(43,145,10);c.line(43,135,43,100);c.line(23,125,63,125);c.line(43,100,30,80);c.line(43,100,56,80);label(43,62,'Student',1)
   for i,t in enumerate(['Set up an interview','Submit a pitch','Answer a follow-up','Request feedback','Record evidence','Reopen or export a report']):
    y=188-i*30;c.ellipse(166,y-12,400,y+12);label(283,y-3,'UC-0'+str(i+1)+'   '+t);c.line(63,125,166,y)
   return
  box(230,486,'Browser client','React, microphone and local archive',240)
  arrow(230,465,230,425);label(287,443,'HTTP requests')
  box(230,404,'Next.js route handlers','Validate input and route requests',395)
  for x,t,l,v,z in [(80,'LangGraph','Question and review','MIET DGX','Qwen / Llama'),(230,'Speech adapter','Audio and text','Voice services','Whisper / Kokoro / Indic'),(380,'Prisma Client','Session transactions','Neon PostgreSQL','Interviews and changes')]:
   arrow(x,383,x,348);box(x,327,t,l);arrow(x,306,x,277);box(x,256,v,z)
  label(230,211,'Figure 1. Runtime architecture and external services',1)
  for i,(t,l) in enumerate([('Capture','Voice or typed text'),('Prepare','Pitch and prior turns'),('Generate','One follow-up')]):
   box(75+155*i,155,t,l,124)
   if i<2:arrow(137+155*i,155,168+155*i,155)
  arrow(385,134,385,91);box(385,70,'Validate','Quote and question',124)
  box(230,70,'Respond','Display and play audio',124);box(75,70,'Continue','Next answer or finish',124)
  for x in [323,168]:
   c.line(x,70,x-31,70);c.line(x-31,70,x-25,73);c.line(x-31,70,x-25,67)
  label(230,16,'Figure 2. Processing sequence for an accepted interview turn',1)
def body(toc):
 story=[]
 add=story.append
 def h(i):add(p(toc_topics[i-1][0],S_H1))
 def sub(t):add(p(t,S_H2))
 def text(t):add(p(t))
 def page():add(PageBreak())
 def table(a,b,rows,w=118):
  add(make_table([[pb(a),pb(b)]]+[[pb(k),pc(v)] for k,v in rows],[w,466-w]))
 def req(items):
  add(make_table([[pb('ID'),pb('Requirement'),pb('Priority')]]+[[pb(k.split()[0]),pc('<b>'+k.split('   ')[-1]+'.</b> '+v),pc('High' if 'Notes' not in k else 'Medium')] for k,v in items],[54,355,57]))
 story.append(p("CONTENTS OF SRS", S_TOC_H))
 toc_topics = [
    ("1. Introduction", "1. Introduction"),
    ("2. Project Scope and Objectives", "2. Project Scope and Objectives"),
    ("3. Overall System Description", "3. Overall System Description"),
    ("4. Functional Requirements", "4. Functional Requirements"),
    ("5. Non-Functional Requirements", "5. Non-Functional Requirements"),
    ("6. Hardware and Software Requirements", "6. Hardware and Software Requirements"),
    ("7. System Architecture and Workflow", "7. System Architecture and Workflow"),
    ("8. Use Case Diagrams and Descriptions", "8. Use Case Diagrams and Descriptions"),
    ("9. Data Requirements", "9. Data Requirements"),
    ("10. System Constraints and Limitations", "10. System Constraints and Limitations"),
    ("11. Testing and Acceptance Criteria", "11. Testing and Acceptance Criteria"),
    ("12. Future Scope", "12. Future Scope"),
 ]
 toc_rows = [[pb("S. No"), pb("Topic"), pb("Page No")]]
 for idx, (label, key) in enumerate(toc_topics, start=1):
  pg = str(toc.get(key, idx))
  toc_rows.append([pb(f"{idx}."), pb(label.split(". ",1)[1]), pc(pg)])
 toc_tbl = Table(toc_rows, colWidths=[58, 322, 88], repeatRows=1)
 toc_tbl.setStyle(
    TableStyle(
        [
        ("GRID", (0, 0), (-1, -1), 0.7, BORDER),
        ("ALIGN", (0, 1), (0, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
     ]
 )
 )
 story.append(toc_tbl)
 story.append(NextPageTemplate("body"))
 story.append(PageBreak())

 sub('Document Information')
 table('Item','Detail',[('Document type','Software Requirements Specification'),('Version / status','3.1 - Mini project review'),('Date','23 December 2026'),('Programme','Bachelor of Technology in Computer Science and Engineering'),('Institution','Model Institute of Engineering and Technology (Autonomous), Jammu, India'),('Project title',vg.TITLE_SHORT),('Prepared by','Raghunandan Sharma (2023A7R020)')])
 h(1);sub('1.1 Purpose')
 text('EchoSelf lets a student rehearse a startup pitch with an AI interviewer. The system asks a question about the latest answer, listens to the response and identifies what still needs evidence. This specification defines the behaviour that students, developers and faculty reviewers can test.')
 sub('1.2 Intended audience')
 text('Students use the application to practise. Faculty reviewers can inspect the exported report. Developers and testers use the requirement identifiers to trace a submission from microphone capture through feedback and storage.')
 sub('1.3 Definitions and abbreviations')
 table('Term','Meaning',[('STT','Speech-to-text transcription of a recorded answer.'),('TTS','Text-to-speech synthesis of a question or feedback paragraph.'),('LLM','Large language model used to generate follow-ups and feedback.'),('Turn','One question paired with the answer submitted by the student.'),('Grounding','Checking a quoted phrase against the student’s latest submission.')])
 page();h(2);sub('2.1 Project scope')
 text('The student opens Pitch Studio, selects a duration and coach voice, and submits a startup idea. The interview continues until the timer expires or the student requests feedback. The student can return later to record evidence and revise the pitch.')
 sub('2.2 Objectives')
 table('Objective','Expected outcome',list(scope.items())[1:2]+list(scope.items())[3:5]+[('Continuity','Recover prior interviews, notes and completed tasks in the same browser profile.'),('Accessibility','Allow students to rehearse by typing when recording is unavailable.')])
 sub('2.3 Included functions')
 text('The release includes microphone input, typed answers, timed questioning, transcript review, spoken responses, feedback, a sequential improvement plan, local storage, database synchronization and PDF export.')
 sub('2.4 Exclusions')
 text(list(scope.values())[5])
 sub('2.5 Success criteria')
 text('A student can reach a report after an interview of more than three turns, identify one unsupported claim, complete the first evidence step and reopen the saved report without losing the note.')
 page();h(3);sub('3.1 Product perspective')
 text(list(scope.values())[2]);sub('3.2 Product functions')
 table('Stage','Student experience',[('Preparation','Preview a voice, choose a duration and select a microphone or keyboard.'),('Interview','Answer a single question, inspect prior exchanges and replay the coach.'),('Review','Read strengths, weaknesses and a practical experiment.'),('Follow-up','Record evidence in order and export a report before the next pitch.')])
 sub('3.3 User classes')
 table('User class','Responsibility',[('Student founder','Submits the venture idea and confirms evidence for each improvement.'),('Faculty reviewer','Reviews a report voluntarily shared by the student. No faculty login is assumed.'),('System operator','Maintains service credentials, database tables and the deployment.')])
 sub('3.4 Operating environment')
 text('A microphone-enabled browser communicates with a Next.js server through same-origin requests. Text entry does not require microphone permission. Inference and voice synthesis require access to MIET services.')
 sub('3.5 Assumptions and dependencies')
 text('The browser must retain its local data for history access. Service availability, recording quality and the accuracy of student-provided numbers affect the result. Evidence completion is self-reported.')
 page();h(4);sub('4.1 Interview controls and speech')
 req(fr.items());sub('4.2 Conversation state')
 text('The application progresses from setup to capture, transcription, inference and playback. Typed input bypasses transcription. A failed turn pauses the interview and preserves the response. Finishing moves the session into review.')
 sub('4.3 Example interaction')
 text('A student projects 20 paying restaurants from 100 visits. The coach asks how many have already paid. If the student reports that the trial has not begun, the next question should examine how the trial will measure repeat purchases.')
 page();sub('4.4 Feedback, transcript and action plan');req(report.items())
 sub('4.5 Session history and synchronization');req([('FR-15   Save',list(db.values())[0]),('FR-16   Sync',list(db.values())[5]),('FR-17   History',list(db.values())[6])])
 page();h(5);table('ID and category','Quality requirement',list(quality.items())[:5])
 h(6);sub('6.1 Hardware requirements')
 table('Item','Requirement',[('Client device','Laptop, desktop or phone running a modern browser. Local GPU inference is not required.'),('Audio','Microphone for spoken answers and speakers or headphones for playback.'),('Server','Node.js host with network access to MIET inference services and Neon PostgreSQL.')])
 sub('6.2 Software requirements')
 table('Component','Software',[('Interface','Next.js App Router, React, TypeScript and browser media APIs.'),('Orchestration','LangGraph for turn control and Zod for history validation.'),('Persistence','IndexedDB, sessionStorage, Prisma Client and Neon PostgreSQL.')])
 page();h(7);sub('7.1 System components')
 text('The client submits text or recorded speech. The Next.js server calls MIET services on NVIDIA DGX infrastructure and manages database access separately from question generation.')
 sub('7.2 Interview agent workflow')
 table('Processing stage','Behaviour',list(ai.items())[:5])
 sub('7.3 External interfaces')
 table('Interface','Request and response',[list(api.items())[i] for i in (0,1,2,4)])
 page();sub('7.4 Architecture and workflow diagrams');add(Diagram())
 text('A failed validation returns to generation once. At expiry or early completion, the review replaces the next question. History synchronization runs independently of playback.')
 def uc(i,title,pre,flow,post):
  sub('UC-%02d  '%i+title)
  table('Field','Specification',[('Actor','Student'),('Preconditions',pre),('Main flow',flow),('Postconditions',post)])
 page();h(8);text('The student initiates all six use cases. The application coordinates speech, model inference and storage on the student’s behalf.');add(Diagram(True))
 uc(1,'Set up an interview','Pitch Studio is open.','Select the duration and voice. Preview playback or mute the coach. Choose recording or text.','The timer starts when the student begins input.')
 uc(2,'Submit a pitch','The student has selected an input method.','Record or type the idea. Review the text in manual mode and submit. The server validates the pitch.','The first question appears or the submission remains available for retry.')
 page()
 uc(3,'Answer a follow-up','A question is available.','The student submits an answer. The agent validates a quotation and checks that the next question is distinct.','The transcript includes the completed exchange.')
 uc(4,'Request feedback','A pitch has been supplied.','Select Finish or wait for timeout. The application requests a review and assembles five tasks.','The report appears. If inference fails, a labelled local review is available.')
 uc(5,'Record evidence','The student has opened a report.','Check the first action, add a note and confirm its evidence. The next action unlocks.','The completed task and note are saved.')
 uc(6,'Reopen or export a report','A saved review exists.','Search History, select the pitch and choose Download PDF.','An A4 report contains feedback and notes without checkbox symbols.')
 page();h(9);sub('9.1 Data model and storage');table('Record','Data and constraints',list(db.items())[:5])
 sub('9.2 Input validation')
 table('Input','Validation rule',[('Pitch and answers','Non-empty text, up to 5,000 characters each.'),('Question','One question of up to 300 characters, distinct from previous questions.'),('Duration','15, 18 or 20 minutes. Remaining seconds must be within the selected duration.'),('Progress','Five task records with action and evidence states. Each note allows 500 characters.')])
 sub('9.3 Data ownership and removal')
 text(list(db.values())[-1]);text('The owner field is derived from a random browser key. It is not a verified college identity. A downloaded report remains under the student’s control after a session is deleted.')
 page();h(10);sub('10.1 Technical limitations')
 table('Constraint','Effect on the system',[('Speech quality',list(api.values())[3]),('Inference',list(ai.values())[5]),('Browser identity',list(quality.values())[4]),('Generated content',list(quality.values())[5]),('Connectivity','Without MIET access, new AI questions and remote voices are unavailable. Local reports and previously saved records remain accessible when the application is loaded.')])
 sub('10.2 Error handling')
 text(list(api.values())[5]);text('An interrupted interview may recover submitted answers without restoring a live recording. If playback fails, the student can read the question and type a response. Local storage may be unavailable in restricted browsing environments.')
 sub('10.3 Evaluation boundaries')
 text('The coach cannot verify customer contracts, sales records or actual willingness to pay. For example, a proposed 20% conversion rate remains an assumption until the student supplies results. A successful arithmetic check does not validate market demand.')
 page();h(11);sub('11.1 Evaluation configurations')
 table('Configuration','Purpose',[('Text only','Isolate model behaviour and test the timer without microphone access.'),('Voice enabled','Check transcription, question playback and microphone reopening.'),('Service interruption','Simulate failed inference, unavailable audio and offline storage sync.'),('Recovery','Reload the page, reopen a report and verify the saved state.')])
 sub('11.2 Acceptance criteria')
 def ac(start,groups):
  add(make_table([[pb('ID'),pb('Acceptance criterion'),pb('Method')]]+[[pb('AC-%02d'%i),pc(v),pc(["Functional","Timing","Model test","Recovery","Interface","Integration","API test","Usability","Calculation","Inspection"][i-1])] for i,(k,v) in enumerate(groups,start)],[53,318,95]))
 ac(1,list(tests.items())[:5])
 sub('11.3 Measurement protocol');text(list(quality.values())[0])
 page();sub('11.4 Additional acceptance criteria')
 ac(6,list(tests.items())[5:]+[('   Calculation','For 100 proposed visits at 20% conversion, identify 20 customers as a forecast. Do not report these as observed sales.'),('   PDF inspection','Confirm the document shows the action, expected evidence and the saved note. Verify that it contains no checkbox lines.')])
 sub('11.5 Recording the outcome')
 text('Record the browser, voice, model, test input, expected outcome and actual result. Capture timing and failure details without storing credentials. Performance targets must be measured before they are reported as achieved.')
 sub('11.6 Test data and expected results')
 table('Test case','Expected result',[('Acquisition cost','If 100 paid sign-ups cost INR 6,000, report INR 60 per new user. Do not divide by repeat bookings when estimating acquisition cost per user.'),('Unsupported claim','When a founder describes a target without observations, ask how the target will be tested. Do not infer that the target has been achieved.'),('Out-of-order task','With only the first action checked, keep the second action unavailable until the evidence for the first task is confirmed.'),('Recovery','Reopen a completed review from History. The saved note and checked steps must match the state before the page was closed.')])
 page()
 h(12);sub('12.1 Institutional deployment');text(list(quality.values())[6])
 sub('12.2 Interview quality')
 text('Evaluate topic coverage across complete interviews. Detect paraphrased questions and flag extended repetition so the interviewer can move from financial assumptions to customer demand, implementation and operational risks.')
 sub('12.3 Accessibility and reporting')
 text('Add searchable PDF text, keyboard navigation tests and comparisons between successive attempts. Any future PI360 integration would require a separate authorisation and data access specification.')
 sub('12.4 Planned evaluation')
 table('Area','Proposed evaluation',[('Question relevance','Have faculty independently judge whether each follow-up addresses a claim in the latest answer. Reconcile disagreements before calculating agreement rates.'),('Speech recognition','Compare transcripts against manually verified recordings. Track errors in currency, percentages and proper names separately.'),('Response time','Measure time from the end of speech to audible playback over repeated sessions. Report delays by voice and language.'),('Learning outcomes','Compare first and revised pitches using the same assessment criteria. Check whether claims that lacked evidence are now explicitly qualified or supported.')])
 sub('12.5 Scope of future releases')
 text('These extensions are proposals. The present release supports individual practice, student-managed evidence and a downloadable report. Students retain responsibility for checking their claims before presenting them to reviewers.')
 return story
build_story=body
DST_REV2=vg.DST_REV2
def render_pdf():
    # Pass 1: compute exact page numbers for TOC
    toc_map = {}
    buf1 = io.BytesIO()
    doc1 = TrackerDoc(
        buf1,
        toc_map,
        pagesize=letter,
        leftMargin=68,
        rightMargin=68,
        topMargin=56,
        bottomMargin=62,
    )
    doc1.build(build_story({}))

    # Pass 2: render body + TOC with exact page numbers
    buf2 = io.BytesIO()
    doc2 = TrackerDoc(
        buf2,
        {},
        pagesize=letter,
        leftMargin=68,
        rightMargin=68,
        topMargin=56,
        bottomMargin=62,
    )
    doc2.build(build_story(toc_map))

    # Prepare updated cover page from revision-1.3 preserving MIET logos/formatting
    cover = PdfReader(REV13).pages[0]
    d = cover.get_contents().get_data().splitlines(True)
    s = DecodedStreamObject()
    title_lines=[("ECHOSELF: VOICE-BASED ADAPTIVE AI",704),("STARTUP PITCH EVALUATION",670)]
    cover_bytes = b"".join(
        f"BT /b 19 Tf 0.05 g 1 0 0 1 {(612 - stringWidth(t, 'Times-Bold', 19)) / 2} {y} Tm ({t}) Tj ET\n".encode()
        for t, y in title_lines
    )
    s.set_data(cover_bytes + b"".join(d[4:]))
    cover[NameObject("/Contents")] = s

    DST_REV2.parent.mkdir(parents=True, exist_ok=True)
    writer = PdfWriter()
    writer.add_page(cover)
    writer.append(PdfReader(buf2))
    writer.add_metadata(
        {
            "/Title": "EchoSelf: Voice-Based Adaptive AI Startup Pitch Evaluation | SRS",
            "/Author": "Raghunandan Sharma (2023A7R020)",
        }
    )
    writer.write(str(DST_REV2))
    if len(writer.pages)==17: shutil.copy2(DST_REV2, DST_ROOT)
    print(f"Wrote {DST_REV2} and {DST_ROOT} ({len(writer.pages)} pages)")



render_pdf()

