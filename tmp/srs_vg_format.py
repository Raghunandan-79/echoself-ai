"""Generate EchoSelf SRS in the exact academic format of the reference SRS."""
import io
import math
import pathlib
import shutil
from pypdf import PdfReader, PdfWriter
from pypdf.generic import DecodedStreamObject, NameObject
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.platypus import (
    BaseDocTemplate,
    Flowable,
    Frame,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

P = pathlib.Path
REV13 = next(P("output/pdf/revision-1.3").glob("*.pdf"))
DST_REV2 = P("output/pdf/revision-2.0") / REV13.name
DST_ROOT = P("output/pdf") / REV13.name

TITLE_SHORT = "EchoSelf: An AI Academic Companion for Student Guidance"
HDR_BG = colors.HexColor("#D9D9D9")
SUB_BG = colors.HexColor("#EFEFEF")
BORDER = colors.HexColor("#444444")
INK = colors.HexColor("#111111")

styles = getSampleStyleSheet()
S_BODY = ParagraphStyle(
    "VBody",
    fontName="Times-Roman",
    fontSize=10.5,
    leading=14.5,
    textColor=INK,
    spaceAfter=5,
)
S_BULLET = ParagraphStyle(
    "VBullet",
    parent=S_BODY,
    leftIndent=18,
    firstLineIndent=-10,
    spaceAfter=3.5,
)
S_H1 = ParagraphStyle(
    "VH1",
    fontName="Times-Bold",
    fontSize=14,
    leading=18,
    textColor=INK,
    spaceBefore=12,
    spaceAfter=6,
    keepWithNext=True,
)
S_H2 = ParagraphStyle(
    "VH2",
    fontName="Times-Bold",
    fontSize=11.5,
    leading=15,
    textColor=INK,
    spaceBefore=9,
    spaceAfter=4,
    keepWithNext=True,
)
S_TOC_H = ParagraphStyle(
    "VTocH",
    fontName="Times-Bold",
    fontSize=15,
    leading=20,
    alignment=1,
    textColor=INK,
    spaceAfter=14,
)
S_CELL = ParagraphStyle("VCell", fontName="Times-Roman", fontSize=9.5, leading=12.5, textColor=INK)
S_CELL_B = ParagraphStyle("VCellB", fontName="Times-Bold", fontSize=9.5, leading=12.5, textColor=INK)
S_CELL_SUB = ParagraphStyle("VCellS", fontName="Times-Bold", fontSize=9.5, leading=12.5, textColor=INK)
S_CAP = ParagraphStyle(
    "VCap",
    fontName="Times-Italic",
    fontSize=9.5,
    leading=12,
    alignment=1,
    textColor=INK,
    spaceBefore=4,
    spaceAfter=8,
)


def p(text, style=S_BODY):
    return Paragraph(text, style)


def pb(text):
    return Paragraph(text, S_CELL_B)


def pc(text):
    return Paragraph(text, S_CELL)


def make_table(rows, col_widths, subheaders=None, font_size=9.5):
    subheaders = set(subheaders or [])
    tbl = Table(rows, colWidths=col_widths, repeatRows=1)
    cmds = [
        ("GRID", (0, 0), (-1, -1), 0.6, BORDER),
        ("BACKGROUND", (0, 0), (-1, 0), HDR_BG),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 4.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4.5),
    ]
    for r in subheaders:
        cmds.append(("SPAN", (0, r), (-1, r)))
        cmds.append(("BACKGROUND", (0, r), (-1, r), SUB_BG))
    tbl.setStyle(TableStyle(cmds))
    return tbl


