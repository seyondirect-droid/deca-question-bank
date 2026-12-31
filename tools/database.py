"""Build the SQLite catalog transactionally from reviewed content and the source inventory."""
import collections
import json
import sqlite3
from pathlib import Path
from inventory import ROOT, report, topic_map

DB=ROOT/"data/bank.sqlite3"
def build():
    inv=json.loads((ROOT/"data/inventory.json").read_text(encoding="utf8"))
    topics=topic_map()
    evidence=collections.defaultdict(list)
    for r in inv["occurrences"]: evidence[r["pi"]].append(r)
    questions=[]
    supplied=ROOT/"data/supplied-exams.json"
    paths=[*sorted((ROOT/"data").glob("original-*.json")), supplied, *sorted((ROOT/"data").glob("authorized-*.json"))]
    for path in paths:
        for q in json.loads(path.read_text(encoding="utf-8-sig")):
            pi=q["pi"]
            if pi not in topics or pi not in evidence: raise ValueError("Unknown PI: "+pi)
            q["area"]=inv["areas"][pi[:2]]
            q["topic"]=topics[pi]
            q["sourceType"]="original" if path.name.startswith("original-") else "imported"
            if path.name.startswith("authorized-") and not all(q.get(k) for k in ("permission","source","page","number","reviewer","duplicateGroup")):
                raise ValueError("Authorized import requires provenance, permission, group and review")
            if path==supplied and not all(q.get(k) for k in ("source","number","page","keyPage","sourceRationale","duplicateGroup")):
                raise ValueError("Supplied question is missing source evidence: "+q["id"])
            q["group"]=q.get("duplicateGroup",q["id"])
            q["piDescription"]=next((r["piDescription"] for r in evidence[pi] if r["piDescription"]),None)
            q["difficultyBasis"]="estimated"
            q["status"]="verified"
            if not (q["stem"].strip() and q["concept"].strip() and q["difficulty"] in ("easy","medium","hard")
                    and type(q["answer"]) is int and q["answer"] in range(4)
                    and len(q["choices"])==len(q["why"])==4 and all(v.strip() for v in q["choices"]+q["why"])
                    and len({v.strip().casefold() for v in q["choices"]})==4 and q["tags"]):
                raise ValueError("Incomplete question "+q["id"])
            questions.append(q)
    ids={q["id"] for q in questions}
    if len(ids)!=len(questions): raise ValueError("Duplicate question ID")
    originals=[q for q in questions if q["sourceType"]=="original"]
    if len({(q.get("scenario","")+q["stem"]).casefold() for q in originals})!=len(originals):
        raise ValueError("Duplicate original question wording")
    supplied_refs={(q["source"],q["number"]) for q in questions if "reviewNotes" in q}
    if supplied_refs!={(r["source"],r["number"]) for r in inv["occurrences"]}:
        raise ValueError("The playable bank must contain every supplied exam occurrence")
    with sqlite3.connect(DB) as db:
        db.executescript("""CREATE TABLE IF NOT EXISTS areas(name TEXT PRIMARY KEY, code TEXT UNIQUE);
          CREATE TABLE IF NOT EXISTS sources(filename TEXT PRIMARY KEY,metadata TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS occurrences(source TEXT,number INTEGER,area TEXT,topic TEXT,pi TEXT,duplicate_group TEXT,metadata TEXT NOT NULL,PRIMARY KEY(source,number));
          CREATE TABLE IF NOT EXISTS questions(id TEXT PRIMARY KEY,area TEXT,topic TEXT,pi TEXT,difficulty TEXT,group_id TEXT,status TEXT,data TEXT);
          CREATE INDEX IF NOT EXISTS eligible_questions ON questions(area,topic,difficulty,status);
          CREATE VIEW IF NOT EXISTS subtopics AS SELECT DISTINCT area,topic FROM occurrences;
          CREATE VIEW IF NOT EXISTS performance_indicators AS SELECT DISTINCT pi,area,topic FROM occurrences;
          CREATE VIEW IF NOT EXISTS duplicate_groups AS SELECT duplicate_group,count(*) AS occurrences FROM occurrences GROUP BY duplicate_group;""")
        for table in ("questions","occurrences","sources","areas"): db.execute("DELETE FROM "+table)
        db.executemany("INSERT INTO areas VALUES (?,?)",[(v,k) for k,v in inv["areas"].items()])
        db.executemany("INSERT INTO sources VALUES (?,?)",[(s["file"],json.dumps(s)) for s in inv["sources"]])
        db.executemany("INSERT INTO occurrences VALUES (?,?,?,?,?,?,?)",[(r["source"],r["number"],r["area"],r["topic"],r["pi"],r["group"],json.dumps(r)) for r in inv["occurrences"]])
        db.executemany("INSERT INTO questions VALUES (?,?,?,?,?,?,?,?)",[(q["id"],q["area"],q["topic"],q["pi"],q["difficulty"],q["group"],q["status"],json.dumps(q)) for q in questions])
    imported=sum(q["sourceType"]=="imported" for q in questions)
    report(inv,len(originals),imported-len(supplied_refs))
    with (ROOT/"PROCESSING-REPORT.md").open("a",encoding="utf8") as out:
        out.write("\n## Playable supplemental coverage\n\n")
        out.write("The original set includes cases in low-frequency examination areas such as Human Resources Management, Entrepreneurship and Strategic Management. Other cases extend frequent research, product and promotion concepts. Each row counts the questions currently stored in the catalog.\n\n")
        out.write("| Area | Playable originals | Easy | Medium | Hard | Subtopics reached | PIs reached / observed |\n|---|---:|---:|---:|---:|---:|---:|\n")
        for a in inv["areas"].values():
            qs=[q for q in questions if q["area"]==a and q["sourceType"]=="original"]
            counts=collections.Counter(q["difficulty"] for q in qs)
            source_pis={r["pi"] for r in inv["occurrences"] if r["area"]==a}
            out.write(f"| {a} | {len(qs)} | {counts['easy']} | {counts['medium']} | {counts['hard']} | {len({q['topic'] for q in qs})} | {len({q['pi'] for q in qs})} / {len(source_pis)} |\n")
    print(f"{len(questions)} playable questions; {len(inv['occurrences'])} source occurrences.")
if __name__=="__main__": build()
