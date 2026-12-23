"""packaged_factions_expect.py, its model of the rules and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import re
import time
import unittest
from unittest import mock

import colony_desktop_smoke as plain
import packaged_factions_expect as expect
import packaged_factions_linux as linux
import packaged_factions_windows as windows
import packaged_work_expect as work

SOURCE = Path(__file__).resolve().parents[1] / "src"
STORE, COLONY, PANEL, PROFILE = [(SOURCE / name).read_text(encoding="utf-8") for name in ("factions.gd", "colony.gd", "colony_panel.gd", "profile.gd")]
STAGE = (Path(__file__).resolve().parent / "packaged_factions_stage.gd").read_text(encoding="utf-8")
PARITY = json.loads((Path(__file__).resolve().parent / "fixtures" / "factions-parity.json").read_text(encoding="utf-8"))
NOW = 1_900_000_000.0
NEW = "f-0123abcd"


def steps(part=None):
    return [step for run in ([part] if part else ("first", "restart")) for step in expect.FIXTURE[run]]


ALL = [step["saves"] for step in steps() if "saves" in step]


def go(*effects, profile=None, ticks=0):
    """The profile after these effects, all at one moment, with `ticks` owed before the last one."""
    with mock.patch.object(expect.time, "time", return_value=NOW + 30 * ticks + 5):
        for at, effect in enumerate(effects):
            run = ticks if at == len(effects) - 1 else 0
            colony = (profile or {}).get("colony_sim") or {"tick": 0, "at": NOW}
            found = {"colony_sim": {"tick": colony["tick"] + run, "at": colony["at"] + 30 * run},
                     "colony_factions": {"list": [{"id": NEW}]}}
            profile = expect.after(effect, profile, found, NOW)
    return profile


class Model(unittest.TestCase):
    def test_a_tick_with_factions_is_the_one_electron_works_out(self):
        for number, case in enumerate(PARITY["cases"]):
            before = copy.deepcopy(case["before"])
            colony = {"tick": before["tick"], "stock": before["stock"], "crew": before["crew"], "events": []}
            factions = {"list": [{"id": key, "name": name} for key, name in PARITY["names"].items()], **before["factions"]}
            expect.step(colony, factions, before["busy"], case["drawn"])
            got = {"tick": colony["tick"], "stock": colony["stock"], "relations": factions["relations"], "events": [row["text"] for row in colony["events"]],
                   "crew": {key: {need: value for need, value in row.items() if need != "job"} for key, row in colony["crew"].items()}}
            self.assertEqual(expect.near(got, case["after"]), case["after"], number)

    def test_the_cases_tell_every_event(self):
        told = {re.sub("June|Kit|Moss|Lantern Guild|Tidewater Circle|Static Choir", "X", text) for case in PARITY["cases"] for text in case["after"]["events"]}
        self.assertEqual(len(told), 7)
        self.assertTrue({"X and X quarreled in the commons.", "X and X shared a meal."} < told)

    def test_the_first_factions_are_electrons(self):
        electron = (SOURCE.parents[2] / "src" / "core" / "colony.js").read_text(encoding="utf-8")
        for row in expect.FIRST:
            self.assertIn(f"['{row['id']}', '{row['name']}', '", electron)
            self.assertIn(f"'{row['motto']}'", electron)
            self.assertIn(f'"{row["id"]}":["{row["name"]}","{row["motto"]}"', STORE)
        for a, b, value in re.findall(r"\['(\w+)', '(\w+)', (-?\d+)\]", electron[electron.index("SEED_RELATIONS"):electron.index("ROLE_FACTION")]):
            self.assertIn(f'"{expect.pair(a, b)}":{value}.0', STORE)
            self.assertEqual(go("start", "form")["colony_factions"]["relations"][expect.pair(a, b)], float(value))


class Fixture(unittest.TestCase):
    def test_what_it_saves(self):
        self.assertEqual([[step["saves"] for step in steps(part) if "saves" in step] for part in ("first", "restart")],
                         [["start", "form", "join kit tidewater", "feast choir lantern", "found ember"], ["join june ember"]])
        self.assertEqual(sum(step["times"] for step in steps()), 84)

    def test_every_key_is_one_every_rehearsal_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down", "type"), step["name"])
            self.assertEqual(len(windows.journeys.Desk.presses(expect, step)), step["times"], step["name"])

    def test_the_words_come_from_the_page(self):
        first = steps()[0]["status"]
        for words in {step["status"] for step in steps()} - {first}:
            shape = re.sub("^(June|Kit)", "%s", words)
            self.assertIn(f'"{shape}"', PANEL + STORE, words)
        for step in steps():
            if step["focus"].startswith("Save faction for "):
                self.assertIn('"Save faction for "', PANEL)
            elif step["focus"].startswith("Host a feast for "):
                self.assertIn('"Host a feast for %s (10 rations)"', PANEL)
            elif step["focus"] in ("Open the factions", "Form the first three factions", "Found this faction", "Run the owed ticks", "Start the colony clock"):
                self.assertIn(f'"{step["focus"]}"', PANEL)
            else:
                self.assertIn(step["focus"], ("picker", "district picker", "LineEdit", "Colony simulation"), step["name"])

    def test_the_second_faction_of_one_name_is_refused_and_saves_nothing(self):
        rows = steps("first")
        self.assertEqual(rows[-1]["status"], "That faction already exists.")
        self.assertNotIn("saves", rows[-1])
        self.assertEqual([step["text"] for step in rows if step["key"] == "type"], ["ember", "glow", "ember"])
        self.assertEqual(expect.MOTTOS, {"ember": "glow"})

    def test_the_second_run_always_has_a_tick_owed(self):
        self.assertGreater(min(linux.PAUSE, windows.PAUSE, int(re.search(r"PAUSE_MSEC := (\d+)", STAGE)[1]) / 1000), expect.TICK)
        self.assertEqual(next(step["focus"] for step in steps("restart") if step["name"] == "open the colony"), "Run the owed ticks")
        for kind in (linux.Factions, windows.Desk):
            for starts, waited in ((0, 0), (1, 1), (2, 0)):
                desk = kind.__new__(kind)
                desk.starts = starts
                with mock.patch.object(kind.__mro__[1], "start") as start, mock.patch("time.sleep") as sleep:
                    desk.start()
                self.assertEqual((sleep.call_count, start.call_count), (waited, 1), (kind, starts))


class Rule(unittest.TestCase):
    def test_every_step_can_start_from_what_the_app_wrote(self):
        # The app writes every number with a point, so a saved 1 is read here as 1.0.
        plain = pointed = None
        for effect in ALL:
            plain, pointed = go(effect, profile=plain), go(effect, profile=pointed)
            self.assertEqual(plain, pointed, effect)
            pointed = json.loads(json.dumps(pointed), parse_int=float)

    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(go(*ALL, ticks=2)), {"factions": 4, "ticks": 2})

    def test_only_the_games_two_parts_ever_change(self):
        for done in range(1, len(ALL) + 1):
            profile = go(*ALL[:done], ticks=1)
            self.assertEqual({key: value for key, value in profile.items() if key not in ("colony_sim", "colony_factions")},
                             {key: value for key, value in work.EMPTY.items() if key != "colony_sim"}, ALL[done - 1])
        self.assertNotIn("colony_factions", PROFILE)

    def test_ticks_owed_before_the_factions_run_without_them(self):
        want = plain.fresh(NOW)
        plain.step(want)
        want["at"] += 30
        self.assertEqual(go("start", "form", ticks=1)["colony_sim"], want)

    def test_ticks_owed_run_before_the_change(self):
        before = go(*ALL[:5])
        want = copy.deepcopy(before)
        expect.step(want["colony_sim"], want["colony_factions"])
        got = go("join june ember", profile=before, ticks=1)
        self.assertEqual(got["colony_sim"]["crew"], want["colony_sim"]["crew"])
        self.assertEqual(got["colony_factions"]["members"], {"june": NEW, "kit": "tidewater", "moss": "tidewater"})

    def test_a_feast_costs_rations_and_is_told(self):
        before, held = go(*ALL[:3]), go(*ALL[:4])
        self.assertEqual(held["colony_sim"]["stock"]["rations"], before["colony_sim"]["stock"]["rations"] - 10)
        self.assertEqual(held["colony_factions"]["relations"], {"choir|lantern": 5.0, "choir|tidewater": 0.0, "lantern|tidewater": 10.0})
        self.assertEqual(held["colony_sim"]["events"], [{"tick": 0, "text": "You hosted a truce feast for Static Choir and Lantern Guild."}])
        self.assertIn('"You hosted a truce feast for %s and %s."', COLONY)

    def test_a_new_faction_knows_every_other_and_needs_a_name_of_the_apps(self):
        made = go(*ALL[:5])["colony_factions"]
        self.assertEqual(made["list"][-1], {"id": NEW, "name": "ember", "motto": "glow"})
        self.assertEqual({key: value for key, value in made["relations"].items() if NEW in key}, {expect.pair(NEW, other): 0.0 for other in ("lantern", "tidewater", "choir")})
        for wrong in ("ember", "f-0123abc", "f-0123abcg", "f-0123abcde", "f-0123abcd\n"):
            with self.assertRaises(AssertionError, msg=wrong), mock.patch(f"{__name__}.NEW", wrong):
                go(*ALL[:5])

    def test_the_ticks_must_fit_the_clock(self):
        before = go(*ALL[:5])
        for tick, at in ((1, NOW), (0, NOW + 30), (-1, NOW - 30), (0.5, NOW + 15), (1, NOW + 30), (21, NOW + 630)):
            found = {"colony_sim": {"tick": tick, "at": at}, "colony_factions": {"list": [{"id": NEW}]}}
            with self.assertRaises(AssertionError, msg=(tick, at)), mock.patch.object(expect.time, "time", return_value=NOW + (700 if tick == 21 else 5)):
                expect.after("join june ember", before, found, NOW)

    def test_the_start_must_be_when_the_key_was_pressed(self):
        for at in (NOW - 60, NOW + 60):
            with self.assertRaises(AssertionError), mock.patch.object(expect.time, "time", return_value=NOW + 5):
                expect.after("start", None, {"colony_sim": {"at": at}}, NOW)

    def test_a_rounding_is_taken_and_a_difference_is_not(self):
        self.assertEqual(expect.near({"a": [0.1 + 0.2, 1.0]}, {"a": [0.3, 1.1]}), {"a": [0.3, 1.0]})
        self.assertEqual(expect.near({"a": True, "b": [1]}, {"a": 1.0, "b": [1, 2]}), {"a": True, "b": [1]})

    def test_what_the_rule_was_given_stays_as_it_was(self):
        before, first = go(*ALL[:4]), copy.deepcopy(expect.FIRST)
        same = copy.deepcopy(before)
        go("found ember", profile=before)
        go("start", "form")["colony_factions"]["list"][0]["name"] = "another"
        self.assertEqual((before, expect.FIRST), (same, first))

    def test_an_unknown_step_is_refused(self):
        with self.assertRaises(AssertionError):
            go("start", "form", "disband choir")

    def test_the_end_is_not_told_of_another_profile(self):
        end = go(*ALL, ticks=1)
        for wrong in (go(*ALL), go(*ALL[:5], ticks=1), {**end, "tasks": [1]}):
            with self.assertRaises(AssertionError):
                expect.told(wrong)


class Runs(unittest.TestCase):
    def test_every_run_holds_the_same_journey(self):
        self.assertEqual((linux.SAVES, linux.Factions.word, linux.Factions.after), (6, "factions", expect.after))
        rule, saves, told, desk, parts = windows.JOURNEYS["factions"]
        self.assertEqual((rule, saves, desk, parts), (expect, 6, windows.Desk, ("first", "restart", "")))
        self.assertEqual(told(None, go(*ALL, ticks=1)), {"factions": 4, "ticks": 1})


if __name__ == "__main__":
    unittest.main()
