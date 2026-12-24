"""packaged_case_expect.py and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import unittest

import packaged_case_expect as expect
import packaged_case_linux as linux
import packaged_case_windows as windows
import packaged_work_expect as work

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent / "src"
STORE, PANEL, COLONY, PROFILE = [(SOURCE / name).read_text(encoding="utf-8") for name in ("casebook.gd", "casebook_panel.gd", "colony_panel.gd", "profile.gd")]
PARITY = json.loads((HERE / "fixtures" / "casebook-parity.json").read_text(encoding="utf-8"))
NAMES = list(expect.START)


def steps(part=None):
    return [step for run in ([part] if part else ("first", "restart")) for step in expect.FIXTURE[run]]


ALL = [step["saves"] for step in steps() if "saves" in step]


def go(*effects, profile=None):
    for effect in effects:
        profile = expect.after(effect, profile, None, 0)
    return profile


def named(given):
    """An input of the shared evidence, as this journey writes it."""
    return " ".join(given.values()) if given["do"] in ("act", "end") else given["do"]


class Story(unittest.TestCase):
    def test_every_state_goes_where_electron_goes(self):
        moved = 0
        for state in PARITY["states"]:
            row = dict(zip(NAMES, state["row"]))
            for given, (_said, next_) in zip(PARITY["inputs"], state["gives"]):
                want = dict(zip(NAMES, PARITY["states"][next_]["row"]))
                try:
                    got = expect.step(row, named(given))
                except AssertionError:
                    self.assertEqual(want, row, (row, given))
                else:
                    self.assertEqual(got, want, (row, given))
                    moved += got != row
        self.assertEqual(moved, 399)

    def test_the_words_told_are_electrons(self):
        said = set(PARITY["said"])
        told = {step["status"] for step in steps()} - {steps()[0]["status"]}
        self.assertEqual(told - said, {"Starting over erases only the case. Press again to confirm."})
        self.assertEqual(len(told), 19)  # The seventeen savings, one wrong pick and one question.
        for step in steps():
            if "saves" in step and not step["saves"].startswith("end"):
                self.assertTrue(step["status"] in STORE or any(row["found"] in step["status"] for lead in expect.STORY["leads"] for row in lead["steps"]), step["name"])

    def test_the_scene_is_electrons_with_junes_voice(self):
        electron = (HERE.parents[2] / "src" / "core" / "casebook.js").read_text(encoding="utf-8")
        for line in STORE[STORE.index("static func scene"):STORE.index("## Takes the move")].split('"')[1::2]:
            self.assertTrue(f"'{line}'" in electron or line == "A woman in a paper crown lowers her sign. She has June’s voice.", line)


class Fixture(unittest.TestCase):
    def test_what_it_saves(self):
        self.assertEqual([[step["saves"] for step in steps(part) if "saves" in step] for part in ("first", "restart")],
                         [["act hypernet", "act nexus", "act residential", "act midnight train", "act backrooms window", "act archive",
                           "act mall", "act industrial mirror", "act observatory 0013", "act engineering", "act dreamscape board",
                           "act botanical", "end market", "shelve"], ["reopen", "end garden", "reset"]])
        self.assertEqual(sum(step["times"] for step in steps()), 63)

    def test_every_key_is_one_every_rehearsal_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down"), step["name"])
            self.assertEqual(len(windows.journeys.Desk.presses(expect, step)), step["times"], step["name"])

    def test_the_buttons_are_the_pages(self):
        story = {row["label"] for lead in expect.STORY["leads"] for row in lead["steps"]}
        story |= {option["label"] for lead in expect.STORY["leads"] for row in lead["steps"] for option in row["options"] or []}
        story |= {ending[0] for ending in expect.STORY["endings"].values()}
        self.assertIn('ui._btn("Open the casebook"', COLONY)
        for step in steps():
            if step["focus"] not in ("picker", "district picker", "Colony simulation", "Start the colony clock", "Open the casebook") and step["focus"] not in story:
                self.assertIn(f'"{step["focus"]}"', PANEL + STORE, step["name"])

    def test_picking_wrong_and_asking_to_start_over_save_nothing(self):
        quiet = {step["name"]: step for step in steps() if step["key"] == "Return" and "saves" not in step}
        self.assertEqual(quiet["pick a wrong poster"]["status"], "Not that one. Nothing is lost; look again.")
        self.assertEqual(quiet["ask to start over"]["focus"], "Erase the case’s progress")


class Rule(unittest.TestCase):
    def test_every_step_can_start_from_what_the_app_wrote(self):
        # The app writes every number with a point, so a saved 1 is read here as 1.0.
        plain = pointed = None
        for effect in ALL:
            plain, pointed = go(effect, profile=plain), go(effect, profile=pointed)
            self.assertEqual(plain, pointed, effect)
            pointed = json.loads(json.dumps(pointed), parse_int=float)

    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(go(*ALL)), {"leads": 3, "endings": 2})

    def test_only_the_cases_part_ever_changes(self):
        for done in range(1, len(ALL) + 1):
            profile = go(*ALL[:done])
            self.assertEqual({key: value for key, value in profile.items() if key != "casebook"}, work.EMPTY, ALL[done - 1])
        self.assertNotIn("casebook", PROFILE)  # Nor in a new profile of the app.

    def test_putting_it_away_loses_nothing(self):
        there, back = go(*ALL[:13]), go(*ALL[:15])
        self.assertEqual(there, back)
        self.assertEqual((back["casebook"]["ending"], back["casebook"]["rode"]), ("market", 1))

    def test_what_the_rule_was_given_stays_as_it_was(self):
        before, start = go(*ALL[:5]), dict(expect.START)
        same = copy.deepcopy(before)
        go("act archive", profile=before)
        go("act hypernet")["casebook"]["ticket"] = "lost"
        go(*ALL)["casebook"]["ticket"] = "lost"
        self.assertEqual((before, expect.START), (same, start))

    def test_a_step_out_of_place_is_refused(self):
        for wrong in (["act nexus"], ["act hypernet", "act hypernet"], ["reopen"], ["end market"], ["shelve", "act hypernet"], ["burn"], [*ALL[:3], "act midnight comet"]):
            with self.assertRaises(AssertionError, msg=wrong):
                go(*wrong)

    def test_the_end_is_not_told_of_another_profile(self):
        for wrong in (go(*ALL[:-1]), {**go(*ALL), "tasks": [1]}, {**go(*ALL), "colony": {}}):
            with self.assertRaises(AssertionError):
                expect.told(wrong)


class Runs(unittest.TestCase):
    def test_every_run_holds_the_same_journey(self):
        self.assertEqual((linux.SAVES, linux.Case.word, linux.Case.after), (17, "case", expect.after))
        rule, saves, told, desk, parts = windows.JOURNEYS["case"]
        self.assertEqual((rule, saves, desk, parts), (expect, 17, windows.journeys.Desk, ("first", "restart", "")))
        self.assertEqual(told(None, go(*ALL)), {"leads": 3, "endings": 2})


if __name__ == "__main__":
    unittest.main()
