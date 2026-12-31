"""Package the verified SQLite catalog and the same web modules for opening as a local file."""
import base64
import json
import re
import sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from app import catalog

def export():
    web=ROOT/"web"
    imports={}
    for p in web.glob("*.js"):
        source=re.sub(r"""(from\s*['"])\./([\w-]+)\.js(['"])""",r"\1deca/\2\3",p.read_text(encoding="utf8"))
        imports["deca/"+p.stem]="data:text/javascript;base64,"+base64.b64encode(source.encode()).decode()
    html=(web/"index.html").read_text(encoding="utf8")
    html=html.replace('<link rel="stylesheet" href="/style.css">',"<style>"+(web/"style.css").read_text(encoding="utf8")+"</style>")
    bank=json.dumps(catalog(),ensure_ascii=False,separators=(",",":")).replace("<","\\u003c")
    html=html.replace('<script type="module" src="/app.js"></script>',
        '<script type="application/json" id="offline-catalog">'+bank+'</script>'+
        '<script type="importmap">'+json.dumps({"imports":imports})+'</script>'+
        '<script type="module">import "deca/app";</script>')
    target=ROOT/"Open Question Bank.html"
    target.write_text(html,encoding="utf8")
    return target
if __name__=="__main__": print(export())
