"""packaged_wide_expect.py and its fixture, checked without the app."""
import copy
from pathlib import Path
import re
import tempfile
import unittest

import packaged_journeys_macos as mac
import packaged_wide_expect as expect
import packaged_wide_linux as linux
import packaged_wide_windows as windows
import packaged_work_expect as work

SOURCE = Path(__file__).resolve().parents[1] / "src"
EFFECTS = ("found part", "cut part")


def steps():
    return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]


def shown(name):
    step, = [step for step in steps() if step["name"] == name]
    return step["shows"]


def go(*effects, profile=None):
    for effect in effects:
        want = copy.deepcopy(work.EMPTY if profile is None else profile)
        profile = expect.after(effect, profile, want, 0)
    return profile


def number(name, constant):
    return int(re.search(rf"^const {constant} := (\d+)$", (SOURCE / name).read_text(encoding="utf-8"), re.M)[1])


class Limits(unittest.TestCase):
    def test_they_are_the_apps(self):
        for constant, value in (("DOCUMENT_PART_LIMIT", expect.PART), ("REVIEW_LIMIT", expect.REVIEWED), ("SEARCH_FILE_LIMIT", expect.SEARCHED),
                                ("SEARCH_LINES_KEPT", expect.KEPT), ("SEARCH_LINE_SHOWN", expect.SHOWN), ("SEARCH_LINE_LEAD", expect.LEAD)):
            self.assertEqual(number("scoped_text.gd", constant), value, constant)

    def test_the_folder_is_one_past_each_limit_of_a_listing(self):
        folders = {name.split("/")[1] for name in expect.FILES if name.count("/") == 2}
        self.assertEqual(len(folders), number("scoped_text.gd", "SUBFOLDER_LIST_LIMIT") + 2)
        self.assertEqual(sum(name.startswith("coast/log/") for name in expect.FILES), number("scoped_text.gd", "FOLDER_LIST_LIMIT") + 1)
        self.assertEqual(sorted(folders)[-2:], ["bay25", "log"])  # Both of the folders past the limit hold a found line.
        self.assertTrue(expect.lanterns(expect.FILES["coast/bay25/note.txt"]) and expect.lanterns(expect.FILES["coast/log/day65.txt"]))

    def test_one_file_is_too_long_for_a_review_and_one_for_a_search_by_a_byte(self):
        sizes = {name: len(text.encode()) for name, text in expect.FILES.items() if name != expect.LONG}
        self.assertEqual([name for name, size in sizes.items() if size > expect.REVIEWED], ["coast/keeper.md", "coast/over.txt"])
        self.assertEqual(sizes["coast/over.txt"], expect.SEARCHED + 1)
        self.assertTrue(expect.lanterns(expect.FILES["coast/over.txt"]))  # So a search that opened it would tell.
        self.assertGreater(len(expect.lanterns(expect.FILES["coast/keeper.md"])), expect.KEPT)

    def test_the_document_has_more_parts_than_a_page_shows_at_a_glance(self):
        self.assertGreater(len(expect.parts()), number("abyssal_panel.gd", "PARTS_AT_A_GLANCE"))
        self.assertLessEqual(len(expect.parts()), number("scoped_text.gd", "DOCUMENT_PARTS_LIMIT"))


class Parts(unittest.TestCase):
    def test_together_they_are_the_document_and_each_fits_a_note(self):
        rows = expect.parts()
        self.assertEqual("".join(text for _, _, text, _ in rows), expect.FILES[expect.LONG])
        self.assertTrue(all(0 < len(text) <= expect.PART for _, _, text, _ in rows))

    def test_only_the_long_line_is_cut_inside_and_after_a_space(self):
        rows = expect.parts()
        self.assertEqual([at for at, row in enumerate(rows) if not row[2].endswith("\n")], [3])
        self.assertEqual([at for at, row in enumerate(rows) if row[3]], [4])
        self.assertTrue(rows[3][2].endswith(" ") and rows[3][0] == rows[3][1] == rows[4][0])
        self.assertGreater(len(rows[3][2] + rows[4][2].split(" ")[0]) + 1, expect.PART)  # One word more would not have fitted.

    def test_no_line_more_would_have_fitted(self):
        rows = expect.parts()
        for one, next_one in zip(rows, rows[1:]):
            if not next_one[3]:
                self.assertGreater(len(one[2] + next_one[2].split("\n")[0]) + 1, expect.PART)

    def test_the_line_numbers_are_the_files_own(self):
        lines = expect.FILES[expect.LONG].split("\n")
        for first, last, text, inside in expect.parts():
            own = text.rstrip("\n").split("\n")
            self.assertEqual(len(own), last - first + 1)
            self.assertEqual(own[-1] if len(own) > 1 or not inside else own[0], lines[last - 1] if len(own) > 1 else own[-1])
        for number, line, at, words in expect.beacons():
            self.assertEqual(expect.parts()[number - 1][2].split("\n")[line - 1], words)
            self.assertEqual(lines[at - 1], words)

    def test_the_kept_ones_are_the_found_one_and_the_cut_one(self):
        self.assertEqual(expect.saved(), (9, 5))


