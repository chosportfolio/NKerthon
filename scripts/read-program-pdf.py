"""Extract a school PDF in a temporary folder. No network or persistent PDF cache."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "chatbot"))
from kku_yoram import build_docs, pdf_pages

if __name__ == "__main__":
    data = sys.stdin.buffer.read(32 * 1024 * 1024 + 1)
    if not data.startswith(b"%PDF-") or len(data) > 32 * 1024 * 1024:
        raise ValueError("PDF 형식 또는 크기 확인 필요")
    with TemporaryDirectory() as temp:
        path = Path(temp) / "notice.pdf"
        path.write_bytes(data)
        if len(sys.argv) == 3:
            result = build_docs({"year": int(sys.argv[1]), "url": sys.argv[2]}, path)
        else:
            result = "\n".join(pdf_pages(path))[:50000]
        print(json.dumps(result, ensure_ascii=False))
