import json
import os
import sys
import tempfile
import time
import unittest
from datetime import datetime
from email.utils import formatdate
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import collect as c

NOW = time.time()


def feed(*items):
    return ("<?xml version='1.0' encoding='utf-8'?><rss><channel>" + "".join(
        f"<item><title><![CDATA[{t}]]></title><link>{u}</link><description>{d}</description><pubDate>{formatdate(NOW - age)}</pubDate></item>"
        for t, u, d, age in items) + "</channel>").encode()  # </rss> is missing on purpose


def art(outlet, title, lean="OTHER"):
    return {"o": outlet, "l": lean, "t": title, "d": "", "u": f"https://x.kr/{outlet}/{hash(title)}", "a": int(NOW)}


class Feeds(unittest.TestCase):
    def test_reads_and_filters(self):
        got = c.parse_feed("가", "OTHER", feed(
            ("국회, 예산안 &amp; 세법 처리", "https://x.kr/1", "&lt;p&gt;본문 &amp;amp; 내용&lt;/p&gt;", 60),
            ("프로야구 개막전 결과", "https://x.kr/2", "", 60),
            ("이틀 전에 나온 소식입니다", "https://x.kr/3", "", 200000),
            ("링크가 이상한 기사입니다", "javascript:alert(1)", "", 60)), NOW)
        self.assertEqual([a["t"] for a in got], ["국회, 예산안 & 세법 처리"])
        self.assertEqual(got[0]["d"], "본문 & 내용")

    def test_falls_back_to_google(self):
        def get(url):
            if "google" in url:
                return feed(("새 정책을 발표했다 - 가", "https://news.google.com/a", "", 60))
            raise OSError("closed")
        got = c.read_outlet(("가", "OTHER", "https://x.kr/rss", "x.kr"), NOW, get)
        self.assertEqual(got[0]["t"], "새 정책을 발표했다")

    def test_korean_times(self):
        self.assertEqual(c.when("2026-12-23 06:00:00"), c.when("Wed, 23 Dec 2026 06:00:00 +0900"))
        self.assertIsNone(c.when("어제"))


class Groups(unittest.TestCase):
    def test_same_event(self):
        arts = [art("가", "국회 본회의 예산안 처리 통과"), art("나", "예산안 국회 본회의 통과 처리"), art("다", "동해안 규모 4 지진 발생")]
        arts += [art("라", f"전혀 다른 소식 {w}") for w in ("항만 물류", "농산물 가격", "철도 개통")]
        sizes = sorted(len(g) for g in c.group(arts))
        self.assertEqual(sizes[-1], 2 if len(sizes) == 5 else sizes[-1])
        together = next(g for g in c.group(arts) if any(a["o"] == "가" for a in g))
        self.assertEqual({a["o"] for a in together}, {"가", "나"})


class Brief(unittest.TestCase):
    def test_answer_is_checked(self):
        s = c.Story([art("가", "예산안 통과", "LEFT"), art("나", "예산안 처리", "RIGHT")])
        items = c.to_items([
            {"groups": [1], "section": "must", "title": "예산안", "line": "", "differ": "", "facts": [
                {"text": "한 곳", "src": [1]}, {"text": "두 곳", "src": [1, 2]}, {"text": "없는 기사", "src": [9]}]},
            {"groups": [7], "title": "지어낸 소식", "facts": [{"text": "x", "src": [1]}]}], c.choose([s]))
        self.assertEqual(len(items), 1)
        self.assertEqual([(f["t"], f["ok"]) for f in items[0]["f"]], [("두 곳", True), ("한 곳", False)])

    def test_one_failed_batch_does_not_lose_the_rest(self):
        stories = [c.Story([art("가", f"소식 {i}"), art("나", f"소식 {i}")]) for i in range(20)]
        asked = []

        def ask(key, prompt, state, month, *rest, **more):
            asked.append(prompt)
            state["spent"] = {month: .01}
            n = prompt.count("## 묶음")
            if n == c.BATCH:
                raise RuntimeError("broken answer")
            return [{"groups": [g], "title": "제목", "facts": [{"text": "사실", "src": [g * 2]}]} for g in range(1, n + 1)]
        real, c.ask = c.ask, ask
        try:
            state = {}
            c.summarize("k", stories, state, NOW)
        finally:
            c.ask = real
        self.assertEqual(len(asked), 2)
        self.assertEqual(len(state["brief"]["items"]), 8)

    def test_a_broken_answer_is_asked_for_once_more(self):
        with mock.patch.object(c, "ask", side_effect=[c.BadAnswer("x"), ["ok"]]):
            self.assertEqual(c.ask_again("k"), ["ok"])
        with mock.patch.object(c, "ask", side_effect=c.BadAnswer("x")) as ask, self.assertRaises(c.BadAnswer):
            c.ask_again("k")
        self.assertEqual(ask.call_count, 2)

    def test_claims_are_balanced_and_sourced(self):
        left, right = {1: art("가", "[사설] 하나", "LEFT")}, {101: art("나", "[사설] 둘", "RIGHT")}
        show = {"u": "https://www.youtube.com/watch?v=abcdef"}
        got = c.to_claims([
            {"topic": "쟁점", "left": ["a", "b"], "leftSrc": [0, 1], "right": ["c"], "rightSrc": [0, 101]},
            {"topic": "근거 없음", "left": ["a"], "leftSrc": [9], "right": ["c"], "rightSrc": [101]}], show, left, right)
        self.assertEqual(len(got), 1)
        self.assertEqual((got[0]["l"], got[0]["r"]), (["a"], ["c"]))
        self.assertEqual([s["o"] for s in got[0]["ls"]], [c.SHOW, "가 사설"])
        self.assertEqual([s["o"] for s in got[0]["rs"]], ["나 사설"])

    def test_todays_show_waits_until_ten(self):
        at = lambda h: datetime(2026, 12, 23, h, tzinfo=c.KST).timestamp()
        xml = "".join(f"<entry><yt:videoId>{i}</yt:videoId><title>{t}</title><published>{p}</published></entry>" for i, t, p in (
            ("today1", "뉴스공장 12월 23일", "2026-12-23T07:05:00+09:00"), ("yester", "뉴스공장 12월 22일", "2026-12-22T07:05:00+09:00"), ("short1", "뉴스공장 쇼츠", "2026-12-22T09:00:00+09:00")))
        self.assertEqual([v["id"] for v in c.shows(xml, at(5))], ["yester"])
        self.assertEqual([v["id"] for v in c.shows(xml, at(12))], ["today1", "yester"])

    def test_ai_works_only_when_asked(self):
        def nothing(*a):
            raise OSError("offline")
        calls, ran = [], []
        with tempfile.TemporaryDirectory() as d, mock.patch.multiple(
                c, STATE=Path(d, "state.json"), OUT=Path(d, "data.json"), read_outlet=nothing, fetch=nothing,
                summarize=lambda *a: calls.append("news"), two_sides=lambda *a: calls.append("sides")):
            c.STATE.write_text(json.dumps({"at": int(NOW), "articles": [art("가", "국회 예산안 통과")]}))
            for task in ("", "news", "", "sides", "anything else"):
                with mock.patch.dict(os.environ, {"GEMINI_API_KEY": "k", "AI_TASK": task}):
                    c.main()
                ran.append(json.loads(c.OUT.read_text())["ran"])
        self.assertEqual(calls, ["news", "sides"])
        self.assertEqual(ran[0], 0)
        self.assertGreaterEqual(ran[1], int(NOW))
        self.assertEqual(ran[2], ran[1])


if __name__ == "__main__":
    unittest.main()
