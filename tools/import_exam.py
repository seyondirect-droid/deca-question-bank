"""Stage PDFs privately, reconcile optional separate keys, and promote explicitly reviewed authorized items."""
import argparse
import hashlib
import json
import re
import tempfile
from pathlib import Path
from analyze import parse, find_duplicates
from inventory import ROOT,topic_map
from database import build

def stage(paths):
    from extract import pages
    groups={}
    diagnostics=[]
    with tempfile.TemporaryDirectory() as tmp:
        for p in paths:
            try:
                extracted=pages(p)
                cache=Path(tmp)/(p.stem+".json")
                cache.write_text(json.dumps(extracted),encoding="utf8")
                records=parse(cache)
                if not records: diagnostics.append(f"{p.name}: no numbered Marketing Cluster questions or keys detected. Check text layer, OCR and page format.")
                for r in records:
                    key=(r["exam"] or p.name,r["number"])
                    entry=groups.setdefault(key,{"question":None,"key":None,"conflicts":[]})
                    for role,found in (("question",r["stem"]),("key",r["answer"])):
                        if found:
                            if entry[role]: entry["conflicts"].append("Conflicting "+role+" supplied")
                            else: entry[role]=r
            except Exception as e: diagnostics.append(p.name+": "+str(e))
    result=[]
    for (exam,n),sides in groups.items():
        q=sides["question"] or {}
        k=sides["key"] or {}
        pi=k.get("pi")
        options=q.get("choices",{})
        issues=list(sides["conflicts"])
        if len(options)!=4: issues.append("Verify all four choices on the question page")
        if not k.get("rationale"): issues.append("Missing source rationale")
        if not k.get("answer"): issues.append("Missing key")
        if pi not in topic_map(): issues.append("Verify instructional area/PI mapping")
        row=dict(id=f"exam-{hashlib.sha256(str(exam).encode()).hexdigest()[:10]}-{n}",source=q.get("source"),exam=exam,
            year=q.get("year"),number=n,page=q.get("page"),keySource=k.get("source"),keyPage=k.get("keyPage"),pi=pi,
            stem=q.get("stem",""),scenario="",choices=[options.get(c,"") for c in "ABCD"],sourceRationale=k.get("rationale",""),
            answer="ABCD".find(k.get("answer") or "!"),difficulty="",concept="",tags=[],why=["","","",""],issues=issues,
            reviewer="",permission="",duplicateGroup="",approved=False)
        result.append(row)
    # Compare with already published imports and originals as well as this staging batch.
    prior=[]
    for f in sorted((ROOT/"data").glob("original-*.json"))+sorted((ROOT/"data").glob("authorized-*.json")):
        prior+=json.loads(f.read_text(encoding="utf-8-sig"))
    comparable=[dict(stem=q["stem"],choices=dict(zip("ABCD",q["choices"])),source=q["id"]+".pdf",number=1) for q in prior+result]
    find_duplicates(comparable)
    for q,r in zip(result,comparable[len(prior):]):
        match=r["group"].removesuffix("-q1")
        q["duplicateGroup"]=next((p.get("duplicateGroup",p["id"]) for p in prior if p["id"]==match),match)
    return {"diagnostics":diagnostics,"items":result}

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("pdf",nargs="*",type=Path)
    cli.add_argument("--approve",type=Path)
    args=cli.parse_args()
    if args.approve:
        doc=json.loads(args.approve.read_text(encoding="utf-8-sig"))
        rows=[r for r in doc["items"] if r.get("approved") is True]
        if not rows: cli.error("No reviewed rows selected")
        for r in rows:
            if r["issues"] or not all(r.get(k) for k in ["sourceRationale","keyPage","keySource","reviewer","permission","duplicateGroup"]):
                cli.error("Resolve review issues, record authorization and verify provenance before import")
        filename="authorized-"+hashlib.sha256("|".join(sorted(r["id"] for r in rows)).encode()).hexdigest()[:16]+".json"
        dest=ROOT/"data"/filename
        previous=dest.read_bytes() if dest.exists() else None
        try:
            dest.write_text(json.dumps(rows,indent=2),encoding="utf8")
            build()
        except Exception:
            if previous is None: dest.unlink(missing_ok=True)
            else: dest.write_bytes(previous)
            raise
    else:
        if not args.pdf: cli.error("Supply PDFs or --approve a reviewed staging file")
        queue=ROOT/"local/imports"
        queue.mkdir(exist_ok=True,parents=True)
        out=queue/(args.pdf[0].stem+"-review.json")
        if out.exists(): cli.error("An existing review file has this name. Rename it before staging again.")
        result=stage(args.pdf)
        out.write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding="utf8")
        print(out,len(result["items"]),"staged",result["diagnostics"])
if __name__=="__main__": main()
