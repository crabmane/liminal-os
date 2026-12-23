"""packaged_silent_expect.py, its fixture and its stand-in's door, checked without the app."""
import copy
import json
from pathlib import Path
import re
import socket
import tempfile
import time
import unittest
from unittest import mock

from model_stand_in import StandIn
import packaged_handoff_expect as handoff
import packaged_silent_expect as expect
import packaged_silent_source_smoke as source
import packaged_silent_windows as windows
import packaged_work_expect as work

ORDER = ["note", "queue", "lose the task", "lose the message", "ask", "answer"]


def app(effect, before):
    """What an app would have on disk after `effect`, with new times where the rule reads them."""
    found = copy.deepcopy(work.EMPTY if before is None else before)
    stamp = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime())
    if effect in ("lose the task", "lose the message", "ask", "answer"):
        found["model_usage"].setdefault("days", {}).setdefault(stamp[:10], {})["changed"] = effect
    for _ in range({"queue": 1, "lose the task": 2}.get(effect, 0)):
        found["workbench"].setdefault("events", []).append({"time": stamp})
    if effect == "answer":
        found["crew_chat"] = {expect.WHO: [{"at": stamp}]}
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

    def test_its_savings_are_the_journey_in_order_and_the_restart_saves_nothing(self):
        self.assertEqual([step["saves"] for step in self.steps() if "saves" in step], ORDER)
        self.assertFalse([step for step in expect.FIXTURE["restart"] if "saves" in step])

    def test_the_model_is_started_after_both_losses_and_before_anything_is_sent(self):
        seen = [step.get("fails") or step.get("late") or step.get("saves") for step in self.steps()]
        self.assertEqual([what for what in seen if what in ("task", "message", "model", "ask")], ["task", "message", "model", "ask"])

    def test_the_message_is_typed_once_and_approved_twice(self):
        typed = [step["text"] for step in self.steps() if step.get("key") == "type"]
        self.assertEqual(typed, ["lamp", "glow", handoff.TITLE, "tiny", "tiny", expect.CHAT])
        steps = expect.FIXTURE["first"]
        started = next(index for index, step in enumerate(steps) if "late" in step)
        self.assertNotIn("type", [step.get("key") for step in steps[started:]])
        self.assertEqual(sum(step["focus"] == "Approve and send once" for step in steps[started:]), 1)

    def test_the_sentence_is_looked_for_on_the_page_each_time(self):
        places = [step["name"] for step in self.steps() if expect.SAID in step.get("shows", [])]
        self.assertEqual(places, ["approve the task with nothing there", "approve the message with nothing there", "start the model", "open the failed task"])
        self.assertEqual(sum("fails" in step and expect.CHAT in step["shows"] for step in self.steps()), 1)

    def test_every_key_is_one_both_rehearsals_can_send(self):
        for step in self.steps():
            if "wait" in step or "late" in step:
                self.assertNotIn("key", step)
                self.assertEqual(windows.Unanswered.presses(expect, step), [], step["name"])
                continue
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down", "space", "ctrl+m", "type"), step["name"])
            self.assertEqual(len(windows.Unanswered.presses(expect, step)), step["times"], step["name"])
            self.assertGreaterEqual(step["times"], 1, step["name"])


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(go(*ORDER), Told), {"approved": 3, "reached": 1, "failed_tasks": 1, "answered": 1, "tried_seconds": 0})

    def test_the_seconds_tried_run_from_the_start_of_the_task_to_its_failure(self):
        rows = [{"action": "queued", "time": "2026-12-20T23:59:00"}, {"action": "model dispatch started", "time": "2026-12-20T23:59:45"},
                {"action": "failed", "time": "2026-12-20T23:59:51"}]
        self.assertEqual(expect.tried(rows), 6)
        rows[1]["time"], rows[2]["time"] = "2026-12-20T23:59:58", "2026-12-21T00:00:03"
        self.assertEqual(expect.tried(rows), 5)
        for wrong in ("2026-12-21T00:00:28", "2026-12-20T23:59:50"):
            rows[2]["time"] = wrong
            with self.assertRaises(AssertionError, msg=wrong):
                expect.tried(rows)

    def test_a_lost_task_keeps_the_sentence_and_two_lines_of_history_and_no_counts(self):
        before = upto("lose the task")
        now = go("lose the task", profile=before)
        task, = now["workbench"]["tasks"]
        self.assertEqual((task["state"], task["result"]), ("failed", {"error": expect.SAID}))
        self.assertEqual([row["action"] for row in now["workbench"]["events"]], ["queued", "model dispatch started", "failed"])
        self.assertEqual([cells["ollama"] for cells in now["model_usage"]["days"].values() if "ollama" in cells],
                         [{"attempts": 1, "reported": 0, "input": 0, "output": 0}])
        self.assertEqual((now["notes"], now["crew_chat"]), (before["notes"], {}))

    def test_a_lost_message_leaves_only_a_counted_attempt(self):
        before = upto("lose the message")
        now = go("lose the message", profile=before)
        self.assertEqual({key for key in now if now[key] != before[key]}, {"model_usage"})

    def test_a_task_cannot_be_lost_twice_and_nothing_is_asked_after_the_answer(self):
        with self.assertRaises(AssertionError):
            go("lose the task", profile=upto("lose the message"))
        with self.assertRaises(AssertionError):
            go("ask", profile=go(*ORDER))

    def test_the_general_sentence_a_second_turn_or_a_missing_attempt_is_not_the_told_end(self):
        end = go(*ORDER)
        vague, twice, short = copy.deepcopy(end), copy.deepcopy(end), copy.deepcopy(end)
        vague["workbench"]["tasks"][0]["result"]["error"] = "The model request failed, was redirected, or timed out."
        twice["crew_chat"][expect.WHO] *= 2
        for cells in short["model_usage"]["days"].values():
            cells["ollama"]["attempts"] -= 1
        for wrong in (vague, twice, short):
            with self.assertRaises(AssertionError):
                expect.told(wrong, Told)

    def test_a_request_too_many_is_not_the_told_end(self):
        class More(Told):
            posts = expect.POSTS * 2
        with self.assertRaises(AssertionError):
            expect.told(go(*ORDER), More)
        self.assertEqual([json.loads(body)["messages"][-1]["content"] for _path, _strange, body in expect.POSTS], [expect.CHAT])

    def test_a_task_is_failed_only_when_the_file_says_so(self):
        for raw in (None, b"", b"{", b"{}", b'{"workbench": {}}', b'{"workbench": {"tasks": [{"state": "running"}]}}'):
            self.assertFalse(expect.failed(raw), raw)
        self.assertTrue(expect.failed(b'{"workbench": {"tasks": [{"state": "failed"}]}}'))


