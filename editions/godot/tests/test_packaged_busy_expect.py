"""packaged_busy_expect.py and its fixture, checked without the app."""
import copy
import http.client
import json
from pathlib import Path
import socket
import tempfile
import time
import unittest

from model_stand_in import COUNTS, StandIn
import packaged_busy_expect as expect
import packaged_busy_source_smoke as source
import packaged_busy_windows as windows
import packaged_work_expect as work

ORDER = ["hire", "allow ollama", "allow local_model", "queue", "dispatch", "finish", "ask", "fire"]
WHO, DRAWN = "crew-" + "a" * 32, "crew-" + "b" * 32


def app(effect, before):
    """What an app would have on disk after `effect`, with new times and numbers where the rule reads them."""
    found = copy.deepcopy(work.EMPTY if before is None else before)
    stamp = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime())
    if effect == "hire":
        found["custom_crew"] = {"version": 1, "members": [{"id": WHO, "revision": WHO}]}
    elif effect.startswith("allow "):
        found["agent_policy"].setdefault("audit", []).append({"utc": stamp})
        found["agent_policy"].setdefault("rules", {}).setdefault(WHO, {})["worker_epoch"] = "c" * 32
    elif effect == "fire":
        found["custom_crew"]["members"][0]["revision"] = DRAWN
        found["agent_policy"]["audit"] += [{"utc": stamp}, {"utc": stamp}]
    if effect in ("dispatch", "finish", "ask"):
        found["model_usage"].setdefault("days", {}).setdefault(stamp[:10], {})["changed"] = effect
    if effect in ("queue", "dispatch", "finish"):
        found["workbench"].setdefault("events", []).append({"time": stamp})
    return found


def go(*effects, profile=None):
    for effect in effects:
        profile = expect.after(effect, profile, app(effect, profile), time.time() - 5)
    return profile


def upto(effect):
    return go(*ORDER[:ORDER.index(effect)])


class Told:
    """A stand-in that was sent what it should have been."""
    posts, others = expect.POSTS, []


class Fixture(unittest.TestCase):
    def steps(self):
        return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]

    def test_its_savings_are_the_journey_in_order(self):
        self.assertEqual([step["saves"] for step in self.steps() if "saves" in step], ORDER)
        self.assertEqual([step["saves"] for step in expect.FIXTURE["restart"] if "saves" in step], ORDER[6:])

    def test_both_refusals_come_while_a_request_is_out_and_save_nothing(self):
        out, refused = 0, []
        for step in self.steps():
            if "refused" in step:
                self.assertEqual((out, step["key"], step["times"]), (1, "Return", 1), step["name"])
                self.assertNotIn("saves", step)
                refused.append((step["refused"], step["status"]))
            out += (step.get("saves") in expect.SENDS) - ("wait" in step or "late" in step)
        self.assertEqual(out, 0)
        self.assertEqual(refused, [(what, "Finish or cancel this reply before firing.") for what in ("task", "reply")])

    def test_the_same_keys_are_refused_and_later_open_the_review(self):
        steps = expect.FIXTURE["restart"]
        ways = [index for index, step in enumerate(steps) if step["focus"] == "Fire sub-agent"]
        self.assertEqual(len(ways), 2)
        early, late = ([(step["key"], step["times"]) for step in steps[index - 5:index + 2]] for index in ways)
        self.assertEqual(early, late)

    def test_the_late_answer_comes_after_the_cancelling_and_before_the_firing(self):
        names = [step["name"] for step in expect.FIXTURE["restart"]]
        self.assertLess(names.index("cancel the reply"), names.index("let the late answer come"))
        self.assertLess(names.index("let the late answer come"), names.index("confirm"))

    def test_every_key_is_one_both_rehearsals_can_send(self):
        for step in self.steps():
            if "wait" in step or "late" in step:
                self.assertNotIn("key", step)
                self.assertEqual(windows.Personnel.presses(expect, step), [], step["name"])
                continue
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down", "space", "ctrl+m", "type"), step["name"])
            self.assertEqual(len(windows.Personnel.presses(expect, step)), step["times"], step["name"])
            self.assertGreaterEqual(step["times"], 1, step["name"])

    def test_the_typed_words_are_the_rules_words(self):
        typed = [step["text"] for step in self.steps() if step.get("key") == "type"]
        self.assertEqual(typed, [expect.NAME, expect.TITLE, "tiny", expect.PROMPT, "tiny", expect.CHAT])


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        said = expect.told(go(*ORDER), Told)
        self.assertEqual(said, {"sub_agent": "wren", "requests": 2, "refused": ["task", "reply"], "finished": 1, "cancelled": 1, "fired": 1})

    def test_a_firing_takes_the_permissions_and_says_so_and_leaves_the_finished_task(self):
        before = upto("fire")
        now = go("fire", profile=before)
        kept, lines = len(before["agent_policy"]["audit"]), now["agent_policy"]["audit"]
        self.assertEqual(now["agent_policy"], {**before["agent_policy"], "rules": {}, "audit": lines})
        self.assertEqual(lines[:kept], before["agent_policy"]["audit"])
        self.assertEqual([(line["agent"], line["permission"], line["enabled"]) for line in lines[kept:]], [(WHO, "ollama", False), (WHO, "local_model", False)])
        self.assertEqual(now["workbench"], before["workbench"])
        self.assertEqual(now["model_usage"], before["model_usage"])
        self.assertEqual(now["custom_crew"]["members"], [{**before["custom_crew"]["members"][0], "active": False, "revision": DRAWN}])

    def test_a_firing_while_the_task_runs_is_refused_by_the_rule_too(self):
        with self.assertRaises(AssertionError):
            go("fire", profile=upto("finish"))

    def test_a_firing_that_keeps_the_revision_is_refused(self):
        before = upto("fire")
        with self.assertRaises(AssertionError):
            expect.after("fire", before, before, time.time() - 5)

    def test_nothing_is_sent_or_allowed_for_a_fired_sub_agent(self):
        gone = go(*ORDER)
        for effect in ("ask", "allow ollama", "queue"):
            with self.assertRaises(AssertionError, msg=effect):
                go(effect, profile=gone)

    def test_a_late_answer_that_was_saved_or_counted_is_not_the_told_end(self):
        end = go(*ORDER)
        turned, metered, spoken = copy.deepcopy(end), copy.deepcopy(end), copy.deepcopy(end)
        turned["crew_chat"] = {WHO: [{"answer": "late"}]}
        for cells in metered["model_usage"]["days"].values():
            cells["ollama"]["reported"] += 1
            cells["ollama"]["input"] += COUNTS["input"]
        spoken["custom_crew"]["members"][0]["active"] = True
        for wrong in (turned, metered, spoken):
            with self.assertRaises(AssertionError):
                expect.told(wrong, Told)

    def test_another_request_or_another_word_is_not_the_told_end(self):
        class More(Told):
            posts = expect.POSTS + expect.POSTS[:1]
        with self.assertRaises(AssertionError):
            expect.told(go(*ORDER), More)
        self.assertNotIn(b"wren", b"".join(body for _path, _strange, body in expect.POSTS))


