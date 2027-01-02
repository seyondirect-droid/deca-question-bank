"""Exercise the multiplayer HTTP contract with two independent players."""
import json
import re
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import arena_server as arena


class MultiplayerTest(unittest.TestCase):
    def test_match(self):
        arena.questions = arena.load_questions()
        with arena.ThreadingHTTPServer(("127.0.0.1", 0), arena.Handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            base = f"http://127.0.0.1:{server.server_port}"
            def post(action, **data):
                req = Request(base + "/api/arena/" + action, data=json.dumps(data).encode())
                with urlopen(req) as response:
                    return json.load(response)
            try:
                with urlopen(base + "/?join=A1T6P2") as res:
                    self.assertIn(b"DECA Arena", res.read())
                host = post("create", name="Host", minutes=1)
                code = host["code"]
                self.assertRegex(code, r"^(?:[A-Z][0-9]){3}$")
                guest = post("join", code=code.lower(), name="Guest",color="#1144cc")
                def player(action, actor, **data):
                    return post(action, code=code, token=actor["token"], **data)
                self.assertEqual(player("state",host)["players"], ["Host","Guest"])
                with self.assertRaises(HTTPError):
                    player("start",guest)
                styled = player("style", guest, color="#1144cc", look="cat-wink-bow")
                self.assertEqual(styled["me"],1)
                self.assertEqual(player("state",host)["looks"],["block-smile-plain","cat-wink-bow"])
                first = player("start",host)
                self.assertEqual(first["question"], player("state",guest)["question"])
                self.assertEqual(first["rank"],1)
                self.assertNotIn("answer",first["question"])
                with self.assertRaises(HTTPError):
                    post("join",code=code,name="Late")
                answer = arena.rooms[code]["deck"][0]["answer"]
                for actor in (host,guest):
                    for _ in range(2):
                        result = player("answer",actor,pos=0,choice=answer)
                        self.assertEqual((result["pos"],result["score"]), (1,1))
                    expected_guest_rank = 2 if actor is host else 1
                    self.assertEqual(player("state",guest)["rank"],expected_guest_rank)
                    self.assertEqual(player("state",host)["rank"],1)
                wrong = (arena.rooms[code]["deck"][1]["answer"]+1)%4
                player("answer", guest, pos=1, choice=wrong)
                correct = arena.rooms[code]["deck"][2]["answer"]
                result = player("answer",guest,pos=2,choice=correct)
                self.assertEqual(result["lastAnswer"],dict(pos=2,selected=correct,correct=correct))
                self.assertEqual(result["rank"],2)
                with patch.object(arena.time,"monotonic",return_value=arena.rooms[code]["end"]+1):
                    final = player("answer",guest,pos=1,choice=0)
                    self.assertEqual(final["phase"],"finished")
                    self.assertEqual([p["total"] for p in final["standings"]],[90,73.33])
                    self.assertEqual(final["leaders"], [["Host",1],["Guest",2]])
                    self.assertEqual([(r["rank"], r["accuracy"], r["color"]) for r in final["standings"]],
                                     [(1,100,"#ac91ff"), (2,67,"#1144cc")])
            finally:
                server.shutdown()


if __name__ == "__main__":
    unittest.main()
