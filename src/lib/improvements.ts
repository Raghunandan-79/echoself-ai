import { reviewSections, type Review } from "./pitch";
import type { Progress } from "./pitch-history";

// Browser typography preserves Indic scripts even when offline.
export async function improvements(
  pitch: string,
  review: Review,
  progress: Progress[],
  source: string,
) {
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext("2d")!;
  const pages: Uint8Array[] = [];
  let y = 0;
  function finish() {
    ctx.fillStyle = "#536274";
    ctx.font = "23px Arial";
    ctx.fillText(
      "EchoSelf    /    Pitch Studio                                      " +
        new Date().toLocaleDateString() +
        "                                      " +
        (pages.length + 1),
      84,
      1695,
    );
    pages.push(
      Uint8Array.from(
        atob(canvas.toDataURL("image/jpeg", 0.94).split(",")[1]),
        (c) => c.charCodeAt(0),
      ),
    );
  }
  function page() {
    if (y) finish();
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 1240, 1754);
    ctx.fillStyle = "#19191e";
    ctx.fillRect(0, 0, 1240, 135);
    ctx.fillStyle = "#ff996f";
    ctx.font = "bold 36px Arial";
    ctx.fillText("Pitch improvements", 84, 83);
    ctx.fillStyle = "#fff";
    ctx.font = "25px Arial";
    ctx.fillText(
      progress.filter((p) => p.done).length +
        " / " +
        progress.length +
        " complete",
      948,
      80,
    );
    y = 205;
  }
  function block(text: string, title = false) {
    const font = title ? "bold 32px Arial" : "28px Arial";
    if (y > (title ? 1480 : 1600)) page();
    ctx.font = font;
    let line = "";
    function draw() {
      if (y > 1600) page();
      ctx.font = font;
      ctx.fillStyle = title ? "#a43a11" : "#252934";
      ctx.fillText(line, 84, y, 1070);
      y += 44;
      line = "";
    }
    for (const word of text.split(/\s+/)) {
      if (ctx.measureText(line + word).width > 1065 && line) draw();
      for (const ch of word) {
        if (ctx.measureText(line + ch).width > 1065) draw();
        line += ch;
      }
      line += " ";
    }
    if (line) draw();
    y += 16;
  }
  page();
  block(source, true);
  block(pitch.slice(0, 300) + (pitch.length > 300 ? "…" : ""));
  for (const [label, text] of reviewSections(review)) {
    block(label, true);
    block(text);
  }
  page();
  block("Before your next pitch", true);
  review.actions.forEach((a, i) => {
    if (y > 1360) page();
    const p = progress[i];
    block(i + 1 + ". " + a.task, true);
    block(
      ((p.work ?? p.done) ? "[x]" : "[ ]") +
        " Action completed     " +
        ((p.proof ?? p.done) ? "[x]" : "[ ]") +
        " Evidence collected",
    );
    block(a.evidence);
    if (p.note) block("Notes  •  " + p.note);
  });
  finish();
  const parts: BlobPart[] = [],
    offsets = [0];
  let size = 0;
  function add(v: string | Uint8Array) {
    const bytes = typeof v === "string" ? new TextEncoder().encode(v) : v;
    parts.push(bytes.slice().buffer);
    size += bytes.length;
  }
  function obj(value: string) {
    offsets.push(size);
    add(offsets.length - 1 + " 0 obj\n" + value + "\nendobj\n");
  }
  add("%PDF-1.4\n");
  obj("<< /Type /Catalog /Pages 2 0 R >>");
  obj(
    "<< /Type /Pages /Count " +
      pages.length +
      " /Kids [" +
      pages.map((_, i) => 3 + i * 3 + " 0 R").join(" ") +
      "] >>",
  );
  pages.forEach((jpg, i) => {
    const id = 3 + i * 3,
      ops = "q 595 0 0 842 0 0 cm /Image Do Q";
    obj(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Image " +
        (id + 2) +
        " 0 R >> >> /Contents " +
        (id + 1) +
        " 0 R >>",
    );
    obj("<< /Length " + ops.length + " >>\nstream\n" + ops + "\nendstream");
    offsets.push(size);
    add(
      id +
        2 +
        " 0 obj\n<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
        jpg.length +
        " >>\nstream\n",
    );
    add(jpg);
    add("\nendstream\nendobj\n");
  });
  const start = size;
  add(
    "xref\n0 " +
      offsets.length +
      "\n0000000000 65535 f \n" +
      offsets
        .slice(1)
        .map((x) => String(x).padStart(10, "0") + " 00000 n \n")
        .join("") +
      "trailer\n<< /Size " +
      offsets.length +
      " /Root 1 0 R >>\nstartxref\n" +
      start +
      "\n%%EOF",
  );
  const link = document.createElement("a");
  link.download = "Pitch-improvements.pdf";
  link.href = URL.createObjectURL(new Blob(parts, { type: "application/pdf" }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