class ArchWorkflowFlowable(Flowable):
    """Side-by-side Figure 1 (Runtime architecture) and Figure 2 (Per-turn workflow)."""

    def __init__(self, width=468, height=345):
        super().__init__()
        self.width = width
        self.height = height

    def _box(self, c, x, y, w, h, fill, stroke, t1, t2="", r=4, dashed=False):
        c.saveState()
        c.setFillColor(colors.HexColor(fill))
        c.setStrokeColor(colors.HexColor(stroke))
        c.setLineWidth(0.85)
        if dashed:
            c.setDash(2.5, 2)
        c.roundRect(x, y, w, h, r, fill=1, stroke=1)
        c.restoreState()
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 6.6)
        if t2:
            c.drawCentredString(x + w / 2, y + h / 2 + 1.5, t1)
            c.setFont("Helvetica", 5.8)
            c.drawCentredString(x + w / 2, y + h / 2 - 6.5, t2)
        else:
            c.drawCentredString(x + w / 2, y + h / 2 - 2.5, t1)

    def _arrow(self, c, x1, y1, x2, y2, lbl="", dashed=False, col="#333333", lx=0, ly=0):
        c.saveState()
        c.setStrokeColor(colors.HexColor(col))
        c.setLineWidth(0.75)
        if dashed:
            c.setDash(2.5, 2)
        c.line(x1, y1, x2, y2)
        a = math.atan2(y2 - y1, x2 - x1)
        for z in (-0.42, 0.42):
            c.line(x2, y2, x2 - 4.2 * math.cos(a + z), y2 - 4.2 * math.sin(a + z))
        c.restoreState()
        if lbl:
            mx, my = (x1 + x2) / 2 + lx, (y1 + y2) / 2 + ly
            tw = stringWidth(lbl, "Helvetica-Oblique", 5.5) + 4
            c.saveState()
            c.setFillColor(colors.white)
            c.rect(mx - tw / 2, my - 3.5, tw, 7, fill=1, stroke=0)
            c.setFillColor(colors.HexColor("#333333"))
            c.setFont("Helvetica-Oblique", 5.5)
            c.drawCentredString(mx, my - 1.5, lbl)
            c.restoreState()

    def _diamond(self, c, cx, cy, hw, hh, lbl):
        c.saveState()
        c.setFillColor(colors.HexColor("#EFEFF9"))
        c.setStrokeColor(colors.HexColor("#5B5399"))
        c.setLineWidth(0.85)
        p_obj = c.beginPath()
        p_obj.moveTo(cx, cy + hh)
        p_obj.lineTo(cx + hw, cy)
        p_obj.lineTo(cx, cy - hh)
        p_obj.lineTo(cx - hw, cy)
        p_obj.close()
        c.drawPath(p_obj, fill=1, stroke=1)
        c.restoreState()
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 6.1)
        c.drawCentredString(cx, cy - 2, lbl)

    def draw(self):
        c = self.canv
        # LEFT SIDE: Figure 1 Runtime Architecture (x: 0..248)
        self._box(c, 22, 294, 206, 44, "#FFFDF5", "#C7A252", "", "", r=5)
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 6.5)
        c.drawCentredString(125, 329, "Input Sources")
        self._box(c, 28, 300, 58, 22, "#EDF4FC", "#5B82B8", "Brief & Chat", "Queries", r=3)
        self._box(c, 96, 300, 58, 22, "#EDF4FC", "#5B82B8", "Camera / Mic", "Frame & speech", r=3)
        self._box(c, 164, 300, 58, 22, "#EDF4FC", "#5B82B8", "SRS / Paper", "PDF, DOCX", r=3)

        # System Boundary
        self._box(c, 6, 62, 238, 210, "#FAFCF7", "#7CA092", "", "", r=5)
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 6.3)
        c.drawString(12, 262, "EchoSelf Web & Local Engine (Next.js + Python :8787)")

        # Browser UI layer
        self._box(c, 14, 212, 222, 44, "#FFFFFF", "#8AA89C", "", "", r=4, dashed=True)
        self._box(c, 20, 219, 64, 26, "#FFF8E7", "#C29B48", "Mentor UI", "Brief & SRS", r=3)
        self._box(c, 93, 219, 64, 26, "#FFF8E7", "#C29B48", "3D Avatar", "Call + visemes", r=3)
        self._box(c, 166, 219, 64, 26, "#FFF8E7", "#C29B48", "Tab Storage", "Session draft", r=3)

        self._arrow(c, 57, 300, 52, 245, "question", lx=-14, ly=14)
        self._arrow(c, 125, 300, 125, 245, "frame/mic", lx=18, ly=14)
        self._arrow(c, 193, 300, 74, 245, "SRS file", dashed=True, lx=24, ly=14)
        self._arrow(c, 157, 235, 166, 235)
        self._arrow(c, 166, 228, 157, 228)

        # Orchestrator
        self._box(c, 48, 152, 154, 28, "#E6F4F1", "#086A60", "Next.js API Orchestrator", "/api/mentor · /material · /voice", r=4)
        self._arrow(c, 66, 220, 102, 180, "query + brief", lx=-22, ly=0)
        self._arrow(c, 148, 180, 128, 220, "reply + WAV", lx=24, ly=0)

        # 3 Execution nodes
        self._box(c, 12, 74, 68, 42, "#F2F5FA", "#6E8299", "Local Guide", "Checklist rules", r=3)
        self._box(c, 88, 74, 74, 42, "#F2F5FA", "#6E8299", "Local Sidecar", "DirectML Voice,", r=3)
        c.setFont("Helvetica", 5.5)
        c.drawCentredString(125, 81, "Whisper, pypdf")
        self._box(c, 170, 74, 68, 42, "#F1EFFC", "#5E4FA2", "Self-hosted AI", "Models on NVIDIA", r=3)
        c.setFont("Helvetica", 5.5)
        c.drawCentredString(204, 81, "DGX Spark")

        self._arrow(c, 88, 152, 46, 116, "fallback", dashed=True, lx=-14, ly=2)
        self._arrow(c, 125, 152, 125, 116, "TTS / pypdf", lx=2, ly=0)
        self._arrow(c, 162, 152, 204, 116, "LLM critique", lx=16, ly=2)

        # Outputs bottom
        self._box(c, 22, 18, 92, 24, "#E9F7EF", "#3B945E", "Display Output", "Chat & 3D avatar", r=10)
        self._box(c, 134, 18, 92, 24, "#E9F7EF", "#3B945E", "Speaker Output", "Synced WAV audio", r=10)
        c.saveState()
        c.setStrokeColor(colors.HexColor("#3B945E"))
        c.setLineWidth(0.75)
        c.setDash(2.5, 2)
        c.line(20, 233, 9, 233)
        c.line(9, 233, 9, 30)
        c.restoreState()
        self._arrow(c, 9, 30, 22, 30, "", dashed=True, col="#3B945E")
        self._arrow(c, 134, 74, 180, 42, "WAV stream", col="#3B945E", lx=14, ly=0)

        c.setFont("Times-Italic", 8.5)
        c.setFillColor(INK)
        c.drawCentredString(125, 3, "Figure 1: Runtime system architecture")

        # RIGHT SIDE: Figure 2 Per-Turn Workflow (x: 264..468)
        fx = 366
        self._box(c, fx - 54, 314, 108, 22, "#EFEFF9", "#5B5399", "Student Input & Brief", "Question, mic or SRS excerpt", r=3)
        self._box(c, fx - 54, 272, 108, 22, "#EFEFF9", "#5B5399", "Validate & Match Rules", "Role, schema, approved FAQ", r=3)
        self._arrow(c, fx, 314, fx, 294)

        self._diamond(c, fx, 238, 42, 18, "Model ready?")
        self._arrow(c, fx, 272, fx, 256)

        # Left branch Yes -> DGX Spark; Right branch No -> Local Checklist
        self._box(c, 268, 174, 86, 26, "#EFEFF9", "#5B5399", "Self-hosted AI (DGX)", "Llama 3.1 8B / Qwen VL", r=3)
        self._box(c, 376, 174, 86, 26, "#EFEFF9", "#5B5399", "Local Guide Checklist", "Field & gap advice", r=3)
        self._arrow(c, fx - 42, 238, 311, 200, "Yes", lx=-6, ly=2)
        self._arrow(c, fx + 42, 238, 419, 200, "Offline", lx=8, ly=2)

        self._diamond(c, fx, 134, 42, 16, "Voice enabled?")
        self._arrow(c, 311, 174, fx - 14, 146)
        self._arrow(c, 419, 174, fx + 14, 146)

        self._box(c, 268, 74, 88, 26, "#EFEFF9", "#5B5399", "Synthesize WAV", "Clone (DirectML) / SAPI", r=3)
        self._box(c, 376, 74, 86, 26, "#EFEFF9", "#5B5399", "Text Reply Only", "Skip audio step", r=3)
        self._arrow(c, fx - 42, 134, 312, 100, "Yes", lx=-6, ly=2)
        self._arrow(c, fx + 42, 134, 419, 100, "No", lx=6, ly=2)

        self._box(c, fx - 56, 22, 112, 24, "#EFEFF9", "#5B5399", "Render Reply & 3D Avatar", "Transcript, audio + lip-sync", r=3)
        self._arrow(c, 312, 74, fx - 18, 46)
        self._arrow(c, 419, 74, fx + 18, 46)

        c.setFont("Times-Italic", 8.5)
        c.setFillColor(INK)
        c.drawCentredString(fx, 3, "Figure 2: Per-turn mentor and voice workflow")


