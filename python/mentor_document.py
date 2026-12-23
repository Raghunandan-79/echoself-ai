"""Read bounded, text-based student documents from stdin without saving uploads."""
import sys, json, io, zipfile, xml.etree.ElementTree as ET

def extract(data, kind):
    if kind == "pdf":
        from pypdf import PdfReader
        pdf = PdfReader(io.BytesIO(data))
        if pdf.is_encrypted:
            try:
                if pdf.decrypt("") == 0:
                    raise ValueError("PDF is password-protected.")
            except Exception as exc:
                raise ValueError("PDF is password-protected.") from exc
        if len(pdf.pages) > 100:
            raise ValueError("PDF exceeds 100 pages.")
        for page in pdf.pages:
            yield page.extract_text() or ""
    elif kind == "docx":
        with zipfile.ZipFile(io.BytesIO(data)) as doc:
            info = doc.getinfo("word/document.xml")
            if info.file_size > 5000000:
                raise ValueError("DOCX exceeds size limit.")
            xml = doc.read(info)
            if b"<!DOCTYPE" in xml or b"<!ENTITY" in xml:
                raise ValueError("Unsupported DOCX XML entity.")
            root = ET.fromstring(xml)
            text = "\n".join("".join(n.text or "" for n in p.iter() if n.tag.endswith("}t")) for p in root.iter() if p.tag.endswith("}p"))
            for i in range(0,len(text),3000):
                yield text[i:i+3000]
    else:
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = data.decode("latin-1", errors="replace")
        for i in range(0,len(text),3000):
            yield text[i:i+3000]

if __name__ == "__main__":
    try:
        pages = []
        total = 0
        for page in extract(sys.stdin.buffer.read(8000001), sys.argv[1]):
            clean = " ".join(page.split())
            total += len(clean)
            if total > 250000:
                raise ValueError("Document exceeds 250,000 characters.")
            pages.append(clean)
        print(json.dumps(pages,ensure_ascii=True))
    except Exception as exc:
        sys.stderr.write(str(exc) or "Extraction failed.")
        sys.exit(1)
