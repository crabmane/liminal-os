"""packaged_nights_expect.py and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import re
import time
import unittest
from unittest import mock

import packaged_guides_expect as guides
import packaged_nights_expect as expect
import packaged_nights_linux as linux
import packaged_nights_source_smoke as source
import packaged_nights_windows as windows
import packaged_staff_linux as staff
import packaged_work_expect as work

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent / "src"
STORE, PANEL, CHECKS, CHECK_PAGE, STATION, PROFILE = [(SOURCE / name).read_text(encoding="utf-8") for name in (
    "guide_night.gd", "guide_night_panel.gd", "guide_check.gd", "guide_check_panel.gd", "station.gd", "profile.gd")]
SHIFT = (HERE.parents[2] / "src" / "core" / "shift.js").read_text(encoding="utf-8")
PARITY = json.loads((HERE / "fixtures" / "night-parity.json").read_text(encoding="utf-8"))
SAMPLES = re.findall(r'^\t"(\w+)":\{"label":"([^"]+)", "missing":"([^"]+)"', CHECKS, re.M)


def steps(part=None):
    return [step for run in ([part] if part else ("first", "restart")) for step in expect.FIXTURE[run]]


ALL = [step["saves"] for step in steps() if "saves" in step]


class App:
    """The app's part: saves what a step asks for, on a clock that starts 50 minutes into an hour."""

    def __init__(self):
        self.now = 1797073200 + 3000 - time.localtime().tm_gmtoff
        self.profile = None

    def start(self, kind):
        wall = expect.wall(self.now)
        return int(wall) + 15 if kind == "soon" else (int(wall) // 3600 + 2) * 3600

    def go(self, *effects, late=0, due=None, was=lambda found: None):
        """Takes the steps, each `late` seconds after its key, and holds what was saved to the rule."""
        for effect in effects:
            since = self.now
            what, *rest = effect.split(" ")
            found = {"guide_nights": {"shifts": []}}
            if what == "approve":
                last = self.profile["guide_nights"]["last"] if self.profile else 0
                found["guide_nights"]["shifts"].append({"id": last + 1, "due": due or self.start(rest[1])})
            elif what == "run":
                self.now += 16
            was(found)
            self.now += late
            with mock.patch.object(expect.time, "time", return_value=self.now):
                self.profile = expect.after(effect, self.profile, found, since)
            self.now += 1
        return self.profile


class Night(unittest.TestCase):
    def test_a_fingerprint_is_of_the_text_the_app_checks(self):
        self.assertEqual({word: missing for word, _label, missing in SAMPLES}, expect.MISSING)
        started = json.loads(re.search(r'const STARTED := (".*")', CHECKS)[1])
        for word, _label, _missing in SAMPLES:
            row = re.search(rf'^\t"{word}":.*"docs":\{{(.*)\}}\}}', CHECKS, re.M)[1]
            docs = {name: started if text == "STARTED" else json.loads(text) for name, text in re.findall(r'"(docs/[^"]+)":\s*(STARTED|"(?:[^"\\]|\\.)*")', row)}
            self.assertEqual(docs, expect.DOCS[word], word)
        self.assertEqual(len({expect.digest(word) for word in expect.DOCS}), 3)
        self.assertIn("JSON.stringify(Checks.SAMPLES[sample].docs)).sha256_text()", STORE)

    def test_its_limits_are_electrons(self):
        for ours, theirs in (("WINDOW := 900", "15*60000"), ("NIGHTS := 7", "nights>7")):
            self.assertTrue(ours in STORE, ours)
            self.assertTrue(theirs.replace(" ", "") in SHIFT.replace(" ", ""), theirs)
        self.assertIn(f"SOON_SECONDS := {expect.SOON}", PANEL)

    def test_the_shared_evidence_has_every_way_a_night_goes(self):
        self.assertEqual((len(PARITY["cases"]), sum(len(case) for case in PARITY["cases"])), (80, 781))
        ends = "".join(step[-1] for case in PARITY["cases"] for step in case)
        for letter in "qfcm":
            self.assertIn(letter, ends)
        said = {step[-2] for case in PARITY["cases"] for step in case if isinstance(step[-2], str)}
        for words in said:
            self.assertTrue(f'"{words}"'.replace(" 12 ", " %d ") in STORE, words)
        self.assertGreater(len(said), 3)


class Fixture(unittest.TestCase):
    def test_what_it_saves(self):
        self.assertEqual([[step["saves"] for step in steps(part) if "saves" in step] for part in ("first", "restart")],
                         [["approve single soon 1", "run", "approve two hour 3", "cancel 3"], ["cancel series 2", "clear"]])
        self.assertEqual(sum(step.get("times", 0) for step in steps()), 70)
        self.assertEqual([step["saves"] for step in steps() if "wait" in step], ["run"])

    def test_every_key_is_one_every_rehearsal_can_send(self):
        for step in steps():
            if "wait" in step:
                self.assertNotIn("key", step)
                continue
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down"), step["name"])
            self.assertEqual(len(windows.journeys.Desk.presses(expect, step)), step["times"], step["name"])

    def test_the_buttons_and_words_are_the_pages(self):
        pages = PANEL + CHECK_PAGE + STATION
        for step in steps():
            focus = re.sub(r"(?<=Night Shift )\d|(?<=series )\d", "%d", step["focus"])
            if focus not in ("picker", "district picker") and not focus.startswith("Check "):
                self.assertIn(f'"{focus}"', pages, step["name"])
        self.assertIn('Keep the app open."', PANEL)
        self.assertIn('Nothing was changed."', STORE)
        self.assertIn('No other night changed."', PANEL)


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(App().go(*ALL)), {"approved": 4, "ran": 1, "cancelled": 3})

    def test_every_step_can_start_from_what_the_app_wrote(self):
        # The app writes every number with a point, so a saved 1 is read here as 1.0.
        plain, pointed = App(), App()
        for effect in ALL:
            self.assertEqual(plain.go(effect), pointed.go(effect), effect)
            pointed.profile = json.loads(json.dumps(pointed.profile), parse_int=float)

    def test_what_is_saved(self):
        app = App()
        nights = app.go("approve single soon 1", "run", "approve two hour 3", "cancel 3")
        self.assertEqual([(row["id"], row["state"], row["check"], row["series"]) for row in nights["guide_nights"]["shifts"]],
                         [(1, "finished", 1, None), (2, "queued", None, {"id": 2, "night": 1, "of": 3}), (3, "cancelled", None, {"id": 2, "night": 2, "of": 3}), (4, "queued", None, {"id": 2, "night": 3, "of": 3})])
        dues = [row["due"] for row in nights["guide_nights"]["shifts"][1:]]
        self.assertEqual([later - sooner for sooner, later in zip(dues, dues[1:])], [86400, 86400])
        self.assertEqual(nights["guide_checks"], {"checks": [{"id": 1, "sample": "single", "parent": None, "choice": None}]})
        self.assertEqual({key: value for key, value in nights.items() if key not in ("guide_nights", "guide_checks")}, work.EMPTY)
        self.assertNotIn("guide_nights", PROFILE)  # Nor in a new profile of the app.

    def test_checks_come_only_with_a_run(self):
        self.assertNotIn("guide_checks", App().go("approve single soon 1"))

    def test_a_start_is_held_to_when_the_key_was_sent(self):
        good = App().start("soon")
        for due in (good - 2, good + 30, good + 0.5, str(good)):
            with self.assertRaises(AssertionError, msg=due):
                App().go("approve single soon 1", due=due)
        self.assertTrue(App().go("approve single soon 1", due=good + 3, late=4))
        with self.assertRaises(AssertionError):
            App().go("approve single soon 1", due=good + 2.5, late=4)
        hour = App().start("hour")
        for due in (hour - 3600, hour + 3600, hour + 60):
            with self.assertRaises(AssertionError, msg=due):
                App().go("approve two hour 3", due=due)

    def test_the_hour_may_strike_between_the_list_and_the_key(self):
        app = App()
        due = app.start("hour")
        app.now += 601
        self.assertTrue(app.go("approve two hour 3", due=due))

    def test_a_check_may_not_be_saved_before_its_start(self):
        app = App()
        app.go("approve single soon 1")
        with mock.patch.object(expect.time, "time", return_value=app.now), self.assertRaises(AssertionError):
            expect.after("run", app.profile, {}, app.now)

    def test_the_soonest_runs_first(self):
        profile = App().go("approve two hour 1", "approve single soon 1", "approve varied soon 1", "run")
        self.assertEqual([row["check"] for row in profile["guide_nights"]["shifts"]], [None, 1, None])

    def test_a_step_out_of_place_is_refused(self):
        for wrong in (["run"], ["cancel 1"], ["approve single soon 1", "run", "walk"], ["approve four soon 1"], ["approve single soon 8"], ["approve single later 1"], ["walk"], ["approve single soon 1", "cancel series 1"],
                      ["approve single soon 1", "cancel 1", "cancel 1"], ["approve single soon 1", "cancel all 1"], ["approve two hour 3", "approve two hour 1"]):
            with self.assertRaises((AssertionError, IndexError, ValueError), msg=wrong):
                App().go(*wrong)

    def test_what_the_rule_was_given_stays_as_it_was(self):
        app = App()
        before = app.go(*ALL[:3])
        same = copy.deepcopy(before)
        app.go(*ALL[3:])["guide_nights"]["shifts"].append("lost")
        App().go("approve single soon 1")["guide_nights"]["shifts"].append("lost")
        self.assertEqual((before, expect.START, guides.START), (same, {"last": 0, "shifts": []}, {"checks": []}))

    def test_clearing_leaves_what_waits(self):
        profile = App().go(*ALL[:4], "clear")
        self.assertEqual([row["id"] for row in profile["guide_nights"]["shifts"]], [2, 4])

    def test_the_end_is_not_told_of_another_profile(self):
        end = App().go(*ALL)
        for wrong in (App().go(*ALL[:-1]), {**end, "tasks": [1]}, {**end, "guide_checks": {"checks": [1]}}, {**end, "guide_nights": {"last": 3, "shifts": []}}):
            with self.assertRaises(AssertionError):
                expect.told(wrong)


class Runs(unittest.TestCase):
    def test_every_run_holds_the_same_journey(self):
        self.assertEqual((linux.SAVES, linux.Nights.word, linux.Nights.after), (6, "nights", expect.after))
        self.assertEqual((source.OURS["fixture"], source.OURS["after"], source.OURS["word"]), (expect.FIXTURE, expect.after, "nights"))
        rule, saves, told, desk, parts = windows.JOURNEYS["nights"]
        self.assertEqual((rule, saves, desk, parts), (expect, 6, windows.journeys.Office, ("first", "restart", "")))
        self.assertEqual(told(None, App().go(*ALL)), {"approved": 4, "ran": 1, "cancelled": 3})

    def test_every_run_waits_longer_than_the_start_is_away(self):
        self.assertTrue(issubclass(linux.Nights, staff.Office))
        self.assertGreater(2 * staff.RIDE_SECONDS, expect.SOON + 5)
        self.assertGreater(2 * expect.RIDE_SECONDS, expect.SOON + 5)


if __name__ == "__main__":
    unittest.main()
