"""Read bounded, text-based student documents from stdin without saving uploads."""
import sys, json, io, zipfile, xml.etree.ElementTree as ET

def extract(data, kind):
    if kind == "pdf":
        from pypdf import PdfReader
        pdf = PdfReader(io.BytesIO(data))
        if pdf.is_encrypted or len(pdf.pages) > 80:
            raise ValueError()
        for page in pdf.pages:
            yield page.extract_text() or ""
    elif kind == "docx":
        with zipfile.ZipFile(io.BytesIO(data)) as doc:
            info = doc.getinfo("word/document.xml")
            if info.file_size > 5000000:
                raise ValueError()
            xml = doc.read(info)
            if b"<!DOCTYPE" in xml or b"<!ENTITY" in xml:
                raise ValueError()
            root = ET.fromstring(xml)
            text = "\n".join("".join(n.text or "" for n in p.iter() if n.tag.endswith("}t")) for p in root.iter() if p.tag.endswith("}p"))
            for i in range(0,len(text),3000):
                yield text[i:i+3000]
    else:
        text = data.decode("utf-8-sig")
        for i in range(0,len(text),3000):
            yield text[i:i+3000]

if __name__ == "__main__":
    pages = []
    total = 0
    for page in extract(sys.stdin.buffer.read(8000001), sys.argv[1]):
        clean = " ".join(page.split())
        total += len(clean)
        if total > 250000:
            raise ValueError()
        pages.append(clean)
    print(json.dumps(pages,ensure_ascii=True))
