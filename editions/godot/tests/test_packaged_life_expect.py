"""packaged_life_expect.py and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import unittest
from unittest import mock

import packaged_life_expect as expect
import packaged_life_linux as linux
import packaged_life_windows as windows
import packaged_work_expect as work

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent / "src"
STORE, PANEL, COLONY, PROFILE = [(SOURCE / name).read_text(encoding="utf-8") for name in ("crew_life.gd", "crew_life_panel.gd", "colony_panel.gd", "profile.gd")]
PARITY = json.loads((HERE / "fixtures" / "crew-life-parity.json").read_text(encoding="utf-8"))
OFFER = "Offer them a shared scene"
ROWS = ("a", "b", "scene", "decoration", "bench")


def steps(part=None):
    return [step for run in ([part] if part else ("first", "restart")) for step in expect.FIXTURE[run]]


ALL = [step["saves"] for step in steps() if "saves" in step]


def go(*effects, profile=None):
    for effect in effects:
        profile = expect.after(effect, profile, None, 0)
    return profile


def page(bonds):
    """What Tab meets on the page with these friendships, top to bottom, and the choice each button makes."""
    on = [("picker", None), ("picker", None), (OFFER, None)]
    for row in bonds:
        both, pair = " and ".join(name.capitalize() for name in (row["a"], row["b"])), f"{row['a']} {row['b']}"
        for part, become, caption, shown in (
                ("scene", "watched", f"Watch the scene of {both}", ("offered", "skipped")), ("scene", "skipped", f"Skip the scene of {both}", ("offered",)),
                ("decoration", "placed", f"Place the decoration of {both} at home", ("offered", "stored")), ("decoration", "stored", f"Keep the decoration of {both} in storage", ("offered", "placed")),
                ("bench", "held", f"Hold the debrief of {both}", ("offered", "skipped")), ("bench", "skipped", f"Skip the debrief of {both}", ("offered",))):
            if row[part] in shown:
                on.append((caption, f"choose {pair} {part} {become}"))
        on.append((f"Forget the friendship of {both}", f"forget {pair}"))
    return [*on, ("Back to the colony simulation", None)]


class Story(unittest.TestCase):
    def test_every_choice_leads_where_electrons_does(self):
        everybody = [row["id"] for row in PARITY["crew"]]
        changed = refused = 0
        with mock.patch.object(expect, "STARTERS", everybody):
            for walk in PARITY["walks"]:
                bonds = []
                for given, _error, rows in walk:
                    pair = sorted((given["a"], given["b"]))
                    effect = " ".join([given["do"], *pair, *([given["part"], given["to"]] if given["do"] == "choose" else [])])
                    try:
                        bonds = expect.step(bonds, effect)
                    except (AssertionError, KeyError):
                        self.assertIsNone(rows, given)
                        refused += 1
                        continue
                    changed += 1
                    self.assertEqual([[row[name] for name in ROWS] for row in bonds], rows, given)
        self.assertEqual((changed, refused), (CHANGED, 300 - CHANGED))

    def test_the_words_of_the_scenes_are_electrons(self):
        told = {(a, b): scene for a, b, scene in PARITY["scenes"]}
        shown = " ".join(" ".join(step.get("shows", [])) + step["status"] for step in steps())
        for pair in (("june", "kit"), ("june", "moss")):
            for words in (told[pair]["title"], *told[pair]["decoration"]):
                self.assertIn(words, shown)
        self.assertIn("{}. {}".format(*told["june", "kit"]["bench"]), shown)

    def test_nothing_told_of_the_story_comes_from_a_task(self):
        self.assertNotIn(".title", STORE)
        self.assertIn("At work on a saved task.", PANEL)


CHANGED = sum(rows is not None for walk in PARITY["walks"] for _given, _error, rows in walk)


class Fixture(unittest.TestCase):
    def test_what_it_saves(self):
        self.assertEqual([[step["saves"] for step in steps(part) if "saves" in step] for part in ("first", "restart")],
                         [["offer june kit", "offer june moss", "choose june kit scene watched", "choose june kit decoration placed", "choose june kit bench held",
                           "choose june moss scene skipped", "choose june moss decoration stored"],
                          ["choose june moss scene watched", "choose june moss decoration placed", "choose june moss bench skipped", "forget june moss", "forget june kit"]])
        self.assertEqual(sum(step["times"] for step in steps()), 67)

    def test_every_key_is_one_every_rehearsal_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down"), step["name"])
            self.assertEqual(len(windows.journeys.Desk.presses(expect, step)), step["times"], step["name"])

    def test_every_tab_lands_where_the_page_has_it(self):
        bonds = []
        for part in ("first", "restart"):
            run = steps(part)
            start = next(index for index, step in enumerate(run) if step["name"] == "open crew life")
            at, open_list = 2, False
            for step in run[start + 1:]:
                on = page(bonds)
                if step["key"] in ("Tab", "shift+Tab"):
                    at += step["times"] if step["key"] == "Tab" else -step["times"]
                elif at < 2:
                    open_list = open_list != (step["key"] == "Return")
                else:
                    caption, choice = on[at]
                    self.assertEqual(step["saves"], choice or step["saves"], step["name"])
                    self.assertEqual(caption == OFFER, step["saves"].startswith("offer"), step["name"])
                    pair = " ".join(step["saves"].split(" ")[1:3])
                    bonds = expect.step(bonds, step["saves"])
                    on = page(bonds)
                    # The keyboard stays on the button, or on the first one left of its pair, or on the offer.
                    at = next((i for i, row in enumerate(on) if row[0] == caption), next((i for i, row in enumerate(on) if row[1] and pair in row[1]), 2))
                self.assertEqual(page(bonds)[at][0], step["focus"], step["name"])
            self.assertFalse(open_list)
        self.assertEqual(bonds, [])

    def test_the_captions_are_the_pages(self):
        self.assertIn('ui._btn("Open crew life"', COLONY)
        for part, words in (("offer", OFFER), ("back", "Back to the colony simulation")):
            self.assertIn(f'"{words}"', PANEL, part)
        for words in ("Watch the scene of ", "Skip the scene of ", "Place the decoration of %s at home", "Keep the decoration of %s in storage", "Hold the debrief of ", "Skip the debrief of ", "Forget the friendship of "):
            self.assertEqual(PANEL.count(f'ask.call("{words}"'), 1, words)

    def test_working_a_list_saves_nothing(self):
        quiet = [step["name"] for step in steps() if step["key"] == "Return" and "saves" not in step and step["focus"] == "picker"]
        self.assertEqual(quiet, ["open the list", "choose Moss"])


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(go(*ALL)), {"friendships": 2, "kept": 0})

    def test_only_the_storys_part_ever_changes(self):
        for done in range(1, len(ALL) + 1):
            profile = go(*ALL[:done])
            self.assertEqual({key: value for key, value in profile.items() if key != "crew_life"}, work.EMPTY, ALL[done - 1])
        self.assertNotIn("crew_life", PROFILE)  # Nor in a new profile of the app.

    def test_what_the_rule_was_given_stays_as_it_was(self):
        before = go(*ALL[:4])
        same = copy.deepcopy(before)
        go(*ALL[4:], profile=before)
        self.assertEqual(before, same)
        expect.step(before["crew_life"]["bonds"], ALL[4])
        self.assertEqual(before, same)
        self.assertNotIn("crew_life", work.EMPTY)

    def test_a_step_out_of_place_is_refused(self):
        for wrong in (["choose june kit scene watched"], ["forget june kit"], ["offer kit june"], ["offer june june"], ["offer june wren"], ["offer june kit", "offer june kit"],
                      ["offer june kit", "choose june kit scene placed"], ["offer june kit", "choose june kit scene offered"], [*ALL[:3], "choose june kit scene watched"], ["burn june kit"],
                      ["offer june kit scene"], ["offer june kit", "burn june kit scene watched"], ["offer june kit", "forget june kit scene"]):
            with self.assertRaises(AssertionError, msg=wrong):
                go(*wrong)

    def test_the_end_is_not_told_of_another_profile(self):
        for wrong in (go(*ALL[:-1]), {**go(*ALL), "tasks": [1]}, {**go(*ALL), "colony": {}}):
            with self.assertRaises(AssertionError):
                expect.told(wrong)


class Runs(unittest.TestCase):
    def test_every_run_holds_the_same_journey(self):
        self.assertEqual((linux.SAVES, linux.Life.word, linux.Life.after), (12, "life", expect.after))
        rule, saves, told, desk, parts = windows.JOURNEYS["life"]
        self.assertEqual((rule, saves, desk, parts), (expect, 12, windows.journeys.Desk, ("first", "restart", "")))
        self.assertEqual(told(None, go(*ALL)), {"friendships": 2, "kept": 0})


if __name__ == "__main__":
    unittest.main()
