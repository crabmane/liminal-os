"""packaged_motion_expect.py, its fixture and the Windows setting's reading and writing, checked without the app."""
import ctypes
from pathlib import Path
import re
import unittest
from unittest import mock

import packaged_motion_expect as expect
import packaged_motion_source_smoke as source
import packaged_motion_windows as windows
import packaged_work_expect as work

STATION = (Path(__file__).resolve().parents[1] / "src" / "station.gd").read_text(encoding="utf-8")
PROFILE = (Path(__file__).resolve().parents[1] / "src" / "profile.gd").read_text(encoding="utf-8")


def go(*effects, profile=None):
    for effect in effects:
        profile = expect.after(effect, profile, {}, 0)
    return profile


def steps(part):
    return expect.FIXTURE[part]


class User32:
    """Windows' setting, as SystemParametersInfoW reads and writes it."""

    def __init__(self, on, takes=True, answers=True):
        self.on, self.takes, self.answers, self.calls = on, takes, answers, []

    def SystemParametersInfoW(self, action, extra, value, flags):
        self.calls.append((action, extra, flags))
        if action == 0x1042 and self.answers:
            value._obj.value = int(self.on)
            return 1
        if action == 0x1043:
            self.on = bool(value.value) if self.takes else self.on
            return 1
        return 0


class Motion(unittest.TestCase):
    def test_the_first_press_of_each_run_saves_another_part(self):
        saves = {part: [step["saves"] for step in steps(part) if "saves" in step] for part in ("first", "restart")}
        self.assertEqual(saves, {"first": ["full motion", "follow"], "restart": ["less motion", "motion again"]})
        parts = {part: {expect.EFFECTS[name][0] for name in names} for part, names in saves.items()}
        self.assertEqual(parts, {"first": {"full_motion"}, "restart": {"reduce_motion"}})
        self.assertEqual(expect.ASKED, {"first": True, "restart": False})

    def test_the_two_runs_press_the_same_keys(self):
        self.assertEqual(*[[(step["key"], step["times"]) for step in steps(part)] for part in ("first", "restart")])
        self.assertEqual(sum(step["times"] for part in ("first", "restart") for step in steps(part)), 44)

    def test_the_captions_are_the_apps(self):
        captions = set(re.findall(r'"(Reduce motion: [^"]+)"', STATION))
        told = [step["focus"] for part in ("first", "restart") for step in steps(part)[4:]]
        self.assertEqual(captions, set(told))
        self.assertEqual(told, ["Reduce motion: On, from this computer", "Reduce motion: Off", "Reduce motion: On, from this computer",
                                "Reduce motion: Off", "Reduce motion: On", "Reduce motion: Off"])

    def test_only_the_named_part_changes(self):
        self.assertEqual(go("full motion"), {**work.EMPTY, "full_motion": True})
        self.assertEqual(go("full motion", "follow"), {**work.EMPTY, "full_motion": False})
        self.assertEqual(go("less motion"), {**work.EMPTY, "reduce_motion": True})
        end = go("full motion", "follow", "less motion", "motion again")
        self.assertEqual(end, {**work.EMPTY, "full_motion": False})
        self.assertEqual(expect.told(end), {"full_motion": False, "reduce_motion": False})

    def test_the_rule_never_changes_what_it_was_given(self):
        before = go("full motion")
        go("follow", profile=before)
        self.assertEqual(before["full_motion"], True)
        self.assertNotIn("full_motion", work.EMPTY)

    def test_a_new_profile_has_no_word_on_full_motion(self):
        self.assertNotIn("full_motion", re.search(r"var state := \{.*", PROFILE)[0])

    def test_windows_is_asked_and_told(self):
        for on in (True, False):
            fake = User32(on)
            self.assertIs(windows.animated(fake), on)
            windows.animate(not on, fake)
            self.assertIs(fake.on, not on)
            self.assertEqual(fake.calls, [(0x1042, 0, 0), (0x1043, 0, 2), (0x1042, 0, 0)])

    def test_a_setting_that_does_not_hold_stops_the_run(self):
        with self.assertRaises(AssertionError):
            windows.animate(False, User32(True, takes=False))
        with self.assertRaises(AssertionError):
            windows.animated(User32(True, answers=False))

    def test_each_start_has_its_runs_setting(self):
        rule, saves, _told, kind, parts = windows.JOURNEYS["motion"]
        self.assertEqual((rule, saves, parts), (expect, 4, ("first", "restart", "")))
        desk, asked = kind.__new__(kind), []
        desk.starts, desk.rule = 0, expect

        def started(self):
            self.starts += 1
        with mock.patch.object(windows, "animate", asked.append), mock.patch.object(windows.journeys.Desk, "start", started):
            for _part in parts:
                desk.start()
        self.assertEqual(asked, [False, True, True])

    def test_the_setting_is_put_back_whatever_happens(self):
        for before in (True, False):
            fake = User32(before)

            def fails(_table):
                fake.on = not before
                raise AssertionError("a step failed")
            with mock.patch.object(ctypes, "windll", mock.Mock(user32=fake), create=True), mock.patch.object(windows.journeys, "main", fails), \
                    mock.patch.object(windows.sys, "platform", "win32"), self.assertRaises(AssertionError):
                windows.main()
            self.assertIs(fake.on, before)

    def test_the_source_scene_is_held_to_this_rule(self):
        self.assertEqual((source.OURS["after"], source.OURS["word"], source.SAVES), (expect.after, "motion", 4))


if __name__ == "__main__":
    unittest.main()
