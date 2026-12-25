"""Read a bounded public image or scanned PDF in the GitHub runner. No network."""
from io import BytesIO
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import warnings

from PIL import Image, ImageOps

LIMIT = 16 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 16000000
warnings.simplefilter("error", Image.DecompressionBombWarning)


def inspect_image(data):
    with Image.open(BytesIO(data), formats=["PNG", "JPEG", "WEBP", "PPM"]) as source:
        if getattr(source, "n_frames", 1) != 1:
            raise ValueError("animated document")
        image = ImageOps.exif_transpose(source).convert("L")
        image.thumbnail((2600, 3400))
        if image.width < 1250 and image.height < 1700:
            image = image.resize((image.width * 2, image.height * 2))
        image = ImageOps.autocontrast(image)
        buf = BytesIO()
        image.save(buf, "PNG")
        return buf.getvalue()


def recognize(data, layout):
    result = subprocess.run(
        ["tesseract", "stdin", "stdout", "-l", "kor+eng", "--psm", layout],
        input=data, capture_output=True, check=True, timeout=16,
        env={**os.environ, "OMP_THREAD_LIMIT": "1"},
    )
    text = result.stdout.decode("utf-8").strip()
    if not text or len(text) > 30000:
        raise ValueError("OCR length")
    return text


def process(raw):
    if len(raw) > LIMIT:
        raise ValueError("input size")
    if raw.startswith(b"%PDF-"):
        from pypdf import PdfReader
        doc = PdfReader(BytesIO(raw))
        if doc.is_encrypted or not 1 <= len(doc.pages) <= 8:
            raise ValueError("unreadable PDF")
        with TemporaryDirectory() as folder:
            target = Path(folder) / "p"
            subprocess.run(
                ["pdftoppm", "-gray", "-scale-to", "2250", "-f", "1", "-l", "8", "-", str(target)],
                input=raw, capture_output=True, check=True, timeout=22,
            )
            pages = sorted(Path(folder).glob("p-*.pgm"))
            if len(pages) != len(doc.pages):
                raise ValueError("missing PDF page")
            for page in pages:
                yield inspect_image(page.read_bytes())
    else:
        yield inspect_image(raw)


if __name__ == "__main__":
    texts = [[], []]
    for page in process(sys.stdin.buffer.read(LIMIT + 1)):
        # Compare a uniform text block with a variable-size column. Sparse
        # mode can reorder Korean table cells, so use it only for a missing pass.
        for bucket, layout in zip(texts, ("6", "4")):
            try:
                text = recognize(page, layout)
            except (ValueError, subprocess.CalledProcessError):
                if layout == "6":
                    raise
                text = recognize(page, "11")
            bucket.append(text)
    print(json.dumps(["\n".join(t) for t in texts], ensure_ascii=False))
