"""packaged_lab_expect.py and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import re
import unittest

import packaged_lab_expect as expect
import packaged_lab_linux as linux
import packaged_lab_windows as windows
import packaged_work_expect as work

SOURCE = Path(__file__).resolve().parents[1] / "src"
STORE, PANEL, COLONY = [(SOURCE / name).read_text(encoding="utf-8") for name in ("research.gd", "research_panel.gd", "colony_panel.gd")]
FOUND = json.loads((Path(__file__).resolve().parent / "fixtures" / "research-parity.json").read_text(encoding="utf-8"))["programs"]


def steps(part=None):
    return [step for run in ([part] if part else ("first", "restart")) for step in expect.FIXTURE[run]]


ALL = [step["saves"] for step in steps() if "saves" in step]


def made(program, name, version=1):
    return {"research_lab": {program: {"report": {"id": name, "version": version}}}}


def go(*effects, profile=None):
    """The profile after these effects, each new result with a name of its own."""
    for at, effect in enumerate(effects):
        profile = expect.after(effect, profile, made(effect.split()[-1], f"{at + 1:016x}"), 0)
    return profile


class Fixture(unittest.TestCase):
    def test_what_it_saves(self):
        self.assertEqual([[step["saves"] for step in steps(part) if "saves" in step] for part in ("first", "restart")],
                         [["run memory", "keep memory", "run crew", "keep crew", "run crew", "discard crew"], ["roll back memory", "roll back crew"]])
        self.assertEqual(sum(step["times"] for step in steps()), 65)

    def test_every_key_is_one_every_rehearsal_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down"), step["name"])
            self.assertEqual(len(windows.journeys.Desk.presses(expect, step)), step["times"], step["name"])

    def test_the_words_come_from_the_page(self):
        done = dict(re.findall(r'"(\w+)":"([^"]+)"', re.search(r"const DONE := (\{.*\})", PANEL)[1]))
        first = steps()[0]["status"]
        self.assertEqual({step["saves"].rsplit(" ", 1)[0].replace(" ", "_"): step["status"] for step in steps() if "saves" in step}, done)
        self.assertEqual({step["status"] for step in steps()} - {first}, set(done.values()))
        self.assertIn('ui._btn("Open the Research Lab"', COLONY)
        named = [row for program in FOUND.values() for row in (program["title"], program["artifact"])]
        for step in steps():
            words = re.match("(Run|Show the evidence for|Keep|Discard the result for|Roll back) (.+)", step["focus"])
            if words:
                self.assertIn(words[2], named, step["name"])
                self.assertIn(f'"{words[1]} "', PANEL, step["name"])

    def test_the_evidence_told_is_the_evidence_both_editions_find(self):
        shown = [line for step in steps() for line in step.get("shows", []) if "checks passed" in line]
        for id_, count in (("memory", 3), ("crew", 1)):
            row = FOUND[id_]
            told = f'{row["baseline"]}: {row["baseline_passed"]} · {row["variant"]}: {row["variant_passed"]} checks passed.'
            self.assertEqual(shown.count(told), count, id_)
        case = next(case for case in FOUND["memory"]["cases"] if case["expected"] == "marker")
        told = f'{case["label"]}: {", ".join(case["baseline"])} → {", ".join(case["variant"])} · Expected: {case["expected"]} · Source: {case["source"]}'
        self.assertIn(told, [line for step in steps("first") for line in step.get("shows", [])])

    def test_the_way_down_the_list_ends_at_the_district(self):
        atlas = json.loads((SOURCE.parent / "data" / "atlas.json").read_text(encoding="utf-8"))["districts"]
        down = next(step["times"] for step in steps() if step["key"] == "Down")
        chosen = next(step["title"] for step in steps() if step["name"] == "choose it")
        self.assertEqual(f'{atlas[down]["n"]}  {atlas[down]["name"]}', chosen)
        self.assertEqual(atlas[0]["id"], "nexus")  # Where the app starts, and so where the list opens.


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(go(*ALL)), {"results": 1, "kept": 0})

    def test_only_the_labs_part_ever_changes(self):
        for done in range(1, len(ALL) + 1):
            profile = go(*ALL[:done])
            self.assertEqual({key: value for key, value in profile.items() if key != "research_lab"}, work.EMPTY, ALL[done - 1])
        self.assertNotIn("research_lab", work.EMPTY)
        self.assertNotIn("research_lab", (SOURCE / "profile.gd").read_text(encoding="utf-8"))  # Nor in a new profile of the app.

    def test_a_kept_result_outlives_a_new_one_and_its_discarding(self):
        kept = [go(*ALL[:done])["research_lab"]["crew"]["kept"]["id"] for done in (4, 5, 6)]
        self.assertEqual(kept, [f"{3:016x}"] * 3)
        self.assertEqual(go(*ALL[:5])["research_lab"]["crew"]["report"]["id"], f"{5:016x}")
        self.assertNotIn("report", go(*ALL[:6])["research_lab"]["crew"])

    def test_a_rollback_takes_the_kept_result_only(self):
        self.assertEqual(go(*ALL[:7])["research_lab"]["memory"], {"report": {"id": f"{1:016x}", "version": 1}})
        self.assertNotIn("crew", go(*ALL)["research_lab"])

    def test_a_result_needs_a_name_of_its_own(self):
        before = go("run memory", "keep memory", "run crew")
        for name in ("", "7", "Z" * 16, f"{1:016x}", f"{3:016x}", f"{9:016x}\n", f"{9:017x}"):
            with self.assertRaises(AssertionError, msg=name):
                expect.after("run crew", before, made("crew", name), 0)

    def test_the_version_is_the_apps_and_not_taken_from_the_file(self):
        self.assertIn(f"const VERSION := {expect.VERSION}\n", STORE)
        self.assertEqual(expect.after("run crew", None, made("crew", f"{9:016x}", 2), 0)["research_lab"]["crew"]["report"]["version"], 1)

    def test_what_the_rule_was_given_stays_as_it_was(self):
        before = go(*ALL[:5])
        same, empty = copy.deepcopy(before), copy.deepcopy(work.EMPTY)
        expect.after("discard crew", before, {}, 0)
        go("run crew")
        self.assertEqual((before, work.EMPTY), (same, empty))

    def test_an_unknown_step_is_refused(self):
        with self.assertRaises(AssertionError):
            go("run crew", "burn crew")

    def test_the_end_is_not_told_of_another_profile(self):
        for wrong in (go(*ALL[:7]), go(*ALL[:6]), {**go(*ALL), "tasks": [1]}, {**go(*ALL), "colony": {}}):
            with self.assertRaises(AssertionError):
                expect.told(wrong)


class Runs(unittest.TestCase):
    def test_every_run_holds_the_same_journey(self):
        self.assertEqual((linux.SAVES, linux.Lab.word, linux.Lab.after), (8, "lab", expect.after))
        rule, saves, told, desk, parts = windows.JOURNEYS["lab"]
        self.assertEqual((rule, saves, desk, parts), (expect, 8, windows.journeys.Desk, ("first", "restart", "")))
        self.assertEqual(told(None, go(*ALL)), {"results": 1, "kept": 0})


if __name__ == "__main__":
    unittest.main()
