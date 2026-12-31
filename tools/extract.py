"""Extract each page in layout order. OCR is used only on pages with sparse text."""
import logging
import argparse, json, shutil, subprocess, tempfile
from pathlib import Path
from pypdf import PdfReader

def pages(path):
    result = []
    for index,page in enumerate(PdfReader(path).pages):
        body = page.extract_text(extraction_mode="layout") or ""
        if len(body.strip()) < 60 and shutil.which("tesseract"):
            import pypdfium2
            doc = pypdfium2.PdfDocument(path)
            with tempfile.TemporaryDirectory() as tmp:
                img = Path(tmp) / "page.png"
                doc[index].render(scale=3).to_pil().save(img)
                body = subprocess.check_output(["tesseract",str(img),"stdout"],encoding="utf8")
        result.append(body)
    return result

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory",type=Path)
    parser.add_argument("output",type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    logging.getLogger("pypdf").setLevel(logging.ERROR)
    for path in sorted(args.directory.glob("*.pdf")):
        data = pages(path)
        (args.output/(path.stem+".json")).write_text(json.dumps(data),encoding="utf8")
        print(path.name,len(data),[len(p.strip()) for p in data[:3]],flush=True)
