"""Shared, single-process DECA game server. Run python arena_server.py."""
import json
import os
import random
import re
import secrets
import sqlite3
import string
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
ASSETS = {"/": ("index.html", "text/html"), "/index.html": ("index.html", "text/html")}
for asset, mime in [("game.js", "text/javascript"), ("qrcode.js", "text/javascript"), ("game.css", "text/css"), ("config.js", "text/javascript")]:
    ASSETS["/arena/" + asset] = ("arena/" + asset, mime)
rooms = {}
lock = threading.Lock()


def load_questions():
    with sqlite3.connect(ROOT / "data/bank.sqlite3") as db:
        unique = {}
        for raw, in db.execute("SELECT data FROM questions WHERE status='verified'"):
            q = json.loads(raw)
            unique.setdefault(q.get("group") or q["id"], q)
        return list(unique.values())


def match_score(player, top_points):
    """Competition score in hundredths, so equal displayed totals share rank."""
    points, attempts = player["score"], player["pos"]
    if not points:
        return 0
    numerator = points * (8000 * top_points + 2000 * attempts)
    denominator = attempts * top_points
    return (2 * numerator + denominator) // (2 * denominator)


def game(action, data):
    now = time.monotonic()
    for key in list(rooms):
        if rooms[key]["expires"] <= now:
            del rooms[key]
    code = str(data.get("code", "")).upper()
    token = data.get("token", "")
    if action in ("create", "join", "style"):
        look = data.get("look", "block-smile-plain")
        if not isinstance(look,str) or not re.fullmatch(r"(block|bean|cat|star)-(smile|wink|happy|cool)-(plain|crown|bow|sprout)",look):
            raise ValueError("Choose a valid avatar.")
    if action in ("create", "join"):
        name = str(data.get("name", "")).strip()
        if not 1 <= len(name) <= 24:
            raise ValueError("Enter a nickname of 1–24 characters.")
        color = data.get("color", "#ac91ff")
        if not isinstance(color, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
            raise ValueError("Choose a valid icon color.")
        if action == "create":
            minutes = data.get("minutes")
            if type(minutes) is not int or not 1 <= minutes <= 120:
                raise ValueError("Choose between 1 and 120 minutes.")
            while True:
                code = "".join(secrets.choice(string.ascii_uppercase) + secrets.choice(string.digits) for _ in range(3))
                if code not in rooms:
                    break
            rooms[code] = dict(minutes=minutes, players={}, end=0, expires=now+7200)
        room = rooms.get(code)
        if not room:
            raise ValueError("Room not found. Check the code.")
        if room["end"]:
            raise ValueError("This game has already started.")
        if any(p["name"].casefold() == name.casefold() for p in room["players"].values()):
            raise ValueError("That nickname is taken in this room.")
        token = secrets.token_urlsafe(24)
        room["players"][token] = dict(name=name, color=color.lower(), look=look, pos=0, score=0, feedback=None)
        if action == "create":
            room["host"] = token
    room = rooms.get(code)
    if not room or token not in room["players"]:
        raise KeyError("Your room has expired. Return home to join another.")
    player = room["players"][token]
    if action == "style" and not room["end"]:
        color = data.get("color")
        if not isinstance(color,str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
            raise ValueError("Choose a valid color.")
        player.update(color=color.lower(), look=look)
    if action == "start" and not room["end"]:
        if room["host"] != token:
            raise ValueError("Only the host can start the game.")
        room["deck"] = random.sample(questions, len(questions))
        room["end"] = now + room["minutes"] * 60
        room["expires"] = room["end"] + 3600
    phase = "lobby" if not room["end"] else "playing" if now < room["end"] else "finished"
    if action == "answer" and phase == "playing" and data.get("pos") == player["pos"] and player["pos"] < len(questions):
        choice = data.get("choice")
        if type(choice) is not int or choice not in range(4):
            raise ValueError("Choose an answer.")
        q = room["deck"][player["pos"]]
        right = choice == q["answer"]
        player["score"] += int(right)
        player["feedback"] = "Correct! +1 point" if right else "Correct answer: " + q["choices"][q["answer"]]
        player["lastAnswer"] = dict(pos=player["pos"], selected=choice, correct=q["answer"])
        player["pos"] += 1
    state = dict(code=code, token=token, host=room["host"] == token, phase=phase, minutes=room["minutes"],
                 players=[p["name"] for p in room["players"].values()], pos=player["pos"], score=player["score"],
                 remaining=max(0,room["end"]-now), feedback=player["feedback"])
    if phase == "lobby":
        state["me"] = list(room["players"]).index(token)
        state["looks"] = [p["look"] for p in room["players"].values()]
        state["colors"] = [p["color"] for p in room["players"].values()]
    if phase != "lobby":
        top_points = max(p["score"] for p in room["players"].values())
        totals = {key: match_score(p, top_points) for key, p in room["players"].items()}
    if phase == "playing":
        state["rank"] = 1 + sum(total > totals[token] for total in totals.values())
        state["lastAnswer"] = player.get("lastAnswer")
    if phase == "playing" and player["pos"] < len(questions):
        q = room["deck"][player["pos"]]
        state["question"] = {k:q[k] for k in ("area","scenario","stem","choices")}
    if phase == "finished":
        ordered = [room["players"][key] for key in sorted(totals, key=totals.get, reverse=True)]
        state["leaders"] = [(p["name"], p["score"]) for p in ordered]
        standings = []
        for index, p in enumerate(ordered):
            total = match_score(p, top_points) / 100
            if index == 0 or total != standings[-1]["total"]:
                rank = index + 1
            standings.append(dict(name=p["name"], color=p["color"], look=p["look"], rank=rank, points=p["score"], total=total,
                                  answered=p["pos"], accuracy=round(100*p["score"]/p["pos"]) if p["pos"] else None))
        state["standings"] = standings
    return state


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, mime="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        asset = ASSETS.get(urlsplit(self.path).path)
        if not asset:
            return self.reply(404, b"{}")
        filename, mime = asset
        self.reply(200, (ROOT / filename).read_bytes(), mime)

    def do_POST(self):
        action = self.path.removeprefix("/api/arena/")
        if action not in ("create","join","start","answer","state","style"):
            return self.reply(404,b"{}")
        try:
            size = int(self.headers.get("Content-Length",0))
            if not 0 < size <= 4096:
                raise ValueError("Invalid request size.")
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict) or not isinstance(data.get("token",""),str):
                raise ValueError("Invalid request.")
            with lock:
                state = game(action,data)
            self.reply(200,json.dumps(state).encode())
        except (KeyError, ValueError) as err:
            self.reply(410 if isinstance(err,KeyError) else 400,json.dumps({"error":err.args[0]}).encode())


if __name__ == "__main__":
    questions = load_questions()
    port = int(os.environ.get("PORT",8732))
    host = os.environ.get("ARENA_HOST","127.0.0.1")
    try:
        server = ThreadingHTTPServer((host,port), Handler)
    except OSError:
        if "--open" not in __import__("sys").argv:
            raise
        server = ThreadingHTTPServer((host,0), Handler)
    port = server.server_port
    print(f"DECA Arena at http://{host}:{port}", flush=True)
    if "--open" in __import__("sys").argv:
        import webbrowser
        threading.Timer(.4,lambda:webbrowser.open(f"http://127.0.0.1:{port}")).start()
    server.serve_forever()
