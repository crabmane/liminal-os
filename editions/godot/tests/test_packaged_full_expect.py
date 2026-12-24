"""packaged_full_expect.py and its fixture, checked without the app."""
import copy
from pathlib import Path
import re
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_linux
import packaged_chosen_windows
import packaged_full_expect as expect
import packaged_full_linux as linux
import packaged_full_windows as windows
import packaged_journeys_macos as mac
import packaged_work_expect as work

SOURCE = Path(__file__).resolve().parents[1] / "src"
TIME = "2025-12-24T09:53:21Z"


def steps():
    return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]


def shown(name):
    step, = [step for step in steps() if step["name"] == name]
    return step["shows"]


def number(name, constant):
    return int(re.search(rf"^const {constant} := (\d+)$", (SOURCE / name).read_text(encoding="utf-8"), re.M)[1])


def go(*effects):
    profile = None
    with mock.patch.object(expect, "stamp", lambda text, since: text):
        for effect in effects:
            profile = expect.after(effect, profile, {"dead_signal": {"utc": TIME}}, 0)
    return profile


def searched(folder):
    """One search of this folder, by the app's own order and limits: what it finds, what it does not read, and what it leaves."""
    inside = {}
    for name in expect.FILES:
        if name.startswith(folder + "/"):
            below, _, file = name[len(folder) + 1:].rpartition("/")
            inside.setdefault(below, []).append(file)
    named, over, spent, read, found, unread = 0, 0, 0, 0, [], []
    entered = sorted(inside)[:expect.FOLDERS]
    for below in entered:
        for file in sorted(inside[below]):
            if named == expect.NAMES:
                over += 1
                continue
            named += 1
            name = f"{below}/{file}".lstrip("/")
            text = expect.FILES[f"{folder}/{name}"]
            if spent + len(text) > expect.READ:
                unread.append(name)
                continue
            read, spent = read + 1, spent + len(text)
            found += [f"{name}: 1 line ({at})" for at, words in enumerate(text.split("\n"), 1) if expect.WORD in words]
    return {"entered": len(entered), "left": len(inside) - len(entered), "named": named, "over": over, "read": read, "bytes": spent, "found": found, "unread": unread}


class Limits(unittest.TestCase):
    def test_they_are_the_apps(self):
        for constant, value in (("DOCUMENT_PART_LIMIT", expect.PART), ("DOCUMENT_PARTS_LIMIT", expect.PARTS), ("SEARCH_FOLDER_LIMIT", expect.FOLDERS),
                                ("SEARCH_NAME_LIMIT", expect.NAMES), ("SEARCH_TOTAL_LIMIT", expect.READ)):
            self.assertEqual(number("scoped_text.gd", constant), value, constant)

    def test_the_book_is_as_long_as_a_document_may_be(self):
        book = expect.FILES["book.txt"].encode()
        self.assertEqual(len(book), expect.PART * expect.PARTS)
        rows = book.split(b"\n")
        self.assertEqual((len(rows), rows[-1], {len(row) for row in rows[:-1]}), (32769, b"", {63}))  # So each part is filled to the byte.
        self.assertEqual([at for at, row in enumerate(rows, 1) if b"beacon" in row.lower()], [32768])

    def test_reef_is_every_limit_exactly_and_the_word_is_in_the_last_file_read(self):
        self.assertEqual(searched("reef"), {"entered": 512, "left": 0, "named": 2048, "over": 0, "read": 2048, "bytes": 4194304, "found": ["c511/d.md: 1 line (32)"], "unread": []})
        self.assertEqual([name for name, text in expect.reef().items() if "beacon" in text], ["reef/c511/d.md"])
        self.assertEqual(max(expect.reef()), "reef/d.md")  # A folder's own files come before its subfolders'.

    def test_shoal_is_over_each_limit_by_one(self):
        self.assertEqual(searched("shoal"), {"entered": 512, "left": 1, "named": 2048, "over": 1, "read": 2047, "bytes": 4194304 - 2047, "found": ["c510/d.md: 1 line (32)"], "unread": ["c511/d.md"]})
        self.assertEqual([name for name, text in expect.shoal().items() if "beacon" in text],
                         ["shoal/c510/d.md", "shoal/c511/d.md", "shoal/c512/a.md", "shoal/c511/e.md"])  # So a search that went one further would tell.

    def test_every_file_fits_a_review(self):
        sizes = {len(text) for name, text in expect.FILES.items() if name != "book.txt"}
        self.assertEqual(sizes, {2048, 2049})
        self.assertLess(max(sizes), number("scoped_text.gd", "REVIEW_LIMIT"))


