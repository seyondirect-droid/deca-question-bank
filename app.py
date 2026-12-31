"""Local DECA Marketing question bank. Run with Python 3.10+."""
import argparse
import json
import sqlite3
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT=Path(__file__).resolve().parent
CATALOG=ROOT/"data/bank.sqlite3"
PROFILE=ROOT/"local/progress.sqlite3"

def catalog():
    with sqlite3.connect(CATALOG) as db:
        areas=[a for a, in db.execute("SELECT name FROM areas ORDER BY rowid")]
        questions=[json.loads(s) for s, in db.execute("SELECT data FROM questions WHERE status='verified' ORDER BY id")]
        topics={}
        for area,topic,pi,metadata in db.execute("SELECT area,topic,pi,metadata FROM occurrences"):
            row=json.loads(metadata)
            t=topics.setdefault(area,{}).setdefault(topic,{"terms":set(),"occurrences":0})
            t["terms"].update(filter(None,[pi,row["piDescription"],row["concept"]]))
            t["occurrences"]+=1
        for area in topics.values():
            for t in area.values(): t["terms"]=sorted(t["terms"])
        return dict(areas=areas,topics=topics,questions=questions)

def setup_profile():
    PROFILE.parent.mkdir(exist_ok=True)
    with sqlite3.connect(PROFILE) as db:
        db.execute("CREATE TABLE IF NOT EXISTS progress(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, body TEXT NOT NULL)")
        db.execute("INSERT OR IGNORE INTO progress VALUES (1,0,'null')")

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kw):
        super().__init__(*args,directory=str(ROOT/"web"),**kw)
    def json(self,code,data):
        body=json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type","application/json; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        try:
            path=urlsplit(self.path).path
            if path=="/api/catalog": return self.json(200,catalog())
            if path=="/api/progress":
                with sqlite3.connect(PROFILE) as db:
                    version,body=db.execute("SELECT version,body FROM progress WHERE id=1").fetchone()
                return self.json(200,dict(version=version,state=json.loads(body)))
            return super().do_GET()
        except (OSError,sqlite3.Error,ValueError) as err:
            self.json(500,{"error":str(err)})
    def do_PUT(self):
        if self.path!="/api/progress": return self.json(404,{"error":"Unknown resource"})
        origin=self.headers.get("Origin")
        if origin and urlsplit(origin).netloc!=self.headers.get("Host"): return self.json(403,{"error":"Origin mismatch"})
        try:
            size=int(self.headers.get("Content-Length","0"))
            if not 0<size<=24_000_000: return self.json(413,{"error":"Profile exceeds storage limit"})
            data=json.loads(self.rfile.read(size))
            if not isinstance(data["state"],dict) or type(data["version"])!=int: raise ValueError("Invalid profile")
            with sqlite3.connect(PROFILE) as db:
                cur=db.execute("UPDATE progress SET version=version+1,body=? WHERE id=1 AND version=?",(json.dumps(data["state"]),data["version"]))
                if not cur.rowcount: return self.json(409,{"error":"Another window updated this profile. Reload to continue."})
            self.json(200,{"version":data["version"]+1})
        except (ValueError,KeyError,TypeError): self.json(400,{"error":"Invalid save request"})
        except (OSError,sqlite3.Error) as err: self.json(500,{"error":str(err)})

if __name__=="__main__":
    args=argparse.ArgumentParser()
    args.add_argument("--port",type=int,default=8731)
    args.add_argument("--open",action="store_true")
    args.add_argument("--profile",type=Path,default=PROFILE,help="Practice profile database")
    a=args.parse_args()
    PROFILE=a.profile
    if not CATALOG.exists(): sys.exit("Missing catalog. Run tools/database.py to rebuild it.")
    setup_profile()
    server=ThreadingHTTPServer(("127.0.0.1",a.port),Handler)
    url=f"http://127.0.0.1:{a.port}"
    print("DECA Marketing question bank · "+url,flush=True)
    if a.open: threading.Timer(.3,lambda:webbrowser.open(url)).start()
    server.serve_forever()