class Fixture(unittest.TestCase):
    def test_the_two_parts_are_all_it_saves_and_the_search_saves_nothing(self):
        self.assertEqual([[step["saves"] for step in expect.FIXTURE[part] if "saves" in step] for part in ("first", "restart")], [list(EFFECTS), []])

    def test_every_chooser_is_answered_by_the_very_next_step(self):
        rows = steps()
        asked = [at for at, step in enumerate(rows) if "asks" in step]
        self.assertEqual([at + 1 for at in asked], [at for at, step in enumerate(rows) if step["key"] in ("choose", "cancel")])
        self.assertEqual([(rows[at]["asks"], rows[at + 1]["file"]) for at in asked], [("ABYSSAL", "tides.txt"), ("a folder", "coast")])

    def test_the_document_is_gone_before_it_is_searched_and_the_folder_before_the_last_search(self):
        rows = steps()
        gone = {name: at for at, step in enumerate(rows) for name in step.get("removes", [])}
        self.assertEqual(sorted(gone), sorted(expect.FILES))
        self.assertLess(gone["tides.txt"], next(at for at, step in enumerate(rows) if step["name"] == "find it in what is held"))
        self.assertEqual({at for name, at in gone.items() if name != "tides.txt"}, {len(rows) - 4})
        self.assertEqual((rows[-1]["title"], rows[-1]["shows"]), ("DEAD SIGNAL · Whole Folder Search", ["Every subfolder found was entered."]))

    def test_the_words_typed_are_the_ones_looked_for(self):
        self.assertEqual([step["text"] for step in steps() if step["key"] == "type"], [expect.FIND, expect.WORD])

    def test_what_the_document_shows_is_worked_out(self):
        self.assertIn("in 11 parts cut at line ends, and 1 time inside a line longer than 32 KiB.", shown("read it in parts")[0])
        self.assertIn(f"{len(expect.FILES[expect.LONG])} bytes and {expect.parts()[-1][1]} lines", shown("read it in parts")[0])
        self.assertEqual(shown("find it in what is held")[1].split("\n"),
                         [f"Part {number}, line {line} (line {at} of the file): {words}" for number, line, at, words in expect.beacons()])
        self.assertIn("is the rest of line 1201 of the file.", shown("review the cut part")[0])
        for name, at in (("review the found part", 9), ("preview the found part", 9), ("review the cut part", 5), ("preview the cut part", 5)):
            text = expect.parts()[at - 1][2]
            self.assertTrue(text.startswith(shown(name)[1]) and text.rstrip("\n").endswith(shown(name)[2]), name)

    def test_what_the_search_shows_is_worked_out(self):
        rows = expect.lanterns(expect.FILES["coast/keeper.md"])
        self.assertEqual(shown("look for it")[0].split("\n")[0], f"keeper.md: {len(rows)} lines (first 8: {', '.join(str(at) for at, _ in rows[:8])}), over 8 KiB")
        self.assertEqual(shown("show the lines")[0].split("\n")[1:], [f"line {at}{expect.cut(line)[0]}: {expect.cut(line)[1]}" for at, line in rows[:8]])
        self.assertEqual(shown("show every line of it")[1].split("\n"), [f"line {at}: {line}" for at, line in rows])
        self.assertIn(f"the longest here has {max(len(line) for _, line in rows)} characters", shown("show every line of it"))

    def test_a_long_line_is_shown_around_the_word(self):
        self.assertEqual(expect.cut("a lantern"), ("", "a lantern"))
        for lead, tail, first in ((200, 200, 171), (0, 200, 1), (200, 0, 88), (200, 5, 93)):
            line = "x" * lead + "Lantern" + "y" * tail
            where, words = expect.cut(line)
            self.assertEqual((where, len(words)), (f", characters {first} to {first + 119} of {len(line)}", 120))
            self.assertIn("Lantern", words)

    def test_every_key_is_one_the_rehearsals_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "Return", "type", "choose"), step["name"])
            self.assertEqual(len(windows.chosen.Chooser.presses(expect, step)), 0 if step["key"] == "choose" else step["times"], step["name"])


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(go(*EFFECTS)), {"document_bytes": 316954, "parts": 11, "parts_kept": 2, "document_lines_found": 3, "files_searched": 91,
                                                     "not_read": 1, "lines_found": 14, "files_found": 3, "chosen": 2, "cancelled": 0})

    def test_a_part_too_early_twice_or_unknown_is_refused(self):
        for effect, before in (("cut part", None), ("found part", go("found part")), ("cut part", go(*EFFECTS)), ("part 1", None)):
            with self.assertRaises(AssertionError, msg=effect):
                go(effect, profile=before)

    def test_the_files_are_written_byte_for_byte_and_all_deleted(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = expect.put(Path(tmp) / "files")
            self.assertEqual({path.relative_to(folder).as_posix(): path.read_bytes() for path in expect.chosen.left(folder)}, {name: text.encode() for name, text in expect.FILES.items()})
            for step in steps():
                expect.remove(folder, step)
            self.assertEqual(expect.chosen.left(folder), [])

    def test_kept_names_words_or_a_path_are_not_the_told_end(self):
        for kept in ("coast", "keeper.md", "over.txt", "The Lantern is lit", "Beacon", "/tmp/files", "swell swell"):
            end = go(*EFFECTS)
            end["dead_signal"] = {"source_label": kept}
            with self.assertRaises(AssertionError, msg=kept):
                expect.told(end)

    def test_a_part_that_lost_a_line_or_a_note_more_is_not_the_told_end(self):
        for name, body in ((expect.note(9), expect.parts()[8][2][:-1]), ("log", "kept")):
            end = go(*EFFECTS)
            end["notes"][name] = body
            with self.assertRaises(AssertionError, msg=name):
                expect.told(end)

    def test_every_app_is_held_to_this_rule(self):
        self.assertEqual((linux.Wide.rule, linux.Wide.after, linux.Wide.word), (expect, expect.after, "wide"))
        self.assertEqual(windows.JOURNEYS["wide"][:2], (expect, 2))
        self.assertEqual(mac.JOURNEYS["wide"][:2], (expect, 2))


if __name__ == "__main__":
    unittest.main()
