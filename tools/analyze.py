"""Reconcile numbered items, keys, source codes, and duplicate groups before building practice data."""
import argparse
import collections
import difflib
import hashlib
import itertools
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AREAS = dict(zip("BL CM CO CR EC EI EN FI HR NF MP MK IM OP PI PM PD PR SE SM".split(), [
    "Business Law","Channel Management","Communications","Customer Relations","Economics",
    "Emotional Intelligence","Entrepreneurship","Financial Analysis","Human Resources Management",
    "Information Management","Market Planning","Marketing","Marketing-Information Management",
    "Operations","Pricing","Product/Service Management","Professional Development","Promotion",
    "Selling","Strategic Management"]))
NUMBER = re.compile(r"(?m)^[ \t]*(\d{1,3})\.[ \t]+")
LABEL = re.compile(r"(?:^|(?<=\s))([A-D])\.[ \t]+")
def clean(value):
    return " ".join(unicodedata.normalize("NFKC",value).split())

def normalize(value):
    return " ".join(re.findall(r"[a-z]+|\d+",clean(value).lower()))

def split_choices(block):
    stem, choices = [], {}
    active = None
    for line in block.splitlines():
        labels = list(LABEL.finditer(line))
        if labels:
            for i,label in enumerate(labels):
                active = label[1]
                choices[active] = line[label.end():labels[i+1].start() if i+1<len(labels) else None]
        elif active:
            choices[active] += " "+line.strip()
        else:
            stem.append(line)
    return clean(" ".join(stem)),{k:clean(v) for k,v in choices.items()}

def parse(file):
    pages=json.loads(file.read_text(encoding="utf8"))
    header=clean(" ".join(pages[:2]))
    number=re.search(r"\bTest\s+(?:Number\s+)?(\d{4})\b",header,re.I)
    date=re.search(r"Copyright\s*©?\s*((?:[12]\s*\d\s*\d\s*\d))",header,re.I)
    year=re.sub(r"\s","",date[1]) if date else None
    exam=number[1] if number else (f"{year} HS ICDC" if "HS ICDC" in header else None)
    items, keys={},{}
    for pg,raw in enumerate(pages,1):
        page=re.sub(r"(?im)^\s*Copyright\s*©.*$","",raw)
        is_key=bool(re.search(r"EXAM\s*[—–-]\s*KEY",page[:350],re.I))
        matches=[m for m in NUMBER.finditer(page) if not is_key or re.match(r"[A-D][ \t]*(?:\r?\n|$)",page[m.end():])]
        for i,m in enumerate(matches):
            n=int(m[1])
            if not 1<=n<=1000: continue
            block=page[m.end():matches[i+1].start() if i+1<len(matches) else None].strip()
            if is_key:
                key=re.match(r"^([A-D])\b\s*([\s\S]*)",block)
                if not key: continue
                parts=re.split(r"\bSOURCE\s*:",key[2],flags=re.I)
                code=re.search(r"\b([A-Z]{2})\s*:\s*(\d{3})\b",key[2])
                pi=code[1]+":"+code[2] if code else None
                desc=clean(parts[1]) if len(parts)>1 else ""
                desc=re.sub(r"^[A-Z]{2}\s*:\s*\d{3}\s*","",desc)
                keys[n]=(key[1],clean(parts[0]),pi,pg,desc)
            elif re.search(r"MARKETING\s+CLUSTER\s+EXAM",page[:350],re.I):
                stem,answers=split_choices(block)
                items[n]=(stem,answers,pg)
    rows=[]
    for n in sorted(items.keys()|keys.keys()):
        stem,options,page=items.get(n,("",{},None))
        answer,explanation,pi,keypage,desc=keys.get(n,(None,"",None,None,""))
        issues=[]
        if not stem: issues.append("Missing stem")
        if set(options)!=set("ABCD") or any(not c for c in options.values()): issues.append("Check choice extraction")
        if not answer: issues.append("Missing key")
        if not explanation: issues.append("Missing rationale")
        if not pi: issues.append("Missing PI")
        rows.append(dict(source=file.stem+".pdf",exam=exam,year=year,number=n,page=page,keyPage=keypage,answer=answer,
                         pi=pi,piDescription=desc,area=AREAS.get((pi or "")[:2]),issues=issues,
                         stem=stem,choices=options,rationale=explanation))
    return rows

def find_duplicates(rows):
    representatives=[]
    candidates=[]
    for r in rows:
        stem=normalize(r["stem"])
        opts=sorted(normalize(v) for v in r["choices"].values())
        full=stem+" | "+" | ".join(opts)
        words=set(full.split())
        group=None
        for index,prior,question,options,prior_words in representatives:
            overlap=len(words & prior_words)/max(1,len(words | prior_words))
            if overlap<.30: continue
            s=difflib.SequenceMatcher(None,stem,question,autojunk=False).ratio()
            a=difflib.SequenceMatcher(None," ".join(opts)," ".join(options),autojunk=False).ratio()
            if (s>.87 and a>.84) or (s>.95 and a>.75):
                group=index
                r["duplicateKind"]="Exact / reordered" if full==prior else "Near duplicate"
                break
            if (s>.72 and a>.70) or (s>.91 and a>.47) or (s>.60 and a>.94):
                candidates.append([r["source"],r["number"],index,round(s,2),round(a,2)])
        if group is None:
            group=r["source"][:-4]+"-q"+str(r["number"])
            representatives.append((group,full,stem,opts,words))
        reviewed = {
            ("test-14.pdf",33):"test-2-q5", ("test-14.pdf",6):"test-13-q6",
            ("test-14.pdf",77):"test-11-q87", ("test-13.pdf",73):"test-12-q36",
            ("test-12.pdf",87):"test-8-q45", ("test-12.pdf",35):"test-11-q95",
        }
        target=reviewed.get((r["source"],r["number"]))
        if target and any(p[0]==target for p in representatives):
            group=target
            r["duplicateKind"]="Reviewed wording variant"
        r["group"]=group
    return candidates

def gather(cache):
    rows=[]
    for f in sorted(cache.glob("*.json"),key=lambda p:(int(p.stem[5:]) if re.fullmatch("test-\\d+",p.stem) else 10000,p.name)):
        if f.name.startswith("_"): continue
        rows+=parse(f)
    return rows

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("cache",type=Path)
    args=parser.parse_args()
    rows=gather(args.cache)
    candidates=find_duplicates(rows)
    (args.cache/"_parsed.json").write_text(json.dumps(rows,ensure_ascii=False),encoding="utf8")
    (args.cache/"_candidates.json").write_text(json.dumps(candidates),encoding="utf8")
    for name,group in itertools.groupby(rows,key=lambda r:r["source"]):
        group=list(group)
        print(name,len(group),group[0]["year"],[(r["number"],r["issues"]) for r in group if r["issues"]])
    print("Duplicate groups:",len(set(r["group"] for r in rows)),"borderline pairs:",len(candidates))