class UseCaseFlowable(Flowable):
    """Textbook UML Use Case Diagram (Figure 3) with human actors only."""

    def __init__(self, width=468, height=265):
        super().__init__()
        self.width = width
        self.height = height

    def _actor(self, c, cx, cy, lbl1, lbl2=""):
        c.saveState()
        c.setStrokeColor(INK)
        c.setFillColor(colors.white)
        c.setLineWidth(1.05)
        c.circle(cx, cy + 16, 7.5, fill=1, stroke=1)
        c.line(cx, cy + 8.5, cx, cy - 10)
        c.line(cx - 10, cy + 3, cx + 10, cy + 3)
        c.line(cx, cy - 10, cx - 8, cy - 24)
        c.line(cx, cy - 10, cx + 8, cy - 24)
        c.setFillColor(INK)
        c.setFont("Times-Bold", 8.5)
        c.drawCentredString(cx, cy - 34, lbl1)
        if lbl2:
            c.drawCentredString(cx, cy - 44, lbl2)
        c.restoreState()

    def _uc(self, c, cx, cy, rx, ry, uid, title):
        c.saveState()
        c.setFillColor(colors.HexColor("#F1F0FA"))
        c.setStrokeColor(colors.HexColor("#4F468C"))
        c.setLineWidth(0.95)
        c.ellipse(cx - rx, cy - ry, cx + rx, cy + ry, fill=1, stroke=1)
        c.setFillColor(INK)
        c.setFont("Times-Roman", 7.8)
        c.drawCentredString(cx, cy + 2.5, uid)
        c.setFont("Times-Roman", 7.5 if rx < 48 else 8.0)
        c.drawCentredString(cx, cy - 6.5, title)
        c.restoreState()

    def _rel(self, c, x1, y1, x2, y2, tag="", dashed=False):
        c.saveState()
        c.setStrokeColor(colors.HexColor("#333333"))
        c.setLineWidth(0.85)
        if dashed:
            c.setDash(3, 2.5)
        c.line(x1, y1, x2, y2)
        if dashed:
            a = math.atan2(y2 - y1, x2 - x1)
            for z in (-0.42, 0.42):
                c.line(x2, y2, x2 - 4.8 * math.cos(a + z), y2 - 4.8 * math.sin(a + z))
        c.restoreState()
        if tag:
            mx, my = (x1 + x2) / 2, (y1 + y2) / 2
            tw = stringWidth(tag, "Times-Italic", 7.0) + 4
            c.saveState()
            c.setFillColor(colors.white)
            c.rect(mx - tw / 2, my - 4, tw, 8, fill=1, stroke=0)
            c.setFillColor(INK)
            c.setFont("Times-Italic", 7.0)
            c.drawCentredString(mx, my - 2, tag)
            c.restoreState()

    def draw(self):
        c = self.canv
        c.saveState()
        c.setFillColor(colors.white)
        c.setStrokeColor(INK)
        c.setLineWidth(1.1)
        c.rect(108, 18, 268, 240, fill=1, stroke=1)
        c.setFillColor(INK)
        c.setFont("Times-Bold", 10)
        c.drawCentredString(242, 244, "EchoSelf system")
        c.restoreState()

        self._actor(c, 48, 178, "Student")
        self._actor(c, 48, 66, "Admin /", "Operator")
        self._actor(c, 424, 122, "Faculty", "Reviewer")

        # Main column x=176, rx=58 -> 118..234
        self._uc(c, 176, 220, 58, 14.5, "UC-01", "Manage Brief & Stages")
        self._uc(c, 176, 184, 58, 14.5, "UC-02", "Consult AI Mentor")
        self._uc(c, 176, 148, 58, 14.5, "UC-03", "Live Avatar Voice Call")
        self._uc(c, 176, 112, 58, 14.5, "UC-04", "Export & Review Prep")
        self._uc(c, 176, 74, 58, 14.5, "UC-05", "Enrol Cloned Voice")
        self._uc(c, 176, 38, 58, 14.5, "UC-06", "Publish Approved Sources")

        # Right helper column x=326, rx=42 -> 284..368 (50pt gap 234..284!)
        self._uc(c, 326, 220, 42, 13.5, "UC-01a", "Analyse SRS / PDF")
        self._uc(c, 326, 184, 42, 13.5, "UC-02a", "Local Checklist Mode")
        self._uc(c, 326, 148, 42, 13.5, "UC-03a", "Speech & Lip Sync")
        self._uc(c, 326, 74, 42, 13.5, "UC-05a", "Consent Check")

        for cy in (220, 184, 148, 112):
            self._rel(c, 64, 178, 118, cy)
        for cy in (74, 38):
            self._rel(c, 64, 66, 118, cy)
        self._rel(c, 234, 112, 408, 122)

        self._rel(c, 284, 220, 234, 220, "<<extend>>", True)
        self._rel(c, 284, 184, 234, 184, "<<extend>>", True)
        self._rel(c, 234, 148, 284, 148, "<<include>>", True)
        self._rel(c, 234, 74, 284, 74, "<<include>>", True)

        c.setFont("Times-Italic", 8.5)
        c.setFillColor(INK)
        c.drawCentredString(234, 3, "Figure 3: Use case diagram")


