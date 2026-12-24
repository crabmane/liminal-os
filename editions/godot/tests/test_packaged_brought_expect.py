"""packaged_brought_expect.py and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import re
import tempfile
import time
import types
import unittest

import packaged_brought_expect as expect
import packaged_brought_linux as linux
import packaged_brought_windows as windows
import packaged_chosen_linux as chosen_linux
import packaged_work_expect as work

SOURCE = Path(__file__).resolve().parents[1] / "src"
ALL = ("observation", "brief", "traveler", "room", "later")


def app(layout=expect.LAYOUT):
    """What an app would have on disk after the room, as far as the rule reads it: a map spelled its own way."""
    return {**copy.deepcopy(work.EMPTY), "world_layouts": {expect.PLACE: json.dumps({**layout, "version": 1.0}, sort_keys=True, separators=(",", ":"))}}


def go(*effects, profile=None, found=None):
    for effect in effects:
        profile = expect.after(effect, profile, found or app(), time.time() - 5)
    return profile


def steps():
    return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]


class Fixture(unittest.TestCase):
    def test_what_it_saves(self):
        self.assertEqual([[step["saves"] for step in expect.FIXTURE[part] if "saves" in step] for part in ("first", "restart")], [list(ALL[:4]), ["later"]])

    def test_every_chooser_is_answered_by_the_very_next_step(self):
        rows = steps()
        asked = [at for at, step in enumerate(rows) if "asks" in step]
        self.assertEqual([at + 1 for at in asked], [at for at, step in enumerate(rows) if step["key"] in ("choose", "cancel")])
        self.assertEqual([(rows[at]["asks"], rows[at + 1].get("file")) for at in asked],
                         [("Crew Quarters", None), ("Crew Quarters", "lamp.json"), ("Crew Quarters", "crew.json"), ("HYPERNET", "crew.json"), ("HYPERNET", "lamp.json")])

    def test_the_rooms_file_is_deleted_after_its_review_and_before_the_approval(self):
        rows = expect.FIXTURE["first"]
        review = next(at for at, step in enumerate(rows) if step["title"] == "HYPERNET · Review Bundle")
        self.assertEqual(rows[review]["removes"], ["lamp.json"])
        self.assertLess(review, next(at for at, step in enumerate(rows) if step.get("saves") == "room"))
        self.assertEqual(sorted(name for step in rows for name in step.get("removes", [])), sorted(expect.FILES))

    def test_the_typed_lines_are_the_kept_texts(self):
        def written(part):
            """The typed lines up to each save, a Return in the text ending one."""
            texts, text = [], ""
            for step in expect.FIXTURE[part]:
                if step["focus"] == "TextEdit" and step["key"] in ("type", "Return") and "title" in step and not step["name"].startswith(("open", "go")):
                    text += step.get("text", "\n")
                elif "saves" in step and text:
                    texts.append(text)
                    text = ""
            return texts
        self.assertEqual(written("first"), [expect.OBSERVED, expect.BRIEF])
        self.assertEqual([text + expect.OBSERVED for text in written("restart")], [expect.LATER])

    def test_each_review_shows_what_is_approved(self):
        shown = {step["name"]: "\n".join(step["shows"]) for step in expect.FIXTURE["first"] if "shows" in step}
        for words in ("Name: Odo Vale", "Night archivist (shown here, not saved)", expect.TAKEN["id"], expect.here(expect.TAKEN)):
            self.assertIn(words, shown["review the second person"])
        for words in (expect.PLACE, "#e0b080", expect.MANIFEST["description"], *expect.LAYOUT["rows"], expect.NOTICE):
            self.assertIn(words, shown["read the room's file"])

    def test_the_restart_shows_all_four(self):
        shown = "\n".join(words for step in expect.FIXTURE["restart"] for words in step.get("shows", []))
        for words in (expect.OBSERVED, expect.LATER, expect.BRIEF, expect.TAKEN["name"], expect.MANIFEST["title"], expect.NOTICE):
            self.assertIn(words, shown)

    def test_every_key_is_one_both_rehearsals_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "Return", "type", "choose", "cancel"), step["name"])
            self.assertEqual(len(windows.chosen.Chooser.presses(expect, step)), 0 if step["key"] in ("choose", "cancel") else step["times"], step["name"])


class Files(unittest.TestCase):
    def test_they_are_what_the_app_reads(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = expect.put(Path(tmp) / "files")
            crew, room = (json.loads((folder / name).read_text(encoding="utf-8")) for name in (expect.CREW, expect.ROOM))
        card, bundle = ((SOURCE / name).read_text(encoding="utf-8") for name in ("crew_card.gd", "world_bundle.gd"))
        self.assertEqual((crew["format"], crew["edition"]), (re.search(r'const FORMAT := "(.+)"', card)[1], re.search(r'const EDITION := "(.+)"', card)[1]))
        for person in crew["identities"]:
            self.assertRegex(person["id"], r"^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$")
            self.assertRegex(expect.here(person), r"^crew-[0-9a-f]{32}$")
        self.assertEqual(sorted(room), ["layout", "manifest", "schema"])
        self.assertLessEqual(len(expect.FILES[expect.ROOM].encode()), int(re.search(r"const LIMIT := (\d+)", bundle)[1]))
        self.assertEqual({len(row) for row in room["layout"]["rows"]}, {7})

    def test_the_choosers_are_asked_for_the_endings_the_pages_name(self):
        for name, room in (("station.gd", "Crew Quarters"), ("world_packages_panel.gd", "HYPERNET")):
            source = (SOURCE / name).read_text(encoding="utf-8")
            self.assertEqual(expect.chosen.SECTIONS[room], ["json"])
            self.assertRegex(source, r'filters = PackedStringArray\(\["\*\.json ; (Electron crew file|Community bundle, up to 6 KiB)"\]\)')


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(go(*ALL)["world_packages"][expect.PLACE]["accent"], "#e0b080")
        self.assertEqual(expect.told(go(*ALL)), {"written": 2, "taken_in": 1, "rooms": 1, "refused": 2, "chosen": 4, "cancelled": 1})

    def test_a_saving_out_of_order_or_unknown_is_refused(self):
        for done, effect in (((), "brief"), (("observation",), "observation"), (("observation",), "traveler"), (("observation", "brief"), "room"), (ALL[:3], "later"), (ALL, "later"), (ALL[:3], "traveler"), (ALL, "more")):
            with self.assertRaises(AssertionError, msg=(done, effect)):
                go(effect, profile=go(*done) or copy.deepcopy(work.EMPTY))

    def test_only_the_later_travel_record_names_the_traveler(self):
        traveler = expect.here(expect.TAKEN)
        self.assertNotIn(traveler, go(*ALL[:4])["multiverse"]["visitors"])
        self.assertEqual(go(*ALL)["multiverse"]["visitors"][traveler], {"world": "mall", "ride": {}})

    def test_another_map_than_the_reviewed_one_is_refused(self):
        for wrong in ({"rows": ["#######", "#S..LB#", "#.....E", "#######"]}, {"notices": {"a": "Another notice."}}, {"id": "community-other"}):
            with self.assertRaises(AssertionError, msg=str(wrong)):
                go("room", profile=go(*ALL[:3]), found=app({**expect.LAYOUT, **wrong}))

    def test_a_saved_number_for_a_switch_is_refused(self):
        before = go(*ALL[:3])
        found = expect.after("room", before, app(), time.time())
        self.assertEqual(expect.after("room", before, found, time.time()), found)
        with self.assertRaises(AssertionError):
            expect.after("room", before, {**found, "low_effects": 0}, time.time())

    def test_more_of_a_file_than_was_approved_is_not_the_told_end(self):
        for kept in ("Wren", "Night archivist", expect.TAKEN["id"], expect.here(expect.PEOPLE[0]), "crew.json", "C:\\files"):
            end = go(*ALL)
            end["custom_crew"]["members"][0]["note"] = kept
            with self.assertRaises(AssertionError, msg=kept):
                expect.told(end)

    def test_a_permission_a_memory_or_a_lost_line_is_not_the_told_end(self):
        def change(section, value):
            end = go(*ALL)
            end[section] = value
            return end
        lost = go(*ALL[:4])
        for end in (change("agent_policy", {"rules": {}}), change("crew_memory", {"june": []}), lost):
            with self.assertRaises(AssertionError):
                expect.told(end)

    def test_both_apps_are_held_to_this_rule(self):
        self.assertEqual((linux.Brought.rule, linux.Brought.after, linux.Brought.word), (expect, expect.after, "brought"))
        self.assertEqual(windows.JOURNEYS["brought"][:2], (expect, 5))
        self.assertEqual(sum("saves" in step for step in steps()), 5)


class Asked(unittest.TestCase):
    def test_each_page_asks_for_one_json_file(self):
        def desk(**asked):
            request = {"window": "x11:1", "one": True, "file": True, "endings": ["json"], **asked}

            def need(true, wrong):
                assert true, wrong
            return types.SimpleNamespace(portal=types.SimpleNamespace(request=lambda _: request), own="x11:1", need=need)
        for room in ("Crew Quarters", "HYPERNET"):
            chosen_linux.check(desk(), room)
            for wrong in ({"file": False}, {"one": False}, {"endings": ["json", "md"]}, {"endings": []}):
                with self.assertRaises(AssertionError, msg=(room, wrong)):
                    chosen_linux.check(desk(**wrong), room)


if __name__ == "__main__":
    unittest.main()
