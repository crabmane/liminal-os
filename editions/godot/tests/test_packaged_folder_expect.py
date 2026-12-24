"""packaged_folder_expect.py and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import re
import tempfile
import time
import types
import unittest
from unittest import mock

import packaged_chosen_linux as chosen_linux
import packaged_folder_expect as expect
import packaged_folder_linux as linux
import packaged_folder_windows as windows
import packaged_work_expect as work

SOURCE = Path(__file__).resolve().parents[1] / "src"


def app():
    """What an app would have on disk after the count, as far as the rule reads it."""
    return {**copy.deepcopy(work.EMPTY), "dead_signal": {"utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}}


def go(*effects, profile=None):
    for effect in effects:
        profile = expect.after(effect, profile, app(), time.time() - 5)
    return profile


def steps():
    return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]


class Fixture(unittest.TestCase):
    def test_the_count_and_the_two_parts_are_all_it_saves(self):
        self.assertEqual([[step["saves"] for step in expect.FIXTURE[part] if "saves" in step] for part in ("first", "restart")], [["count"], ["part 1", "part 2"]])

    def test_every_chooser_is_answered_by_the_very_next_step(self):
        rows = steps()
        asked = [at for at, step in enumerate(rows) if "asks" in step]
        self.assertEqual([at + 1 for at in asked], [at for at, step in enumerate(rows) if step["key"] in ("choose", "cancel")])
        self.assertEqual([(rows[at]["asks"], rows[at + 1].get("file")) for at in asked],
                         [("a folder", None), ("a folder", "harbor"), ("a folder", "harbor"), ("ABYSSAL", "pilot.md")])

    def test_the_log_is_deleted_after_it_was_listed_and_before_it_is_read(self):
        rows = steps()
        listed = next(at for at, step in enumerate(rows) if "Open log.md for review" in step.get("shows", []))
        gone = next(at for at, step in enumerate(rows) if "harbor/log.md" in step.get("removes", []))
        read = next(at for at, step in enumerate(rows) if step["name"] == "read the deleted log")
        self.assertTrue(listed < gone < read)
        self.assertEqual(rows[read]["status"], "This file could not be opened.")

    def test_the_document_is_gone_before_a_part_is_saved(self):
        rows = expect.FIXTURE["restart"]
        gone = next(at for at, step in enumerate(rows) if "pilot.md" in step.get("removes", []))
        self.assertLess(gone, min(at for at, step in enumerate(rows) if "saves" in step))
        self.assertEqual(sorted(name for step in steps() for name in step.get("removes", [])), sorted(expect.FILES))

    def test_the_search_types_the_words_and_shows_the_lines_worked_out(self):
        self.assertEqual([step["text"] for step in expect.FIXTURE["first"] if step["key"] == "type"], list(expect.WORDS))
        shown = {step["name"]: step["shows"] for step in steps() if "shows" in step}
        self.assertEqual(shown["look for either"], ["lamps.py: 3 lines (1, 2, 4)\nquay/crane.gd: 2 lines (2, 3)"])
        told = [line for page in shown["show the lines"] for line in page.split("\n") if line.startswith("line ")]
        self.assertEqual(told, [f"line {number}: {line}" for rows in expect.holds().values() for number, line in rows])
        self.assertEqual(shown["find it"], ["Line 3: " + expect.FILES["pilot.md"].split("\n")[2]])

    def test_every_key_is_one_both_rehearsals_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "Return", "type", "choose", "cancel"), step["name"])
            self.assertEqual(len(windows.chosen.Chooser.presses(expect, step)), 0 if step["key"] in ("choose", "cancel") else step["times"], step["name"])


class Files(unittest.TestCase):
    def test_they_are_written_byte_for_byte_and_folders_may_stay(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = expect.put(Path(tmp) / "files")
            self.assertEqual({path.relative_to(folder).as_posix(): path.read_bytes() for path in expect.chosen.left(folder)}, {name: text.encode() for name, text in expect.FILES.items()})
            for step in steps():
                expect.remove(folder, step)
            self.assertEqual((expect.chosen.left(folder), (folder / "harbor" / "quay").is_dir()), ([], True))

    def test_one_file_of_the_folder_is_not_a_source_file(self):
        endings = expect.chosen.SECTIONS["DEAD SIGNAL"]
        self.assertEqual([name for name in expect.FILES if name.startswith("harbor/") and name.rsplit(".")[-1] not in endings], ["harbor/chart.bin"])
        self.assertTrue(any(word in expect.FILES["harbor/chart.bin"] for word in expect.WORDS))  # So a search that opened it would tell.

    def test_the_limits_are_the_apps(self):
        source = (SOURCE / "scoped_text.gd").read_text(encoding="utf-8")
        self.assertEqual(int(re.search(r"const DOCUMENT_PART_LIMIT := (\d+)", source)[1]), expect.PART)
        self.assertGreaterEqual(min(map(len, expect.WORDS)), int(re.search(r"const SEARCH_WORD_MIN := (\d+)", source)[1]))


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        told = expect.told(go("count", "part 1", "part 2"))
        self.assertEqual({name: told[name] for name in told if name != "part_bytes"},
                         {"counted": "quay/crane.gd", "lines_counted": 4, "lines_found": 5, "refused": 2, "parts": 2, "chosen": 3, "cancelled": 1})
        self.assertTrue(0 < told["part_bytes"][1] < told["part_bytes"][0] <= expect.PART)

    def test_a_text_is_cut_at_line_ends_and_filled_in_order(self):
        text = "a" * 20000 + "\n" + "b" * 12767 + "\n" + "é" * 10 + "\nlast"
        self.assertEqual([(first, last, len(body.encode())) for first, last, body in expect.parts(text)], [(1, 1, 20001), (2, 4, 12793)])
        self.assertEqual("".join(body for _, _, body in expect.parts(text)), text)
        self.assertEqual([(first, last) for first, last, _ in expect.parts("a" * 32767 + "\nb\n")], [(1, 1), (2, 2)])

    def test_a_part_too_early_too_late_or_unknown_is_refused(self):
        for effect, before in (("part 1", copy.deepcopy(work.EMPTY)), ("part 2", go("count")), ("part 1", go("count", "part 1")), ("count", go("count")), ("part 3", go("count", "part 1", "part 2"))):
            with self.assertRaises(AssertionError, msg=effect):
                go(effect, profile=before)

    def test_a_count_from_another_day_is_refused(self):
        found = app()
        found["dead_signal"]["utc"] = "2026-01-02T03:04:05Z"
        with self.assertRaises(AssertionError):
            expect.after("count", None, found, time.time() - 5)

    def test_kept_names_words_or_a_path_are_not_the_told_end(self):
        for kept in ("harbor/quay/crane.gd", "log.md", "/tmp/files", "lamps = 4", "var hook"):
            end = go("count", "part 1", "part 2")
            end["dead_signal"]["source_label"] = kept
            with self.assertRaises(AssertionError, msg=kept):
                expect.told(end)

    def test_a_document_that_lost_a_line_or_gained_a_note_is_not_the_told_end(self):
        for name, body in ((expect.note(1), "Slack water at noon.\n"), ("log", "kept")):
            end = go("count", "part 1", "part 2")
            end["notes"][name] = body
            with self.assertRaises(AssertionError, msg=name):
                expect.told(end)

    def test_both_apps_are_held_to_this_rule(self):
        self.assertEqual((linux.Folder.rule, linux.Folder.after, linux.Folder.word), (expect, expect.after, "folder"))
        self.assertEqual(windows.JOURNEYS["folder"][:2], (expect, 3))


class WindowsChooser(unittest.TestCase):
    """Windows' chooser for a folder, which takes the typed path as a place to go to first."""
    def presses(self, closes_after):
        kind, sent = windows.chosen.Chooser, []
        desk = kind.__new__(kind)
        desk.again = 0
        desk.gone = lambda: len(sent) >= closes_after
        desk.until = lambda _seconds, done: done()
        desk.hand = lambda presses: sent.extend(presses)
        with mock.patch.object(windows.chosen.base, "presses", side_effect=lambda key: key):
            desk.into_folder()
        return sent

    def test_it_gets_no_more_presses_than_it_needs(self):
        self.assertEqual([self.presses(count) for count in (0, 1, 3, 9)], [[], ["Return"], ["Return", "Tab", "space"], ["Return", "Tab", "space"]])

    def test_only_a_chosen_folder_gets_them(self):
        kind = windows.chosen.Chooser
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(windows.chosen, "base"), mock.patch.object(windows.chosen, "typed", return_value=[]), mock.patch.object(windows.chosen.time, "sleep"):
            for step, folder in (({"key": "choose", "file": "harbor"}, True), ({"key": "choose", "file": "pilot.md"}, False), ({"key": "cancel"}, False)):
                desk = mock.Mock(files=expect.put(Path(tmp) / str(len(step["key"] + step.get("file", "")))), rule=expect, chosen=0, cancelled=0, sent=[], starts=1)
                desk.answer.side_effect = lambda path, name, desk=desk: kind.answer(desk, path, name)
                kind.send(desk, {"name": "answer", **step})
                self.assertEqual(desk.into_folder.called, folder, step)


class Asked(unittest.TestCase):
    def desk(self, **asked):
        request = {"window": "x11:1", "one": True, "file": False, "endings": [], **asked}

        def need(true, wrong):
            assert true, wrong
        return types.SimpleNamespace(portal=types.SimpleNamespace(request=lambda _: request), own="x11:1", need=need)

    def test_a_folder_is_asked_for_as_one_folder(self):
        chosen_linux.check(self.desk(), "a folder")
        for wrong in ({"file": True}, {"one": False}, {"window": "x11:2"}, {"endings": ["md"]}):
            with self.assertRaises(AssertionError, msg=str(wrong)):
                chosen_linux.check(self.desk(**wrong), "a folder")

    def test_a_room_that_wants_a_file_is_not_content_with_a_folder(self):
        with self.assertRaises(AssertionError):
            chosen_linux.check(self.desk(endings=expect.chosen.SECTIONS["ABYSSAL"]), "ABYSSAL")


if __name__ == "__main__":
    unittest.main()
