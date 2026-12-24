"""packaged_rooms_expect.py and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import re
import tempfile
import time
import unittest
from unittest import mock

import packaged_rooms_expect as expect
import packaged_rooms_linux as linux
import packaged_rooms_windows as windows
import packaged_work_expect as work

SOURCE = Path(__file__).resolve().parents[1] / "src"
ALL = ("glass", "kiosk", "update", "out", "back", "again", "empty")
MAPS = {"glass": expect.FIRST, "kiosk": expect.SECOND, "update": expect.UPDATED, "back": expect.UPDATED}


def app(bundle, **other):
    """What an app would have on disk with this room, as far as the rule reads it: a map spelled its own way."""
    layout = {**bundle["layout"], **other}
    return {**copy.deepcopy(work.EMPTY), "world_layouts": {bundle["manifest"]["id"]: json.dumps({**layout, "version": float(layout["version"])}, sort_keys=True)}}


def go(*effects, profile=None, found=None):
    for effect in effects:
        profile = expect.after(effect, profile, found or app(MAPS.get(effect, expect.FIRST)), time.time() - 5)
    return profile


def steps():
    return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]


class Fixture(unittest.TestCase):
    def test_what_it_saves(self):
        self.assertEqual([[step["saves"] for step in expect.FIXTURE[part] if "saves" in step] for part in ("first", "restart")], [list(ALL[:3]), list(ALL[3:])])

    def test_the_file_is_deleted_after_its_review_and_before_the_approval(self):
        rows = expect.FIXTURE["first"]
        at = next(at for at, step in enumerate(rows) if step.get("removes") == ["kiosk.json"])
        self.assertEqual(rows[at]["title"], "HYPERNET · Review Bundle")
        self.assertEqual(next(step["saves"] for step in rows[at:] if "saves" in step), "update")
        self.assertEqual([step.get("file") for step in steps() if step["key"] == "choose"], ["kiosk.json"])

    def test_the_two_refusals_save_nothing(self):
        said = {step["status"]: step for step in reversed(steps())}  # The first step that says it.
        for words in ("Update needs a higher version.", "Remove packages that depend on this package first."):
            self.assertNotIn("saves", said[words])
            self.assertEqual(said[words]["key"], "Return")

    def test_the_room_is_copied_then_removed_then_pasted_then_installed(self):
        rows = expect.FIXTURE["restart"]
        order = [next(at for at, step in enumerate(rows) if found(step)) for found in (
            lambda step: step.get("copies"), lambda step: step.get("saves") == "out", lambda step: step["key"] == "ctrl+v", lambda step: step.get("saves") == "back")]
        self.assertEqual(order, sorted(order))
        self.assertEqual(rows[order[2]]["focus"], "TextEdit")

    def test_the_walk_ends_on_the_door_and_leads_beside_the_new_notice(self):
        rows = expect.FIRST["layout"]["rows"]
        x, y = next((row.index("S"), at) for at, row in enumerate(rows) if "S" in row)
        walk = [step for step in expect.FIXTURE["restart"] if step.get("walks")]
        for step in walk[:-1]:
            for _ in range(step["times"]):
                x, y = x + (step["key"] == "Right"), y - (step["key"] == "Up")
                self.assertNotIn(rows[y][x], "#TBLPKCWa", step["name"])
            self.assertIn(f"Tile {x + 1}, {y + 1} · Exit 12, 8", step["shows"])
        self.assertEqual(rows[y][x], "1")
        self.assertEqual(expect.FIRST["layout"]["doors"]["1"], expect.KIOSK)
        self.assertEqual(expect.UPDATED["layout"]["rows"][1][1:3], "1a")
        self.assertIn(expect.UPDATED["layout"]["notices"]["a"], "\n".join(walk[-1]["shows"]))

    def test_each_review_shows_what_is_approved(self):
        reviews = [step for step in steps() if step["title"] == "HYPERNET · Review Bundle" and "shows" in step]
        for step, bundle in zip(reviews, (expect.FIRST, expect.SECOND, expect.UPDATED, expect.UPDATED), strict=True):
            words = "\n".join(step["shows"])
            for told in (bundle["manifest"]["id"], f"version {bundle['manifest']['version']}", bundle["manifest"]["description"], *bundle["layout"]["rows"],
                         bundle["layout"]["notices"]["a"], bundle["layout"]["doors"]["1"]):
                self.assertIn(told, words, step["name"])

    def test_every_key_is_one_both_rehearsals_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Right", "Up", "ctrl+v", "choose"), step["name"])
            self.assertEqual(len(windows.Rooms.presses(expect, step)), 0 if step["key"] == "choose" else step["times"], step["name"])
        self.assertEqual(windows.Rooms.presses(expect, {"key": "ctrl+v", "times": 1}), [[(0x11, False), (0x56, False), (0x56, True), (0x11, True)]])


class Rooms(unittest.TestCase):
    def test_the_two_examples_are_the_apps_own(self):
        source = (SOURCE / "world_bundle.gd").read_text(encoding="utf-8")
        for name, bundle in (("EXAMPLE", expect.FIRST), ("NEXT_DOOR", expect.SECOND)):
            self.assertEqual(json.loads(re.search(rf'const {name} := """(.+?)"""', source, re.S)[1]), bundle)

    def test_the_chosen_file_is_a_room_the_app_can_read(self):
        with tempfile.TemporaryDirectory() as tmp:
            room = json.loads((expect.put(Path(tmp) / "files") / expect.FILE).read_text(encoding="utf-8"))
        self.assertEqual(room, expect.UPDATED)
        self.assertLessEqual(len(expect.FILES[expect.FILE].encode()), int(re.search(r"const LIMIT := (\d+)", (SOURCE / "world_bundle.gd").read_text(encoding="utf-8"))[1]))
        self.assertEqual({len(row) for row in room["layout"]["rows"]}, {9})
        self.assertGreater(room["manifest"]["version"], expect.SECOND["manifest"]["version"])
        self.assertEqual(room["manifest"]["dependencies"], {expect.GLASS: 1})

    def test_the_words_come_from_the_page(self):
        panel, registry = ((SOURCE / name).read_text(encoding="utf-8") for name in ("world_packages_panel.gd", "world_packages.gd"))
        stage = Path(__file__).with_name("packaged_rooms_stage.gd").read_text(encoding="utf-8")
        copied = next(step["status"] for step in steps() if step.get("copies"))
        self.assertIn(f'const COPIED := "{copied}"', stage)
        for words, source in ((copied, panel), ("Local catalog entry removed.", panel), ("Update needs a higher version.", registry), ("Remove packages that depend on this package first.", registry)):
            self.assertIn(f'"{words}"', source)


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(go(*ALL), work.EMPTY)
        self.assertEqual(expect.told(go(*ALL)), {"rooms": 2, "copied": 1, "pasted": 1, "chosen": 1, "cancelled": 0})

    def test_what_is_kept_on_the_way(self):
        kept = go(*ALL[:3])
        self.assertEqual({id: (row["version"], row["accent"], row["dependencies"]) for id, row in kept["world_packages"].items()},
                         {expect.GLASS: (1, "#79aab1", {}), expect.KIOSK: (2, "#b58ac9", {expect.GLASS: 1})})
        self.assertEqual(sorted(kept["world_layouts"]), [expect.KIOSK, expect.GLASS])
        out = go(*ALL[:4])
        self.assertEqual((list(out["world_packages"]), list(out["world_layouts"])), ([expect.GLASS], [expect.GLASS]))
        self.assertEqual(json.loads(go(*ALL[:5])["world_layouts"][expect.KIOSK]), expect.UPDATED["layout"])

    def test_a_saving_out_of_order_or_unknown_is_refused(self):
        for done, effect in (((), "kiosk"), (ALL[:1], "glass"), (ALL[:1], "update"), (ALL[:2], "out"), (ALL[:3], "back"), (ALL[:3], "empty"), (ALL[:4], "again"), (ALL[:5], "empty"), (ALL, "empty"), (ALL, "glass"), (ALL, "more")):
            with self.assertRaises(AssertionError, msg=(done, effect)):
                go(effect, profile=go(*done))

    def test_another_map_than_the_reviewed_one_is_refused(self):
        for wrong in ({"doors": {}}, {"notices": {"a": "Another notice."}}, {"id": "community-other"}, {"rows": expect.SECOND["layout"]["rows"]}):
            with self.assertRaises(AssertionError, msg=str(wrong)):
                go("back", profile=go(*ALL[:4]), found=app(expect.UPDATED, **wrong))
        with self.assertRaises(AssertionError):
            go("back", profile=go(*ALL[:4]), found=app(expect.SECOND))

    def test_a_saved_number_for_a_switch_is_refused(self):
        before = go(*ALL[:3])
        found = expect.after("out", before, before, time.time())
        self.assertEqual(expect.after("out", before, found, time.time()), found)
        with self.assertRaises(AssertionError):
            expect.after("out", before, {**found, "low_effects": 0}, time.time())

    def test_anything_left_of_a_room_is_not_the_told_end(self):
        for section, value in (("world_layouts", {"community-other": "{}"}), ("world_packages", {"community-other": {}}), ("world_layouts", {expect.GLASS: "{}"}), ("notes", {"a": "Rain Glass Pavilion"}), ("notes", {"a": "kiosk.json"}), ("notes", {"a": "/files"})):
            with self.assertRaises(AssertionError, msg=(section, value)):
                expect.told({**go(*ALL), section: value})

    def test_both_apps_are_held_to_this_rule(self):
        self.assertEqual((linux.Rooms.rule, linux.Rooms.after, linux.Rooms.word), (expect, expect.after, "rooms"))
        self.assertEqual(windows.JOURNEYS["rooms"][:2], (expect, 7))
        self.assertEqual(windows.JOURNEYS["rooms"][3], windows.Rooms)
        self.assertEqual(sum("saves" in step for step in steps()), 7)

    def test_both_wait_for_the_walker(self):
        for module, parent in ((linux, linux.chosen.Chosen), (windows, windows.chosen.Chooser)):
            with mock.patch.object(parent, "send") as sent, mock.patch.object(module.time, "sleep") as slept:
                desk = module.Rooms.__new__(module.Rooms)
                desk.send({"key": "Right", "walks": True})
                self.assertEqual((sent.call_count, slept.call_args), (1, mock.call(2)))
                slept.reset_mock()
                desk.send({"key": "Tab"})
                slept.assert_not_called()


if __name__ == "__main__":
    unittest.main()
