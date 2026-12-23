"""packaged_handoff_expect.py and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import tempfile
import time
import types
import unittest

from model_stand_in import COUNTS, StandIn
import packaged_handoff_expect as expect
import packaged_handoff_windows as windows
import packaged_work_expect as work

ORDER = ["note", "queue", "dispatch", "finish", "link", "hand over", "receive", "ask", "answer"]


def app(effect, before):
    """What an app would have on disk after `effect`, with new times where the rule reads them."""
    found = copy.deepcopy(work.EMPTY if before is None else before)
    stamp = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime())
    if effect in ("dispatch", "finish", "ask", "answer"):
        found["model_usage"].setdefault("days", {}).setdefault(stamp[:10], {})["changed"] = effect
    if effect in ("queue", "dispatch", "finish"):
        found["workbench"].setdefault("events", []).append({"time": stamp})
    elif effect == "receive":
        found["afterhours"]["handoffs"]["1"]["received_utc"] = stamp
    elif effect == "answer":
        found["crew_chat"] = {expect.WHO: [{"at": stamp}]}
    return found


def go(*effects, profile=None):
    for effect in effects:
        profile = expect.after(effect, profile, app(effect, profile), time.time() - 5)
    return profile


def upto(effect):
    return go(*ORDER[:ORDER.index(effect)])


class Fixture(unittest.TestCase):
    def steps(self):
        return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]

    def test_its_savings_are_the_journey_in_order(self):
        self.assertEqual([step["saves"] for step in self.steps() if "saves" in step], ORDER)
        self.assertEqual([step["saves"] for step in expect.FIXTURE["restart"] if "saves" in step], ORDER[6:])

    def test_the_last_step_and_no_other_saves_the_one_report(self):
        self.assertEqual([step.get("reports") for step in self.steps()], [None] * (len(self.steps()) - 1) + [1])
        self.assertNotIn("saves", self.steps()[-1])

    def test_every_answer_is_waited_for_without_a_key(self):
        self.assertEqual([step["saves"] for step in self.steps() if "wait" in step], list(expect.ANSWERS))
        self.assertTrue(all("key" not in step for step in self.steps() if "wait" in step))

    def test_every_key_is_one_both_rehearsals_can_send(self):
        for step in self.steps():
            if "wait" in step:
                continue
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down", "space", "ctrl+m", "type"), step["name"])
            self.assertEqual(len(windows.Handover.presses(expect, step)), step["times"], step["name"])
            self.assertGreaterEqual(step["times"], 1, step["name"])

    def test_the_typed_words_are_the_rules_words(self):
        typed = [step["text"] for step in self.steps() if step.get("key") == "type"]
        self.assertEqual(typed, [*expect.NOTE, expect.TITLE, expect.MODEL, expect.MODEL, expect.CHAT])

    def test_the_words_looked_for_on_the_report_page_are_the_reports_figures(self):
        page, = (step["shows"] for step in self.steps() if step["name"] == "open the report")
        said = json.loads(expect.report(go(*ORDER)))
        part, whole = said["departments"]["research"]["completed_model_tasks"]["providers"]["ollama"], said["provider_requests"]["providers"]["ollama"]
        self.assertIn("Ollama · local: %(tasks)d tasks · %(input)d input / %(output)d output tokens reported" % part, page)
        self.assertIn("Ollama · local: %(attempts)d attempts · %(input)d input / %(output)d output tokens reported · %(without_token_report)d without a token report" % whole, page)


class Rule(unittest.TestCase):
    def test_the_whole_journey_and_what_it_leaves(self):
        end = go(*ORDER)
        model = StandIn()
        model.posts = list(expect.POSTS)
        self.assertEqual(expect.told(end, model), {"handoff": "research to engineering", "reports": 1, "task_tokens": [7, 3],
                                                   "requests": 2, "request_tokens": [14, 6]})
        for posts, others in ((expect.POSTS[:1], []), (expect.POSTS + expect.POSTS[1:], []), (expect.POSTS[::-1], []), (expect.POSTS, [("GET", "/")])):
            model.posts, model.others = posts, others
            with self.assertRaises(AssertionError):
                expect.told(end, model)

    def test_the_reports_figures_are_the_counts_of_what_was_answered(self):
        end = go(*ORDER)
        spent, = (cells["ollama"] for cells in end["model_usage"]["days"].values())
        self.assertEqual(spent, {"attempts": 2, "reported": 2, "input": 2 * COUNTS["input"], "output": 2 * COUNTS["output"]})
        said = json.loads(expect.report(end))
        self.assertEqual(said["provider_requests"]["utc_dates"], list(end["model_usage"]["days"]))
        self.assertEqual(said["provider_requests"]["providers"], {"ollama": {"attempts": 2, "without_token_report": 0, "input": 14, "output": 6}})
        self.assertEqual({name: row["completed_model_tasks"]["completed"] for name, row in said["departments"].items()},
                         {"creative": 0, "engineering": 0, "operations": 0, "research": 1})
        self.assertEqual(said["departments"]["engineering"]["handoffs"]["received"], 1)

    def test_the_report_names_nothing_that_is_private(self):
        text = expect.report(go(*ORDER))
        for word in (expect.WHO, expect.MODEL, expect.TITLE, *expect.NOTE, expect.CHAT, "fixed answer", expect.ORDER[:20]):
            self.assertNotIn(word, text)

    def test_a_chat_that_crosses_midnight_is_told_on_two_dates(self):
        end = go(*ORDER)
        (day, cells), = end["model_usage"]["days"].items()
        end["model_usage"]["days"] = {"2099-01-01": cells, day: cells}
        self.assertEqual(json.loads(expect.report(end))["provider_requests"]["utc_dates"], [day, "2099-01-01"])

    def test_the_handoff_covers_the_result_with_its_counts_as_the_file_gives_them_back(self):
        row = go(*ORDER[:6])["afterhours"]["handoffs"]["1"]
        result = upto("hand over")["workbench"]["tasks"][0]["result"]
        self.assertNotEqual(row["revision"], work.digest([1, expect.TITLE, "model", expect.WHO, result]))
        # The app writes a number it has read from its file with a decimal point.
        text = json.dumps([1, expect.TITLE, "model", expect.WHO, result], sort_keys=True, separators=(",", ":"))
        self.assertIn('"usage":{"input":7,"output":3}', text)
        self.assertEqual(row["revision"], expect.sha(text.replace('"usage":{"input":7,"output":3}', '"usage":{"input":7.0,"output":3.0}')))

    def test_nothing_is_done_out_of_its_order(self):
        for effect, before in (("note", go("note")), ("queue", copy.deepcopy(work.EMPTY)), ("dispatch", go("note", "queue", "dispatch")),
                               ("finish", go("note", "queue")), ("hand over", go("note", "queue", "dispatch", "finish")), ("ask", go(*ORDER))):
            with self.assertRaises((AssertionError, LookupError), msg=effect):
                expect.after(effect, before, app(effect, before), time.time() - 5)

    def test_an_answer_is_over_only_once_it_is_saved(self):
        for effect in expect.ANSWERS:
            before = upto(effect)
            only_counted = copy.deepcopy(before)
            only_counted["model_usage"]["days"] = {}
            self.assertFalse(expect.answered(before, only_counted), effect)
            self.assertTrue(expect.answered(before, go(effect, profile=before)), effect)

    def test_the_task_sends_the_note_and_the_chat_does_not(self):
        task, chat = (json.loads(sent)["messages"] for _path, _headers, sent in expect.POSTS)
        self.assertTrue(task[1]["content"].endswith("\n" + expect.NOTE[1]))
        self.assertEqual(chat[1]["content"], expect.CHAT)
        for messages in (task, chat):
            self.assertNotIn(expect.NOTE[0], json.dumps(messages))
            self.assertNotIn(expect.TITLE, json.dumps(messages))


class Report(unittest.TestCase):
    """The shared check of a saved report, given this journey's text in place of the work journey's."""

    def test_a_saved_report_must_be_this_journeys_text(self):
        text = expect.report(go(*ORDER))
        for root in ("godot", "Godot"):
            with tempfile.TemporaryDirectory() as tmp:
                folder = Path(tmp, root, "app_userdata", "LIMINAL OS Godot", "afterhours-report-" + "0" * 24)
                folder.mkdir(parents=True)
                saved = folder / "operations-report.json"
                saved.write_bytes(text.encode())
                work.check_beside(Path(tmp), True, "now", root, text)
                for wrong in (text.replace('"input": 14', '"input": 7'), text + "\n", work.report()):
                    saved.write_bytes(wrong.encode())
                    with self.assertRaisesRegex(AssertionError, "not the expected one"):
                        work.check_beside(Path(tmp), True, "now", root, text)

    def test_the_windows_desk_asks_for_the_report_only_once_one_is_saved(self):
        end = go(*ORDER)
        desk = types.SimpleNamespace(rule=expect, kept=json.dumps(end).encode(), reported=False)
        self.assertIsNone(windows.Handover.report(desk))
        desk.reported = True
        self.assertEqual(windows.Handover.report(desk), expect.report(end))


if __name__ == "__main__":
    unittest.main()
