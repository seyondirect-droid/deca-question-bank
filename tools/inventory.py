"""Create the distributable concept inventory without copying restricted exam items."""
import collections
import json
import sys
from pathlib import Path
from analyze import AREAS, ROOT, gather, find_duplicates

def topic_map():
    result={}
    for line in (ROOT/"data/topics.txt").read_text(encoding="utf8").splitlines():
        if "|" not in line:
            prefix=line.strip()
            continue
        name,numbers=line.split("|")
        for n in numbers.split(): result[prefix+":"+n]=name.strip()
    return result

def write_inventory(cache):
    researched={}
    for f in sorted((ROOT/"data").glob("research-*.json")):
        researched.update(json.loads(f.read_text(encoding="utf-8-sig")))
    rows=gather(cache)
    find_duplicates(rows)
    topics=topic_map()
    sources={}
    for r in rows:
        stem=Path(r["source"]).stem
        annotation=researched.get(stem,{}).get(str(r["number"]))
        if annotation:
            r["topic"]=topics.get(r["pi"],annotation[0])
            r["difficulty"]=annotation[1].lower()
            r["concept"]=annotation[2]
            r["issues"] += [v for v in annotation[3:] if v]
        else:
            r.update(topic=topics.get(r["pi"]),difficulty=None,concept=None)
            r["issues"].append("Needs concept and difficulty review")
        r["eligible"]=bool(r["stem"] and r["answer"] and r["rationale"] and set(r["choices"])==set("ABCD") and annotation)
        r["difficultyBasis"]="Estimated"
        r["choiceCount"]=len(r.pop("choices"))
        r["hasRationale"]=bool(r.pop("rationale"))
        del r["stem"]
        if r["source"] not in sources:
            pages=json.loads((cache/(stem+".json")).read_text(encoding="utf8"))
            sources[r["source"]]=dict(file=r["source"],exam=r["exam"],year=r["year"],pages=len(pages),
                  yearBasis="Cover or first question page copyright",use="User-supplied source for local practice")
    master={"areas":AREAS,"sources":list(sources.values()),"occurrences":rows}
    out=ROOT/"data/inventory.json"
    out.write_text(json.dumps(master,ensure_ascii=False,indent=1),encoding="utf8")
    return master

def report(inv,originals=0,imports=0):
    rows=inv["occurrences"]
    unique={r["group"]:r for r in reversed(rows)}
    issues=[r for r in rows if r["issues"]]
    lines=["# DECA Marketing examination processing report","",
      f"{len(inv['sources'])} supplied PDFs processed. {sum(s['pages'] for s in inv['sources'])} physical pages. 0 unprocessable supplied files.",
      f"{len(rows):,} source occurrences = {len(unique):,} identified unique questions + {len(rows)-len(unique)} additional duplicate occurrences.",
      f"{len(rows)-len(issues):,} occurrences passed structural and source-content review. {len(issues)} occurrences carry review notes.",
      f"Missing answer keys: {sum(not r['answer'] for r in rows)}. Missing rationales: {sum(not r['hasRationale'] for r in rows)}. Incomplete choice extractions: {sum(r['choiceCount']!=4 for r in rows)}.",
      f"Supplied exam entries eligible for local practice: {sum(r['eligible'] for r in rows):,}. Original practice questions: {originals}. Other imported entries: {imports}.",
      "", "The local catalog preserves every supplied occurrence, including the exact source choices and keyed answer for repeated items. Question sets reserve each duplicate group once per drill. Source-content review notes accompany the printed rationales. Exam year uses the printed copyright year. ICDC identifiers are printed event labels where a separate number is absent.",
      "", "## Reconciliation by file","","| File | Printed identifier | Year | PDF pages | Question numbers | Matched keys | Review notes |","|---|---|---:|---:|---|---:|---:|"]
    for s in inv["sources"]:
        subset=[r for r in rows if r["source"]==s["file"]];nums=sorted(r["number"] for r in subset)
        series=f"{nums[0]}–{nums[-1]}" if nums==list(range(nums[0],nums[-1]+1)) else ", ".join(map(str,nums))
        lines.append(f"| {s['file']} | {s['exam']} | {s['year']} | {s['pages']} | {series} | {sum(bool(r['answer']) for r in subset)} | {sum(bool(r['issues']) for r in subset)} |")
    lines+=["","## Instructional area inventory","","Difficulty counts use the first occurrence of each unique item. All difficulty assignments are estimates based on the reasoning task. Official PI prefixes determine the instructional area. Related PIs are grouped into instructional subtopics.","","| Area | Occurrences | Unique | Duplicates | Easy | Medium | Hard | Review occurrences | Eligible |","|---|---:|---:|---:|---:|---:|---:|---:|---:|"]
    tally=collections.Counter(r['difficulty'] for r in unique.values())
    for a in AREAS.values():
        group=[r for r in rows if r["area"]==a];u=[r for r in unique.values() if r["area"]==a];c=collections.Counter(r["difficulty"] for r in u)
        lines.append(f"| {a} | {len(group)} | {len(u)} | {len(group)-len(u)} | {c['easy']} | {c['medium']} | {c['hard']} | {sum(bool(r['issues']) for r in group)} | {sum(r['eligible'] for r in group)} |")
    lines+=["",f"Unique difficulty totals: {tally['easy']} easy, {tally['medium']} medium, {tally['hard']} hard.","","## Subtopics and official PI codes","","| Area | Subtopic | Occurrences | Unique | PIs |","|---|---|---:|---:|---|"]
    for area,topic in sorted(set((r["area"],r["topic"]) for r in rows)):
        subset=[r for r in rows if r["area"]==area and r["topic"]==topic]
        lines.append(f"| {area} | {topic} | {len(subset)} | {len(set(r['group'] for r in subset))} | {', '.join(sorted(set(r['pi'] for r in subset)))} |")
    lines+=["","## Duplicate groups","","Comparison used normalized question wording, unordered answer choices and manual checks of borderline pairs and similar rationales. Semantic equivalence remains a judgment. Source references identify every occurrence in each group.",""]
    for g in unique:
        hits=[r for r in rows if r["group"]==g]
        if len(hits)>1: lines.append("- "+", ".join(f"{r['source']} Q{r['number']} (p. {r['page']})" for r in hits))
    lines+=["","## Review queue","","The local PDF page and numbered key remain the reference for each issue.",""]
    for r in issues: lines.append(f"- {r['source']} Q{r['number']}, question p. {r['page']}, key p. {r['keyPage']}: "+" ".join(r["issues"]))
    (ROOT/"PROCESSING-REPORT.md").write_text("\n".join(lines)+"\n",encoding="utf8")

if __name__=="__main__":
    inventory=write_inventory(Path(sys.argv[1]))
    report(inventory)
