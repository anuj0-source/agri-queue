"""Local, single-page English OCR. Run native decoders in a time-limited worker."""
from datetime import datetime
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
import sys


def read_card(data: bytes) -> tuple[str, bytes]:
    try:
        result = subprocess.run([sys.executable, str(Path(__file__).resolve())],
                                input=data, capture_output=True, timeout=20)
    except subprocess.TimeoutExpired:
        raise ValueError("OCR timed out. Try a smaller, clearer scan.") from None
    if result.returncode == 2:
        raise RuntimeError("Local OCR is unavailable. Check Tesseract and the English model.")
    if result.returncode:
        raise ValueError("Use a clear PNG, JPEG or one-page unlocked PDF up to 12 megapixels.")
    text, preview = result.stdout.split(b"\n", 1)
    return json.loads(text), preview


def compare_card(text, apaar_id, name, dob):
    """Compare only unambiguous fields. Never guess missing digits."""
    ids = {re.sub(r"\D", "", s) for s in
           re.findall(r"(?<!\d)\d{4}[ -]?\d{4}[ -]?\d{4}(?!\d)", text)}
    normalize = lambda s: " ".join(re.findall(r"[^\W\d_]+", s.casefold()))
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    names = [m[1] for line in lines if
             (m := re.match(r"^(?:full\s+)?name\s*[:\-]?\s+(.+)$", line, re.I))]
    if not names:
        names = [line for line in lines if normalize(line) == normalize(name)]
    dates = set()
    for match in re.findall(r"\b(?:\d{4}[-/]\d{2}[-/]\d{2}|\d{2}[-/]\d{2}[-/]\d{4})\b", text):
        try:
            dates.add(datetime.strptime(match.replace("/", "-"),
                      "%Y-%m-%d" if match[4] in "-/" else "%d-%m-%Y").date())
        except ValueError:
            continue

    def check(values, expected):
        if len(values) != 1:
            return "UNREADABLE" if not values else "AMBIGUOUS"
        return "MATCH" if expected in values else "MISMATCH"

    return {"apaar": check(ids, apaar_id), "name": check({normalize(n) for n in names}, normalize(name)),
            "dob": check(dates, dob)}


def decode(data):
    from PIL import Image, ImageOps
    if data.startswith(b"%PDF-"):
        import pypdfium2 as pdf
        with pdf.PdfDocument(data) as doc:
            if len(doc) != 1:
                raise ValueError
            page = doc[0]
            w, h = page.get_size()
            if min(w, h) < 10 or max(w, h) > 4000:
                raise ValueError
            image = page.render(scale=min(3, 2400 / max(w, h))).to_pil().copy()
    else:
        image = Image.open(BytesIO(data), formats=["PNG", "JPEG"])
        if image.width * image.height > 12_000_000 or image.n_frames != 1:
            raise ValueError
        image = ImageOps.exif_transpose(image)
    image.thumbnail((2400, 2400))
    image = image.convert("RGB")
    image.info.clear()
    return image


if __name__ == "__main__":
    try:
        import tesserocr
        engine = tesserocr.PyTessBaseAPI(path=str(Path(__file__).resolve().parents[1] / "tessdata"),
                                         lang="eng", psm=tesserocr.PSM.SPARSE_TEXT)
    except Exception:
        sys.exit(2)
    try:
        with engine:
            card = decode(sys.stdin.buffer.read())
            engine.SetImage(card)
            output = engine.GetUTF8Text()
            sys.stdout.buffer.write(json.dumps(output).encode() + b"\n")
            card.thumbnail((1300, 1300))
            card.save(sys.stdout.buffer, format="JPEG", quality=85)
    except Exception:
        sys.exit(1)
