"""packaged_story_expect.py and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import re
import time
import unittest

import packaged_story_expect as expect
import packaged_story_linux as linux
import packaged_story_windows as windows
import packaged_work_expect as work

PANEL = (Path(__file__).resolve().parents[1] / "src" / "crossroads_panel.gd").read_text(encoding="utf-8")
STORE = (Path(__file__).resolve().parents[1] / "src" / "crossroads.gd").read_text(encoding="utf-8")


def go(*effects, profile=None, found=None):
    for effect in effects:
        profile = expect.after(effect, profile, found or {}, time.time())
    return profile


def steps(part=None):
    return [step for run in ([part] if part else ("first", "restart")) for step in expect.FIXTURE[run]]


def typed(part, saves):
    """The words of each box filled for a saving: a run of typing and Return in one kind of box after a Tab."""
    rows = steps(part)
    end = next(at for at, step in enumerate(rows) if step.get("saves") == saves)
    start = max([at for at, step in enumerate(rows[:end]) if "saves" in step], default=0)
    boxes = []
    where = ""  # What had the focus when the step's key was pressed.
    for step in rows[start:end]:
        if step["key"] in ("type", "Return") and where in ("LineEdit", "TextEdit"):
            boxes[-1] += step.get("text", "\n")
        else:
            boxes.append("")
        where = step["focus"]
    return [box for box in boxes if box]


class Fixture(unittest.TestCase):
    def test_what_it_saves(self):
        self.assertEqual([[step["saves"] for step in steps(part) if "saves" in step] for part in ("first", "restart")], [list(expect.ALL[:5]), list(expect.ALL[5:])])

    def test_what_is_typed_is_what_is_kept(self):
        self.assertEqual(typed("first", "universe"), [expect.HOME])
        self.assertEqual(typed("first", "oren"), [expect.CAST[0]])
        self.assertEqual(typed("first", "mira"), expect.CAST)  # The first name again, refused, then the second.
        self.assertEqual(typed("first", "draft"), [expect.ENTRY, expect.FIRST])
        self.assertEqual(typed("restart", "branch"), [expect.BRANCH])
        self.assertEqual(typed("restart", "redraft")[0] + expect.FIRST, expect.SECOND)

    def test_the_second_character_of_one_name_is_refused_and_saves_nothing(self):
        said = next(step for step in steps("first") if step["status"].startswith("That character"))
        self.assertNotIn("saves", said)
        self.assertEqual((said["key"], said["focus"]), ("Return", "Add fictional character"))

    def test_nothing_is_approved_before_its_review(self):
        for part, saves, words in (("first", "canon", (expect.FIRST, "Shared with oren")), ("restart", "recanon", (expect.SECOND, "Shared with oren", "Shared with mira")),
                                   ("restart", "branch", ("New universe: ebb",)), ("restart", "home", ("Now in tidewater",))):
            rows = steps(part)
            at = next(at for at, step in enumerate(rows) if step.get("saves") == saves)
            seen = next(step for step in reversed(rows[:at]) if "shows" in step)
            self.assertEqual(rows[at - 1]["title"], seen["title"], saves)
            for word in words:
                self.assertIn(word, "\n".join(seen["shows"]), saves)

    def test_only_the_first_character_can_look_up_the_first_version(self):
        old = [step["shows"] for step in steps("restart") if step["title"].endswith("Previously Shared Revisions") and "shows" in step]
        self.assertEqual(old, [[f"r1 · {expect.ENTRY}\n{expect.FIRST}"], ["No previously shared revisions are retained."]])

    def test_every_key_is_one_every_rehearsal_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "space", "type"), step["name"])
            self.assertEqual(len(windows.journeys.Desk.presses(expect, step)), step["times"], step["name"])

    def test_the_words_come_from_the_page(self):
        for words in {step["status"] for step in steps() if step["key"] == "Return" and step["title"].startswith("CROSSROADS")} - {steps()[0]["status"]}:
            self.assertTrue(f'"{words}"' in PANEL + STORE, words)
        for words in {step["title"] for step in steps() if step["title"].startswith("CROSSROADS")} - {"CROSSROADS · draft", "CROSSROADS · canon"}:
            self.assertIn(f'"{words}"', PANEL)
        self.assertIn('"CROSSROADS · " + str(row.status)', PANEL)


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(go(*expect.ALL)), {"universes": 2, "characters": 2, "revisions": 4, "refused": 1})

    def test_a_draft_leaves_canon_alone(self):
        before, drafted = go(*expect.ALL[:6]), go(*expect.ALL[:7])
        entry = drafted["crossroads"]["universes"][1]["entries"][0]
        self.assertEqual(entry["canon"], before["crossroads"]["universes"][1]["entries"][0]["canon"])
        self.assertEqual(entry["draft"]["body"], expect.SECOND)

    def test_an_approval_uses_up_its_draft(self):
        waiting = [[entry["draft"].get("revision", 0) for world in go(*expect.ALL[:done])["crossroads"]["universes"] for entry in world["entries"]] for done in range(4, 10)]
        self.assertEqual(waiting, [[1], [0], [0, 0], [0, 2], [0, 0], [0, 0]])

    def test_the_original_changes_only_when_the_entry_comes_home(self):
        home = [go(*expect.ALL[:done])["crossroads"]["universes"][0] for done in (5, 6, 7, 8, 9)]
        self.assertEqual(home[:4], [home[0]] * 4)
        self.assertEqual([row["characters"] for row in home[4]["entries"][0]["canon"]], [[1], [1, 2]])

    def test_the_branch_remembers_where_the_two_agreed(self):
        links = [go(*expect.ALL[:done])["crossroads"]["universes"][1]["origin"] for done in (6, 7, 8, 9)]
        self.assertEqual([(row["universe"], row["entries"][0]["at"], row["entries"][0]["home_at"]) for row in links], [(1, 1, 1)] * 3 + [(1, 2, 2)])

    def test_a_saving_out_of_order_or_unknown_is_refused(self):
        for done, effect in ((0, "oren"), (1, "universe"), (1, "mira"), (3, "canon"), (4, "branch"), (6, "recanon"), (7, "home"), (9, "home"), (9, "more")):
            with self.assertRaises(AssertionError, msg=(done, effect)):
                go(effect, profile=go(*expect.ALL[:done]))

    def test_another_notebook_before_a_saving_is_refused(self):
        before = go(*expect.ALL[:8])
        before["crossroads"]["universes"][0]["entries"][0]["canon"][0]["body"] = "rings"
        with self.assertRaises(AssertionError):
            go("home", profile=before)

    def test_a_saved_number_for_a_switch_is_refused(self):
        before = go("universe")
        found = go("oren", profile=before)
        self.assertEqual(expect.after("oren", before, found, 0), found)
        with self.assertRaises(AssertionError):
            expect.after("oren", before, {**found, "low_effects": 0}, 0)

    def test_the_told_end_needs_every_revision_and_nothing_else_changed(self):
        end = go(*expect.ALL)
        for world in (0, 1):
            short = copy.deepcopy(end)
            short["crossroads"]["universes"][world]["entries"][0]["canon"].pop(0)
            with self.assertRaises(AssertionError):
                expect.told(short)
        with self.assertRaises(AssertionError):
            expect.told({**end, "notes": {"bell": "rings"}})

    def test_the_rule_never_hands_out_its_own_rows(self):
        go(*expect.ALL)["crossroads"]["universes"][0]["characters"].clear()
        self.assertEqual(len(go(*expect.ALL)["crossroads"]["universes"][1]["characters"]), 2)
        self.assertEqual(json.loads(json.dumps(expect.worlds(9))), expect.worlds(9))

    def test_the_sizes_fit_the_notebook(self):
        limits = {name: int(value) for name, value in re.findall(r"const (MAX_\w+) := (\d+)", STORE)}
        self.assertLessEqual(max(map(len, [expect.HOME, expect.BRANCH, expect.ENTRY, *expect.CAST])), limits["MAX_NAME"])
        self.assertLessEqual(2, limits["MAX_HISTORY"])

    def test_every_app_is_held_to_this_rule(self):
        self.assertEqual((linux.Story.after, linux.Story.word, linux.SAVES), (expect.after, "story", 9))
        rule, saves, _told, desk, parts = windows.JOURNEYS["story"]
        self.assertEqual((rule, saves, desk, parts), (expect, 9, windows.journeys.Desk, ("first", "restart", "")))


if __name__ == "__main__":
    unittest.main()