class Fixture(unittest.TestCase):
    def test_what_the_book_shows_is_worked_out(self):
        rows = expect.FILES["book.txt"].split("\n")
        self.assertEqual(shown("read it in parts"), ["book.txt: 2097152 bytes and 32768 lines, in 64 parts cut at line ends.", "Review part 64 of 64 (lines 32257 to 32768)"])
        self.assertEqual(shown("find it in what is held")[1], "Part 64, line 512 (line 32768 of the file): " + rows[-2])
        for name in ("review the found part", "preview the found part"):
            self.assertEqual(shown(name)[1:], ["\n".join(rows[32256:32258]), "\n".join(rows[32766:32768])], name)
        self.assertEqual(shown("preview the found part")[0], expect.note())

    def test_what_the_searches_show_is_worked_out(self):
        over, whole = searched("shoal"), searched("reef")
        said = shown("search shoal")
        self.assertEqual(said[0], f"Stopped at {over['entered']} folders: {over['left']} more folder was found and not entered.")
        self.assertTrue(said[1].startswith(f"{over['over']} more source file is in these folders and not looked through"))
        self.assertTrue(said[2].startswith(f"{len(over['unread'])} listed file was not read."))
        self.assertTrue(said[3].endswith("\n" + over["found"][0]))
        self.assertEqual(said[4], f"Not read:\n{over['unread'][0]}: This file is larger than what is left of the 4 MiB one search reads.")
        self.assertEqual(shown("search reef")[0], "Every subfolder found was entered.")
        self.assertTrue(shown("search reef")[1].endswith("\n" + whole["found"][0]))
        text = expect.FILES["reef/c511/d.md"]
        self.assertEqual(shown("read the found file"), ["c511/d.md", text])
        self.assertEqual(shown("preview the review")[1], text)

    def test_the_words_of_the_notes_are_the_apps(self):
        panel = (SOURCE / "dead_signal_panel.gd").read_text(encoding="utf-8")
        for words in ("Stopped at %d folders: %d more folder%s found and not entered.", "not looked through: one search takes 2,048 file names.",
                      "1 listed file was not read. The reason is beside its name.", "Every subfolder found was entered.", "by file, with line numbers in brackets:\\n", '"Not read:\\n"'):
            self.assertIn(words, panel)
        self.assertIn('"This file is larger than what is left of the 4 MiB one search reads."', (SOURCE / "scoped_text.gd").read_text(encoding="utf-8"))

    def test_every_chooser_is_answered_by_the_very_next_step(self):
        rows = steps()
        asked = [at for at, step in enumerate(rows) if "asks" in step]
        self.assertEqual([at + 1 for at in asked], [at for at, step in enumerate(rows) if step["key"] == "choose"])
        self.assertEqual([(rows[at]["asks"], rows[at + 1]["file"]) for at in asked], [("ABYSSAL", "book.txt"), ("a folder", "shoal"), ("a folder", "reef")])

    def test_only_a_part_and_a_count_are_saved_and_nothing_is_left(self):
        self.assertEqual([step["saves"] for step in steps() if "saves" in step], ["last part", "count"])
        gone = {step["name"]: step.get("removes", []) + step.get("clears", []) for step in steps() if "removes" in step or "clears" in step}
        self.assertEqual(gone, {"read it in parts": ["book.txt"], "search shoal": ["shoal"], "approve and count": ["reef"]})

    def test_the_large_steps_name_their_time_and_no_other_does(self):
        self.assertEqual({step["name"]: step["works"] for step in steps() if "works" in step},
                         {"read it in parts": 10, "find it in what is held": 5, "search shoal": 30, "search reef": 30})
        waits = []
        for module, kind, base in ((linux, linux.Full, packaged_chosen_linux.Chosen), (windows, windows.Full, packaged_chosen_windows.Chooser)):
            desk = kind.__new__(kind)
            with mock.patch.object(base, "send", lambda _desk, step: waits.append(step["name"])), mock.patch.object(module.time, "sleep", waits.append):
                desk.send({"name": "search", "works": 30})
                desk.send({"name": "to a button"})
        self.assertEqual(waits, ["search", 30, "to a button", 0] * 2)

    def test_every_key_is_one_the_rehearsals_can_send(self):
        kind = mac.JOURNEYS["full"][3]
        self.assertTrue(issubclass(kind, windows.Full) and issubclass(kind, mac.Chooser))
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "Return", "type", "choose"), step["name"])
            self.assertEqual(len([mac.command(events) for events in kind.presses(expect, step)]), 0 if step["key"] == "choose" else step["times"], step["name"])
        self.assertEqual([step["text"] for step in steps() if step["key"] == "type"], ["beacon"] * 3)
        self.assertEqual(sum(step["times"] for step in steps()), 219)

    def test_the_desks_hold_it_to_this_rule(self):
        self.assertEqual((linux.Full.rule, linux.Full.after, linux.Full.word), (expect, expect.after, "full"))
        self.assertEqual(windows.JOURNEYS["full"][:2], (expect, 2))


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        end = go("last part", "count")
        self.assertEqual(end["notes"], {"Imported book.txt, part 64 of 64": expect.FILES["book.txt"][-32768:]})
        self.assertEqual({key: end["dead_signal"][key] for key in ("line_count", "todos", "long_lines", "source_label", "utc")},
                         {"line_count": 33, "todos": 0, "long_lines": 0, "source_label": "c511/d.md", "utc": TIME})
        self.assertEqual(expect.told(end), {"document_bytes": 2097152, "parts": 64, "counted": "c511/d.md", "folders_searched": 512, "files_searched": 2048, "bytes_searched": 4194304,
                                            "chosen": 3, "cancelled": 0})
        self.assertEqual({**end, "notes": {}, "dead_signal": work.EMPTY["dead_signal"]}, work.EMPTY)

    def test_what_does_not_fit_is_refused(self):
        for effects in (("count",), ("last part", "last part"), ("last part", "count", "count"), ("last part", "tea")):
            with self.assertRaises(AssertionError, msg=effects):
                go(*effects)
        found = copy.deepcopy(go("last part", "count"))
        found["dead_signal"]["checks"]["tls_off"]["count"] = False
        with mock.patch.object(expect, "stamp", lambda text, since: text), self.assertRaisesRegex(AssertionError, "true or false"):
            expect.after("count", go("last part"), found, 0)

    def test_a_profile_that_kept_too_much_is_told(self):
        end = go("last part", "count")
        for change in ({"notes": {}}, {"notes": {**end["notes"], "more": "x"}}, *({"model_usage": [word]} for word in ("a beacon", "reef", "shoal", "calm sea", "c510", "/x/files", "C:\\files"))):
            with self.assertRaises(AssertionError, msg=change):
                expect.told({**end, **change})


class Files(unittest.TestCase):
    def test_they_are_written_byte_for_byte_and_cleared_by_the_steps(self):
        few = {name: text for name, text in expect.FILES.items() if name == "book.txt" or "/c51" in name}
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(expect, "FILES", few):
            folder = expect.put(Path(tmp) / "files")
            self.assertTrue(all((folder / name).read_bytes() == text.encode() for name, text in few.items()))
            for step in steps():
                expect.remove(folder, step)
                there = {path.relative_to(folder).parts[0] for path in expect.chosen.left(folder)}
                if step["name"] in ("read it in parts", "search shoal", "approve and count"):
                    self.assertEqual(there, {"read it in parts": {"shoal", "reef"}, "search shoal": {"reef"}, "approve and count": set()}[step["name"]])
            with self.assertRaises(AssertionError):
                expect.remove(folder, {"clears": ["reef"]})

    def test_a_line_is_never_longer_than_told(self):
        self.assertEqual(expect.line("a"), "a" + "." * 62 + "\n")
        for words in ("a" * 64, "é"):
            with self.assertRaises(AssertionError):
                expect.line(words)


if __name__ == "__main__":
    unittest.main()
