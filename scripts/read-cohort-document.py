"""Read public graduation documents from stdin, keeping HWP table boundaries."""
import json
import re
import struct
import sys
import zlib
from io import BytesIO
from zipfile import ZipFile

LIMIT = 16 * 1024 * 1024


def hwp(data):
    import olefile
    parts, cells = [], []
    with olefile.OleFileIO(BytesIO(data)) as doc:
        flags = struct.unpack_from("<I", doc.openstream("FileHeader").read(), 36)[0]
        if flags & 6:
            raise ValueError("protected HWP")
        sections = [d for d in doc.listdir() if d[0] == "BodyText" and re.fullmatch(r"Section\d+", d[1])]
        budget = LIMIT
        for name in sorted(sections, key=lambda d: int(d[1][7:])):
            stream = doc.openstream(name).read()
            if flags & 1:
                decoder = zlib.decompressobj(-15)
                stream = decoder.decompress(stream, budget + 1)
                if not decoder.eof:
                    raise ValueError("incomplete HWP")
            budget -= len(stream)
            if budget < 0:
                raise ValueError("HWP size")
            cell = None
            offset = 0
            while offset < len(stream):
                header = struct.unpack_from("<I", stream, offset)[0]
                offset += 4
                size = header >> 20
                if size == 4095:
                    size = struct.unpack_from("<I", stream, offset)[0]
                    offset += 4
                if offset + size > len(stream):
                    raise ValueError("invalid HWP record")
                block = stream[offset:offset + size]
                offset += size
                tag, depth = header & 1023, (header >> 10) & 1023
                if tag == 72:  # HWPTAG_LIST_HEADER, table cell address and spans
                    cell = None
                    if len(block) >= 16:
                        col, row, width, height = struct.unpack_from("<4H", block, 8)
                        if col < 64 and row < 4096 and 0 < width <= 64 and 0 < height <= 4096:
                            cell = [col, row, width, height, ""]
                            level = depth
                            cells.append(cell)
                elif tag == 67:  # HWPTAG_PARA_TEXT
                    text = block.decode("utf-16-le", "ignore")
                    text = re.sub(r"[\x01-\x09\x0b\x0c\x0e-\x17].{7}", "", text, flags=re.S)
                    text = re.sub(r"[\x00-\x1f\ue000-\uf8ff]", "", text).strip()
                    if text:
                        parts.append(text)
                        if cell is not None and depth > level:
                            cell[-1] += text
                        else:
                            cell = None
                if len(cells) > 12000 or len(parts) > 80000:
                    raise ValueError("HWP records")
    return "\n".join(parts), cells


def hwpx(data):
    from lxml import etree
    parts = []
    with ZipFile(BytesIO(data)) as doc:
        sections = [f for f in doc.infolist() if re.fullmatch(r"Contents/section\d+\.xml", f.filename)]
        if sum(f.file_size for f in sections) > LIMIT:
            raise ValueError("HWPX size")
        for f in sorted(sections, key=lambda entry: int(re.search(r"\d+",entry.filename)[0])):
            root = etree.fromstring(doc.read(f), parser=etree.XMLParser(resolve_entities=False, no_network=True))
            parts.extend(node.text for node in root.iter("{*}t") if node.text)
    return "\n".join(parts), []


def read(data):
    if len(data) > LIMIT:
        raise ValueError("file size")
    if data.startswith(b"\xd0\xcf\x11\xe0"):
        return hwp(data)
    if data.startswith(b"PK"):
        return hwpx(data)
    if data.startswith(b"%PDF-"):
        from pypdf import PdfReader
        pdf = PdfReader(BytesIO(data))
        if len(pdf.pages) > 150:
            raise ValueError("PDF pages")
        return "\n".join(page.extract_text() for page in pdf.pages), []
    raise ValueError("unsupported document")


if __name__ == "__main__":
    body, cells = read(sys.stdin.buffer.read(LIMIT + 1))
    if not body.strip() or len(body) > 300000:
        raise ValueError("document content")
    print(json.dumps({"body":body,"cells":cells},ensure_ascii=False))