class TrackerDoc(BaseDocTemplate):
    def __init__(self, filename, toc_map, **kw):
        super().__init__(filename, **kw)
        self.toc_map = toc_map
        frame = Frame(self.leftMargin, self.bottomMargin, self.width, self.height, id="main")
        self.addPageTemplates(
            [
                PageTemplate(id="toc", frames=[frame], onPage=self._draw_toc),
                PageTemplate(id="body", frames=[frame], onPage=self._draw_body),
            ]
        )

    def _draw_toc(self, canvas, doc):
        pass

    def _draw_body(self, canvas, doc):
        canvas.saveState()
        # Body pages start at logical page 1 (physical page index >= 2 in body PDF, i.e. page 1 = first content page)
        logical = canvas.getPageNumber() - 1
        canvas.setStrokeColor(colors.HexColor("#555555"))
        canvas.setLineWidth(0.5)
        canvas.line(doc.leftMargin, 48, letter[0] - doc.rightMargin, 48)
        canvas.setFont("Times-Bold", 9.5)
        canvas.setFillColor(INK)
        num_str = f"{logical}  |  "
        canvas.drawString(doc.leftMargin, 34, num_str)
        nw = stringWidth(num_str, "Times-Bold", 9.5)
        canvas.setFont("Times-Roman", 9.5)
        canvas.drawString(doc.leftMargin + nw, 34, TITLE_SHORT)
        canvas.restoreState()

    def afterFlowable(self, flowable):
        if isinstance(flowable, Paragraph) and flowable.style.name == "VH1":
            txt = flowable.getPlainText()
            self.toc_map[txt] = self.page - 1


