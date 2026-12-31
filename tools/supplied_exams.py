"""Build the local practice content from the fourteen PDFs named in the inventory."""
import argparse
import difflib
import json
import re
import tempfile
from pathlib import Path

from analyze import ROOT, normalize, parse


def read_exam(pdf_path, work):
    import pypdfium2

    with pypdfium2.PdfDocument(pdf_path) as doc:
        pages = []
        for page in doc:
            text = page.get_textpage()
            body = text.get_text_bounded().replace("\r\n", "\n")
            # PDFium can join the end of a citation to the next numbered key
            # with a discretionary hyphen. Other instances are word hyphens.
            body = re.sub(r"\x02(?=\d{1,3}\. [A-D]\s*\n)", "\n", body)
            pages.append(body.replace("\x02", "-"))
            text.close()
            page.close()
    cache = work / (pdf_path.stem + ".json")
    cache.write_text(json.dumps(pages), encoding="utf8")
    return parse(cache)


def option_notes(choices, answer, rationale):
    """Keep the key's own sentences. Some keys explain all alternatives together."""
    sentences = re.split(r"(?<=[.!?])\s+(?=[A-Z“\"(0-9])", rationale)
    notes = []
    for index, choice in enumerate(choices):
        if index == answer:
            notes.append(rationale)
            continue
        phrase = normalize(choice)
        relevant = [sentence for sentence in sentences[1:]
                    if " "+phrase+" " in " "+normalize(sentence)+" "]
        notes.append(" ".join(relevant) or rationale)
    return notes


def import_supplied(directory):
    inventory = json.loads((ROOT/"data/inventory.json").read_text(encoding="utf8"))
    references = {(r["source"], r["number"]):r for r in inventory["occurrences"]}
    difficulty = {}
    for r in inventory["occurrences"]:
        difficulty.setdefault(r["group"],r["difficulty"])
    result = []
    with tempfile.TemporaryDirectory() as work:
        for source in inventory["sources"]:
            path = directory / source["file"]
            rows = read_exam(path, Path(work))
            if [r["number"] for r in rows] != list(range(1,101)):
                raise ValueError(f"{path.name} does not contain the expected sequence 1–100")
            for r in rows:
                ref = references[r["source"],r["number"]]
                if r["issues"] or any(r[k]!=ref[k] for k in ("pi","answer","page","keyPage")):
                    raise ValueError(f"Source verification failed for {path.name} Q{r['number']}")
                choices = [r["choices"][c] for c in "ABCD"]
                answer = "ABCD".index(r["answer"])
                keyed = normalize(choices[answer]).replace(" ","")
                opening = normalize(r["rationale"]).replace(" ","")[:len(keyed)]
                if difflib.SequenceMatcher(None,keyed,opening).ratio()<.88:
                    raise ValueError(f"Rationale does not match the choice in {path.name} Q{r['number']}")
                result.append(dict(id=f"exam-{path.stem}-{r['number']:03}", pi=r["pi"],
                    difficulty=difficulty[ref["group"]], concept=ref["concept"], scenario="",
                    stem=r["stem"], choices=choices, answer=answer, sourceRationale=r["rationale"],
                    why=option_notes(choices,answer,r["rationale"]), tags=[ref["concept"],ref["topic"]],
                    source=r["source"],exam=ref["exam"],year=ref["year"],number=r["number"],
                    page=r["page"],keyPage=r["keyPage"],duplicateGroup=ref["group"],
                    reviewNotes=ref["issues"]))
    if len(result)!=len(references):
        raise ValueError("Missing supplied exam occurrences")
    target=ROOT/"data/supplied-exams.json"
    temporary=target.with_suffix(".tmp")
    temporary.write_text(json.dumps(result,ensure_ascii=False,indent=1),encoding="utf8")
    temporary.replace(target)
    print(f"Matched {len(result)} source questions to their printed keys.")

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory",type=Path)
    import_supplied(parser.parse_args().directory)