class Desk:
    """As much of a desk as the two added steps use."""

    def __init__(self, model):
        self.model, self.done, self.waiting = model, [], True

    def send(self, step):
        self.done.append(step["name"])

    def take(self, _number, step):
        self.send(step)

    def wait(self, done):
        deadline = time.monotonic() + 5
        while not done() and time.monotonic() < deadline:
            time.sleep(0.01)

    def shot(self, name):
        self.done.append("picture of " + name)

    def need(self, good, message):
        if not good:
            raise AssertionError(message)


class Personnel(expect.Late, Desk):
    pass


def asking(address):
    """Send one request and hang up without waiting, as an app that cancels does."""
    line = http.client.HTTPConnection(*address, timeout=5)
    path, _strange, body = expect.POSTS[1]
    line.request("POST", path, body, {"Content-Type": "application/json"})
    return line


class Steps(unittest.TestCase):
    def setUp(self):
        # Any free port: the app is not here, and a person's own model server may be.
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            self.address = probe.getsockname()

    def test_a_refusal_needs_a_request_that_is_out(self):
        with StandIn(hold=True, address=self.address) as model:
            desk = Personnel(model)
            with self.assertRaisesRegex(AssertionError, "No request was out"):
                desk.take(1, {"name": "refuse", "refused": "task"})
            line = asking(self.address)
            desk.wait(lambda: model.posts)
            desk.take(2, {"name": "refuse", "refused": "task"})
            self.assertEqual(desk.done, ["refuse", "picture of refuse"])
            model.answer()
            self.assertEqual(json.loads(line.getresponse().read())["prompt_eval_count"], COUNTS["input"])
            line.close()

    def test_a_late_answer_is_given_to_an_app_that_hung_up(self):
        with StandIn(hold=True, address=self.address) as model:
            desk = Personnel(model)
            line = asking(self.address)
            desk.wait(lambda: model.posts)
            line.close()
            self.assertEqual(model.over, [])
            desk.send({"name": "late", "late": "answer"})
            self.assertEqual((model.over, desk.done, desk.waiting), (["/api/chat"], [], False))

    def test_the_gate_lets_an_answer_go_and_tells_that_a_request_has_come(self):
        with StandIn(hold=True, address=self.address) as model, tempfile.TemporaryDirectory() as folder, source.Gate(model, folder):
            desk = Desk(model)
            line = asking(self.address)
            desk.wait(lambda: (Path(folder) / "dispatch").exists())
            self.assertFalse((Path(folder) / "ask").exists())
            self.assertEqual(model.over, [])
            (Path(folder) / "go").touch()
            self.assertEqual(line.getresponse().status, 200)
            line.close()
            self.assertFalse((Path(folder) / "go").exists())


if __name__ == "__main__":
    unittest.main()