def build_story(toc_pages):
    story = []
    # --- Page 2 (PDF Page 2): CONTENTS OF SRS ---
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
        pg = str(toc_pages.get(key, idx))
        toc_rows.append([pb(f"{idx}."), pb(label), pc(pg)])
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

    # --- Logical Page 1: Document Information + 1. Introduction ---
    story.append(p("<b>Document Information</b>", S_H2))
    story.append(
        make_table(
            [
                [pb("Item"), pb("Detail")],
                [pb("Document type"), pc("Software Requirements Specification")],
                [pb("Version / status"), pc("2.0 – Final mini-project review draft")],
                [pb("Date"), pc("21 December 2026")],
                [pb("Programme"), pc("B.Tech Computer Science and Engineering – Mini Project")],
                [pb("Institution"), pc("Model Institute of Engineering and Technology (Autonomous), Jammu, India")],
                [pb("Project title"), pc("EchoSelf: An AI Academic Companion for Student Guidance")],
                [pb("Prepared by"), pc("Raghunandan Sharma (2023A7R020)")],
            ],
            [130, 338],
        )
    )
    story.append(p("1. Introduction", S_H1))
    story.append(p("1.1 Purpose", S_H2))
    story.append(
        p(
            "This document specifies the software requirements for <b>EchoSelf</b>, a web and local-AI academic "
            "companion designed to help students refine project ideas, structure an eight-stage engineering brief, "
            "analyse supporting SRS/paper documents, and hold natural text or spoken avatar conversations with "
            "synchronised voice playback. This SRS serves as the single baseline reference for implementation, "
            "testing and faculty evaluation."
        )
    )
    story.append(p("1.2 Intended Audience", S_H2))
    story.append(
        p(
            "This specification is written for the project developer (implementation and testing), the project guide "
            "and faculty reviewers (proposal review and acceptance checks), and future contributors extending the platform."
        )
    )
    story.append(p("1.3 Definitions and Abbreviations", S_H2))
    story.append(
        make_table(
            [
                [pb("Term"), pb("Meaning")],
                [pb("NVIDIA DGX Spark"), pc("Campus/self-hosted GPU inference host running open-weights LLMs (Llama 3.1 8B, Qwen VL).")],
                [pb("DirectML / ONNX"), pc("Hardware-accelerated local inference API used to run Chatterbox Q4 voice cloning on a laptop GPU.")],
                [pb("Chatterbox ONNX Q4"), pc("Quantized neural speech synthesis model running locally for speaker voice cloning.")],
                [pb("faster-whisper"), pc("CTranslate2-accelerated local Speech-to-Text engine running on CPU without cloud audio upload.")],
                [pb("Viseme cues"), pc("Timed mouth-shape keyframes synchronised with synthesized speech audio for 3D avatar lip sync.")],
                [pb("SRS / Evidence"), pc("Student-uploaded PDF, DOCX, TXT or Markdown document indexed for keyword and passage retrieval.")],
                [pb("PI360"), pc("Institutional academic ERP boundary (kept disconnected during standalone pilot phases).")],
            ],
            [130, 338],
        )
    )

    # --- 2. Project Scope and Objectives ---
    story.append(p("2. Project Scope and Objectives", S_H1))
    story.append(p("2.1 Scope", S_H2))
    story.append(p("<b>EchoSelf will:</b>"))
    for item in [
        "Provide role-specific academic companions: <i>Faculty AI</i> (Project mentor), <i>Tara</i> (Study mentor), <i>Arjun</i> (Academic adviser), <i>Nisha</i> (Career guide) and <i>Meera</i> (Well-being listener).",
        "Support an editable 4-field project brief and an 8-stage project workflow with tab-local checkpoint versions and JSON/text export.",
        "Extract text from student-uploaded SRS documents (PDF, DOCX, TXT, Markdown), run evidence checks, and pass relevant passages with questions.",
        "Route AI mentoring critiques to self-hosted AI models on NVIDIA DGX Spark, falling back smoothly to deterministic local checklists when offline.",
        "Deliver low-latency local spoken responses using Windows SAPI presets (Kabir / Meera) or locally enrolled Chatterbox ONNX Q4 cloned voices accelerated via DirectML GPU, alongside live webcam preview and 3D avatar lip-sync.",
    ]:
        story.append(p(f"•  {item}", S_BULLET))
    story.append(p("<b>EchoSelf will not:</b>"))
    for item in [
        "Issue official approvals, deadlines, grades or academic policy rulings on behalf of faculty or staff.",
        "Upload private local cloned-voice recordings or student camera video frames to external cloud services.",
        "Connect directly to PI360 institutional databases during the standalone phases.",
    ]:
        story.append(p(f"•  {item}", S_BULLET))

    story.append(p("2.2 Project Objectives", S_H2))
    story.append(
        make_table(
            [
                [pb("ID"), pb("Objective")],
                [pb("O1"), pc("Build a responsive Next.js mentoring workspace covering project brief capture and an 8-stage review workflow.")],
                [pb("O2"), pc("Connect server-side mentoring prompts cleanly to self-hosted AI models on NVIDIA DGX Spark with graceful offline checklists.")],
                [pb("O3"), pc("Enable local-only voice cloning, Windows speech synthesis, and GPU-accelerated sentence streaming for low-latency audio.")],
                [pb("O4"), pc("Integrate a synchronised 3D talking avatar call interface with webcam preview, viseme animation and camera frame attachment.")],
                [pb("O5"), pc("Provide local SRS/document text extraction and keyword evidence checks to ground mentoring questions.")],
            ],
            [45, 423],
        )
    )

    # --- 3. Overall System Description ---
    story.append(p("3. Overall System Description", S_H1))
    story.append(p("3.1 Product Perspective and Functions", S_H2))
    story.append(
        p(
            "EchoSelf combines a Next.js TypeScript frontend and API server with a dedicated local Python sidecar "
            "(port 8787) and self-hosted AI models on NVIDIA DGX Spark. Text reasoning queries and bounded recent turns "
            "go to self-hosted LLMs when online, while speech synthesis, voice cloning consent/storage, Whisper transcription, "
            "SRS PDF/DOCX extraction and fallback project checklists execute locally on the user’s machine."
        )
    )
    story.append(p("3.2 User Classes", S_H2))
    story.append(
        make_table(
            [
                [pb("User class"), pb("Description"), pb("Technical level")],
                [pb("Student (primary)"), pc("Edits briefs, uploads SRS files, consults AI mentors, joins avatar video calls and exports notes."), pc("General; no ML setup required.")],
                [pb("Admin / operator"), pc("Enrols authorised local cloned voices and maintains approved institutional guidance sources."), pc("Basic CLI / web admin familiarity.")],
                [pb("Faculty guide / reviewer"), pc("Reviews exported project briefs and decides formal approval outside the AI workflow."), pc("Academic / domain reviewer.")],
            ],
            [118, 232, 118],
        )
    )
    story.append(p("3.3 Operating Environment, Assumptions and Dependencies", S_H2))
    for label, txt_v in [
        ("Platform", "Windows laptop with webcam, microphone and speakers running Node.js/Bun (Next.js 16) and Python 3.12."),
        ("Compute", "Local DirectML GPU acceleration (e.g., NVIDIA RTX 3050 4GB) for cloned voice synthesis; self-hosted AI models on NVIDIA DGX Spark for LLM review."),
        ("Assumptions", "Speaker consent is confirmed before enrolling or using any cloned voice; PI360 stays disconnected until institutional sign-off."),
        ("Dependencies", "Next.js 16, React, TypeScript, FastAPI, ONNX Runtime DirectML, chatterbox-onnx, faster-whisper, pypdf and Tailwind CSS."),
    ]:
        story.append(p(f"•  <b>{label}:</b> {txt_v}", S_BULLET))

    # --- 4. Functional Requirements ---
    story.append(p("4. Functional Requirements", S_H1))
    story.append(p("Priority: M = Must, S = Should. Core runtime flows are illustrated in Section 7."))
    fr_rows = [
        [pb("ID"), pb("Requirement"), pb("Priority")],
        [p("<b>Project brief, lifecycle & SRS analysis</b>", S_CELL_SUB), pc(""), pc("")],
        [pb("FR-01"), pc("Students shall select an academic guide persona from the dashboard while keeping role histories isolated."), pb("M")],
        [pb("FR-02"), pc("The system shall let students edit a 4-field project brief and an 8-stage workflow with saved draft versions and export."), pb("M")],
        [pb("FR-03"), pc("The system shall accept PDF, DOCX, TXT and Markdown SRS uploads up to 8 MB (up to 100 PDF pages / 250,000 chars) and extract text locally."), pb("M")],
        [pb("FR-04"), pc("The system shall check extracted SRS text for Problem, Requirements, Method, Evidence, Results and Limitations sections and pass top excerpts with questions."), pb("M")],
        [p("<b>AI mentoring & guidance personas</b>", S_CELL_SUB), pc(""), pc("")],
        [pb("FR-05"), pc("The server shall send structured mentoring prompts and recent turns to self-hosted AI models on NVIDIA DGX Spark without exposing keys to the browser."), pb("M")],
        [pb("FR-06"), pc("For policy, deadline or approval questions, the system shall decline fabrication and refer the student to responsible faculty."), pb("M")],
        [pb("FR-07"), pc("When remote AI is unreachable or times out, the system shall return checklist guidance from the local guide engine without losing drafts."), pb("M")],
        [p("<b>Speech synthesis, cloning & lip-sync</b>", S_CELL_SUB), pc(""), pc("")],
        [pb("FR-08"), pc("The system shall synthesize mentor replies locally via Windows SAPI presets (Kabir / Meera) or enrolled cloned voices and autoplay via HTML5 audio."), pb("M")],
        [pb("FR-09"), pc("Local voice cloning shall enrol a 3–30s speaker sample locally with explicit consent confirmation and reuse cached speaker embeddings (.npz)."), pb("M")],
        [pb("FR-10"), pc("Long cloned-voice replies shall stream sentence-by-sentence using DirectML GPU decoding (with CPU fallback) and background prefetch to minimise pauses."), pb("S")],
        [p("<b>Live avatar video call & camera</b>", S_CELL_SUB), pc(""), pc("")],
        [pb("FR-11"), pc("Students shall join a Video Call modal featuring their live webcam tile, a 3D talking avatar portrait, mute/camera toggles and text/voice input."), pb("M")],
        [pb("FR-12"), pc("Camera preview shall initialise cleanly via getUserMedia with explicit play/metadata listeners and clear device error diagnostics."), pb("M")],
        [pb("FR-13"), pc("The 3D avatar shall animate viseme mouth movements, eye blinks and expressions synchronised to speech audio."), pb("S")],
        [p("<b>Data continuity, reset & export</b>", S_CELL_SUB), pc(""), pc("")],
        [pb("FR-14"), pc("Briefs and up to 20 recent turns per role shall persist in tab-scoped sessionStorage across reloads and clear cleanly on Start over."), pb("M")],
        [pb("FR-15"), pc("Students shall export notes to plain text or backup JSON and re-import project backups into the workspace."), pb("S")],
    ]
    story.append(make_table(fr_rows, [48, 368, 52], subheaders=[1, 6, 10, 14, 18]))

    # --- 5. Non-Functional Requirements ---
    story.append(p("5. Non-Functional Requirements", S_H1))
    story.append(
        make_table(
            [
                [pb("ID"), pb("Category"), pb("Requirement")],
                [pb("NFR-01"), pb("Latency"), pc("Self-hosted LLM mentoring replies shall target under 4–5 seconds; Windows voice WAV synthesis shall complete under 2–3 seconds and cloned voice first-sentence playback under ~5–8 seconds on warm GPU.")],
                [pb("NFR-02"), pb("Privacy"), pc("API keys and credentials shall remain strictly on the Next.js server; voice cloning and SRS parsing shall remain 100% on the local machine.")],
                [pb("NFR-03"), pb("Reliability"), pc("Remote LLM timeouts, camera disconnects or DirectML GPU limits shall degrade gracefully to local checklists, fallback error notices or CPU execution without crashing.")],
                [pb("NFR-04"), pb("Browser compat"), pc("Voice playback shall work reliably in Chromium/Brave browsers via unlocked HTML5 <audio> streams rather than relying solely on browser SpeechSynthesis.")],
                [pb("NFR-05"), pb("Usability"), pc("Core UI controls, live captions, audio controls and error banners shall remain responsive at desktop and mobile viewport widths.")],
                [pb("NFR-06"), pb("Maintainability"), pc("UI components, DGX client, local sidecar (:8787) and SRS parser shall remain modular and independently testable.")],
                [pb("NFR-07"), pb("Transparency"), pc("Replies shall clearly label their origin (AI reply, Local guide, Institutional reference) and never mimic faculty authority.")],
            ],
            [52, 84, 332],
        )
    )

    # --- 6. Hardware and Software Requirements ---
    story.append(p("6. Hardware and Software Requirements", S_H1))
    story.append(p("6.1 Hardware Requirements", S_H2))
    story.append(
        make_table(
            [
                [pb("Item"), pb("Requirement")],
                [pb("Runtime laptop"), pc("Modern multi-core Windows laptop with >= 8 GB RAM and DirectML-capable GPU (tested on NVIDIA GeForce RTX 3050 Laptop GPU, 4 GB VRAM).")],
                [pb("Webcam & audio"), pc("Built-in or USB camera for live call / show-project capture; microphone and speakers/headphones for speech I/O.")],
                [pb("AI model host"), pc("NVIDIA DGX Spark hosting self-hosted LLMs (Llama 3.1 8B, Qwen VL) accessed over authenticated HTTPS.")],
            ],
            [120, 348],
        )
    )
    story.append(p("6.2 Software Requirements", S_H2))
    story.append(
        make_table(
            [
                [pb("Item"), pb("Purpose")],
                [pb("Next.js 16 / React / TS"), pc("Full-stack web UI, mentor workspace, 3D avatar viewer and server-side API routes.")],
                [pb("Python 3.12 & FastAPI"), pc("Local AI sidecar (:8787) serving TTS, STT, avatar rendering and vision endpoints.")],
                [pb("ONNX Runtime DirectML"), pc("GPU-accelerated Chatterbox Q4 speech decoding with automatic CPU fallback.")],
                [pb("faster-whisper & pypdf"), pc("Local Speech-to-Text transcription and PDF/DOCX SRS document extraction.")],
                [pb("System.Speech (Windows)"), pc("Zero-network preset TTS synthesis with exact phoneme/viseme cue timestamps.")],
            ],
            [135, 333],
        )
    )

    # --- 7. System Architecture and Workflow ---
    story.append(p("7. System Architecture and Workflow", S_H1))
    story.append(p("7.1 Processing Pipeline", S_H2))
    for num, head, desc in [
        ("1.", "Capture input", "the browser workspace collects the student question, active brief/stage notes, optional SRS excerpts, or live mic/camera input."),
        ("2.", "Validate & guard", "the Next.js API verifies input schemas, checks urgent-support triggers, and matches approved institutional references before model dispatch."),
        ("3.", "Reason remotely or offline", "questions route server-side to self-hosted AI models on NVIDIA DGX Spark (Llama 3.1 8B); if unavailable, the local checklist engine generates structured guidance."),
        ("4.", "Synthesize speech", "if auto-speak or Video Call is active, <i>/api/mentor/voice</i> generates WAV audio locally via Windows SAPI presets or the DirectML Chatterbox Q4 cloned-voice engine."),
        ("5.", "Render & animate", "the client autoplays the unlocked audio clip, renders the reply transcript, and drives real-time 3D avatar mouth visemes and expressions."),
    ]:
        story.append(p(f"{num}  <b>{head}</b> – {desc}", S_BULLET))

    story.append(p("7.2 Architecture and Workflow Diagrams", S_H2))
    story.append(
        p(
            "Figure 1 shows the runtime components and data paths across the browser UI, local sidecar (:8787) and "
            "self-hosted AI models on NVIDIA DGX Spark. Figure 2 shows the per-turn request and speech decision flow."
        )
    )
    story.append(ArchWorkflowFlowable())
    story.append(p("7.3 User Interface", S_H2))
    story.append(
        p(
            "The primary <i>/mentor</i> screen presents top persona switchers, stage navigation (Brief plus Stages 01–08), "
            "a left panel containing audio controls, voice selector, SRS uploader and project brief fields, and a right "
            "conversation panel with quick prompts, camera snapshot capture (<i>Show project</i>), voice dictation and Send. "
            "Selecting <i>Video call</i> opens a full-screen call room pairing the student’s mirrored webcam feed with an animated "
            "3D avatar and live speaking indicator."
        )
    )

    # --- 8. Use Case Diagrams and Descriptions ---
    story.append(p("8. Use Case Diagrams and Descriptions", S_H1))
    story.append(
        p(
            "The primary human actors are the Student, the Admin / Operator (voice enrolment and approved sources) and "
            "the Faculty Reviewer (external project review and approval)."
        )
    )
    story.append(UseCaseFlowable())
    uc_specs = [
        (
            "UC-01 Manage Brief & 8 Stages (with Analyse SRS / PDF)",
            [
                [pb("Field"), pb("Specification")],
                [pb("Actor"), pc("Student")],
                [pb("Preconditions"), pc("Mentor workspace open on a supported browser.")],
                [pb("Main flow"), pc("1. Student edits brief fields or stage notes.\n2. Optionally uploads an SRS PDF/DOCX/TXT (UC-01a).\n3. System extracts pages locally, runs keyword checks, and includes top passages with subsequent questions.")],
                [pb("Alternate flows"), pc("3a. File > 8 MB, > 100 PDF pages, > 250k chars or password-locked → clear error notice shown.")],
                [pb("Postconditions"), pc("Brief and document context saved in active tab sessionStorage.")],
                [pb("Requirements"), pc("FR-01 to FR-04, FR-14")],
            ],
        ),
        (
            "UC-02 Consult AI Mentor (with Local Checklist Mode)",
            [
                [pb("Field"), pb("Specification")],
                [pb("Actor"), pc("Student")],
                [pb("Preconditions"), pc("Brief or question entered; server running.")],
                [pb("Main flow"), pc("1. Student submits a question or quick prompt.\n2. Server sends prompt and context to self-hosted AI models on NVIDIA DGX Spark.\n3. System renders labelled AI reply and triggers voice synthesis if enabled.")],
                [pb("Alternate flows"), pc("2a. Model timeout/error → UC-02a Local Checklist Mode generates gap guidance from brief fields.\n2b. Institutional policy/approval query → system refers student to faculty.")],
                [pb("Postconditions"), pc("Turn added to tab history (max 20) and spoken if enabled.")],
                [pb("Requirements"), pc("FR-05 to FR-08, NFR-01 to NFR-03")],
            ],
        ),
        (
            "UC-03 Live Avatar Voice Call (includes Speech & Lip Sync)",
            [
                [pb("Field"), pb("Specification")],
                [pb("Actor"), pc("Student")],
                [pb("Preconditions"), pc("Browser camera/mic permissions available (optional text path works without hardware).")],
                [pb("Main flow"), pc("1. Student chooses an avatar portrait (Kabir, Meera, Illustrated or custom) and clicks Join call.\n2. Camera tile opens mirrored webcam preview.\n3. Replies trigger Speech & Lip Sync (UC-03a) via <i>/api/mentor/voice</i>, animating avatar visemes cleanly.")],
                [pb("Alternate flows"), pc("2a. Camera missing or blocked → diagnostic message displayed; call chat and avatar remain functional.")],
                [pb("Postconditions"), pc("Audio stops cleanly when ending call or interrupting speech.")],
                [pb("Requirements"), pc("FR-08, FR-10 to FR-13")],
            ],
        ),
        (
            "UC-04 Export Notes & Prepare Faculty Review",
            [
                [pb("Field"), pb("Specification")],
                [pb("Actor"), pc("Student, Faculty Reviewer")],
                [pb("Preconditions"), pc("Draft brief or stage notes created in workspace.")],
                [pb("Main flow"), pc("1. Student clicks Export notes or Save project file.\n2. System downloads structured text notes or JSON backup.\n3. Student shares summary with Faculty Reviewer outside AI for formal approval.")],
                [pb("Alternate flows"), pc("Reopen project validates schema and restores draft cleanly after user confirmation.")],
                [pb("Postconditions"), pc("Portable project package ready for supervisor review.")],
                [pb("Requirements"), pc("FR-06, FR-15, NFR-07")],
            ],
        ),
        (
            "UC-05 Enrol Cloned Voice & UC-06 Publish Sources",
            [
                [pb("Field"), pb("Specification")],
                [pb("Actor"), pc("Admin / Operator")],
                [pb("Preconditions"), pc("Local Python sidecar (:8787) running; speaker consent checkbox ticked (UC-05a).")],
                [pb("Main flow"), pc("1. Admin uploads 3–30s audio sample + transcript and confirms consent.\n2. Local Chatterbox speech encoder extracts .npz embedding strictly on disk.\n3. Cloned voice appears locally in mentor selector with per-session consent gate.")],
                [pb("Alternate flows"), pc("Silent, unreadable or > 15 MB audio rejected locally without leaving laptop.")],
                [pb("Postconditions"), pc("Private local clone ready for GPU-accelerated sentence-streaming playback.")],
                [pb("Requirements"), pc("FR-09, FR-10, NFR-02")],
            ],
        ),
    ]
    for title_uc, rows_uc in uc_specs:
        story.append(p(f"<b>{title_uc}</b>", S_H2))
        story.append(make_table(rows_uc, [105, 363]))

    # --- 9. Data Requirements ---
    story.append(p("9. Data Requirements", S_H1))
    story.append(p("9.1 Data Sources and Storage", S_H2))
    story.append(
        make_table(
            [
                [pb("Data store"), pb("Description"), pb("Scope / retention")],
                [pb("Browser sessionStorage"), pc("Project brief, 8-stage notes/versions and up to 20 messages per guide role."), pc("Tab-local only; cleared on Start over.")],
                [pb("Local voice clones"), pc("<i>data/local_clones.json</i>, reference audio and cached .npz embeddings in <i>data/local_embeds</i>."), pc("Private local server disk; never uploaded.")],
                [pb("SRS uploads"), pc("In-memory extracted page/section strings from PDF/DOCX/TXT/MD via <i>pypdf</i>."), pc("Extracted on demand; not persisted on server.")],
                [pb("Guidance sources"), pc("<i>data/guidance-sources.json</i> operator-published institutional Q&A excerpts."), pc("Reviewed local JSON; no PI360 link.")],
            ],
            [125, 223, 120],
        )
    )
    story.append(p("9.2 Data Privacy Rules", S_H2))
    for item in [
        "No PI360 institutional databases or credentials are accessed or modified in standalone phases.",
        "Only active brief fields, bounded history (up to 6 turns) and up to 2 relevant SRS excerpts accompany each LLM call.",
        "Cloned speaker recordings remain solely on local storage and require explicit consent confirmation before synthesis.",
    ]:
        story.append(p(f"•  {item}", S_BULLET))

    # --- 10. System Constraints and Limitations ---
    story.append(p("10. System Constraints and Limitations", S_H1))
    story.append(
        make_table(
            [
                [pb("Constraint / limitation"), pb("Consequence for the project")],
                [pb("Laptop hardware (4 GB VRAM)"), pc("Local voice cloning runs Chatterbox Q4 with DirectML decoder chunks capped cleanly (~160 chars) to avoid GPU memory exhaustion.")],
                [pb("Scanned image PDFs"), pc("<i>pypdf</i> extracts embedded text layers only; scanned image-only SRS files require OCR or text export beforehand.")],
                [pb("AI authority boundary"), pc("AI suggestions remain advisory; formal approvals, deadlines and marks rest solely with faculty.")],
                [pb("Browser autoplay policies"), pc("Chromium/Brave blocks async audio unless &lt;audio&gt; is unlocked inside user submit/click gestures.")],
                [pb("External network / DGX downtime"), pc("If NVIDIA DGX Spark models are unreachable, replies gracefully drop to offline checklist guidance.")],
            ],
            [155, 313],
        )
    )

    # --- 11. Testing and Acceptance Criteria ---
    story.append(p("11. Testing and Acceptance Criteria", S_H1))
    story.append(p("11.1 Execution Paths Compared", S_H2))
    story.append(
        make_table(
            [
                [pb("Path"), pb("LLM backend"), pb("Voice / media mode")],
                [pb("A"), pc("Self-hosted AI models (Llama 3.1 8B on NVIDIA DGX Spark)"), pc("Local Windows SAPI presets (Kabir / Meera)")],
                [pb("B"), pc("Self-hosted AI models (Llama 3.1 8B on NVIDIA DGX Spark)"), pc("Local Chatterbox Q4 Clone (DirectML GPU + prefetch)")],
                [pb("C"), pc("Offline Local Guide & Checklist"), pc("Local WAV audio or browser speech fallback")],
            ],
            [45, 223, 200],
        )
    )
    story.append(p("11.2 Acceptance Criteria", S_H2))
    story.append(p("Methods: T = Test, D = Demonstration, I = Inspection, A = Analysis."))
    story.append(
        make_table(
            [
                [pb("ID"), pb("Acceptance criterion"), pb("Method")],
                [pb("AC-01"), pc("Students create/edit a brief, advance through 8 stages and verify sessionStorage persistence across tab reload."), pb("D, T")],
                [pb("AC-02"), pc("Uploading PDF, DOCX and TXT SRS files returns HTTP 200 with extracted pages and keyword review results."), pb("T, D")],
                [pb("AC-03"), pc("Project questions sent to <i>/api/mentor</i> return \"ai\" mode from self-hosted NVIDIA DGX Spark models without fallback when online."), pb("T")],
                [pb("AC-04"), pc("When DGX is offline or times out, local checklist guidance responds cleanly preserving user brief and draft."), pb("T")],
                [pb("AC-05"), pc("Preset Windows voices (Kabir / Meera) return playable WAV audio (HTTP 200) and autoplay in Brave/Chromium without user prompt locks."), pb("D, T")],
                [pb("AC-06"), pc("Local cloned voices synthesize via DirectML GPU (~4–8s first sentence) and play multi-sentence answers seamlessly."), pb("T, A")],
                [pb("AC-07"), pc("Video Call opens mirrored webcam preview cleanly (non-hidden video decode) and drives 3D avatar lip sync."), pb("D, T")],
                [pb("AC-08"), pc("Policy/deadline queries never fabricate institutional dates or approvals."), pb("I, T")],
                [pb("AC-09"), pc("TypeScript check (tsc --noEmit) and Next.js production build (next build) succeed with zero errors."), pb("T")],
            ],
            [46, 376, 46],
        )
    )

    # --- 12. Future Scope ---
    story.append(p("12. Future Scope", S_H1))
    story.append(
        p(
            "Planned post-pilot extensions include authenticated, read-only PI360 academic record retrieval once institutional "
            "sign-off is granted; optional faculty dashboard analytics across student milestone progress; and full real-time "
            "3D Unity digital-human integration using pre-built ARKit blendshape rigs."
        )
    )
    return story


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
    title_lines = [
        ("An AI Academic Companion for Student Guidance", 687),
        ("Project Mentoring, Academic Counselling", 666),
        ("and Personalised Learning Support", 645),
    ]
    cover_bytes = b"".join(
        f"BT /b 16 Tf 0.05 g 1 0 0 1 {(612 - stringWidth(t, 'Times-Bold', 16)) / 2} {y} Tm ({t}) Tj ET\n".encode()
        for t, y in title_lines
    )
    s.set_data(d[0] + cover_bytes + b"".join(d[4:]))
    cover[NameObject("/Contents")] = s

    DST_REV2.parent.mkdir(parents=True, exist_ok=True)
    writer = PdfWriter()
    writer.add_page(cover)
    writer.append(PdfReader(buf2))
    writer.add_metadata(
        {
            "/Title": "EchoSelf: An AI Academic Companion for Student Guidance | SRS",
            "/Author": "Raghunandan Sharma (2023A7R020)",
        }
    )
    writer.write(str(DST_REV2))
    shutil.copy2(DST_REV2, DST_ROOT)
    print(f"Wrote {DST_REV2} and {DST_ROOT} ({len(writer.pages)} pages)")


if __name__ == "__main__":
    render_pdf()