class Desk:
    """As much of a desk as the added steps use."""

    def __init__(self, model, found=()):
        self.model, self.done, self.waiting, self.found = model, [], True, list(found)

    def send(self, step):
        self.done.append(step["name"])

    def saved(self):
        return self.found.pop(0) if len(self.found) > 1 else self.found[0]

    def wait(self, done):
        for _ in range(20):
            if done():
                return
        self.done.append("gave up")


class Unanswered(expect.Alone, Desk):
    pass


class Steps(unittest.TestCase):
    def setUp(self):
        # Any free port: the app is not here, and a person's own model server may be.
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            self.address = probe.getsockname()

    def test_a_lost_task_is_waited_for_until_it_is_saved_as_failed(self):
        states = [json.dumps({"workbench": {"tasks": [{"state": state}]}}).encode() for state in ("running", "running", "failed")]
        desk = Unanswered(None, states)
        desk.send({"name": "approve", "fails": "task"})
        desk.wait(lambda: True)
        self.assertEqual((desk.done, desk.found), (["approve"], states[2:]))

    def test_a_lost_message_is_given_its_time_and_the_next_step_is_not(self):
        desk = Unanswered(None)
        with mock.patch.object(expect.time, "sleep") as slept:
            desk.send({"name": "approve", "fails": "message"})
            desk.wait(lambda: True)
            slept.assert_called_once_with(desk.silence)
            desk.send({"name": "next"})
            desk.wait(lambda: True)
            slept.assert_called_once()

    def test_windows_gets_no_longer_than_the_other_steps_and_longer_than_the_apps_own_limit(self):
        source = (Path(expect.__file__).resolve().parents[1] / "src" / "crew_chat.gd").read_text(encoding="utf-8")
        own = float(re.search(r"const LOCAL_CONNECT := ([\d.]+)", source)[1])
        self.assertTrue(own < expect.LONGEST < windows.Quarters.patience)
        self.assertTrue(expect.LONGEST < windows.Unanswered.silence < 30)
        self.assertEqual(windows.Unanswered.patience, windows.Quarters.patience)

    def test_the_stand_in_is_not_there_until_its_step(self):
        model = StandIn(address=self.address)
        model.alone()
        model.stop()  # Nothing to stop yet, and no harm.
        desk = Unanswered(model)
        desk.send({"name": "start", "late": "model"})
        try:
            self.assertEqual((desk.done, desk.waiting), ([], False))
            with self.assertRaises(SystemExit):
                StandIn(address=self.address).alone()
        finally:
            model.stop()
        model.alone()

    def test_the_door_starts_the_stand_in_when_asked_and_stops_it(self):
        model = StandIn(address=self.address)
        with tempfile.TemporaryDirectory() as folder, source.Door(model, folder):
            self.assertIsNone(model.server)
            (Path(folder) / "start").touch()
            deadline = time.monotonic() + 5
            while not (Path(folder) / "started").exists() and time.monotonic() < deadline:
                time.sleep(0.01)
            self.assertIsNotNone(model.server)
        self.assertIsNone(model.server)


if __name__ == "__main__":
    unittest.main()
