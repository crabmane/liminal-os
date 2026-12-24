"""packaged_sought_expect.py and its fixture, checked without the app."""
import copy
import hashlib
from pathlib import Path
import re
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_linux
import packaged_journeys_macos as mac
import packaged_sought_expect as expect
import packaged_sought_linux as linux
import packaged_sought_windows as windows
import packaged_work_expect as work

SOURCE = Path(__file__).resolve().parents[1] / "src"
TIME = "2025-12-24T09:53:21Z"
WHOLE, PIECE = r"(?<!\w){}(?!\w)", "{}"


def steps(part=None):
    return [step for name in ("first", "restart") if part in (None, name) for step in expect.FIXTURE[name]]


def the(name, part):
    step, = [step for step in steps(part) if step["name"] == name]
    return step


def go(*effects):
    profile = None
    with mock.patch.object(expect, "stamp", lambda text, since: text):
        for effect in effects:
            profile = expect.after(effect, profile, {"dead_signal": {"utc": TIME}}, 0)
    return profile


def found(folder, *sought, place=""):
    """The subfolders one search finds, in the order it walks them, and the found line of each. sought are regular expressions."""
    rows = {}
    for name in sorted(expect.FILES):
        chosen, inside, _file = name.split("/")
        for number, line in enumerate(expect.FILES[name].split("\n"), 1):
            for one in sought:
                exact = {"": one, "start": rf"\A(?:{one})", "end": rf"(?:{one})\Z"}[place]
                if chosen == folder and re.search(exact, line, re.I):
                    rows[inside] = number
    return rows


class Searches(unittest.TestCase):
    """Each search of the journey, and each that is wrong in one way: the button that is pressed leads the wrong one elsewhere."""

    def test_two_whole_words_at_the_end(self):
        ebb, flood = (WHOLE.format(word) for word in expect.WORDS)
        self.assertEqual(found("haven", ebb, flood, place="end"), {"berth3": 5, "berth4": 6})
        wrong = {"part of a word": found("haven", *expect.WORDS, place="end"), "anywhere": found("haven", ebb, flood), "at the start": found("haven", ebb, flood, place="start"),
                 "the first word alone": found("haven", ebb, place="end"), "the second word alone": found("haven", flood, place="end")}
        self.assertEqual({why: list(rows) for why, rows in wrong.items()},
                         {"part of a word": ["berth1", "berth3", "berth4"], "anywhere": ["berth2", "berth3", "berth4", "berth5"], "at the start": ["berth5"],
                          "the first word alone": ["berth4"], "the second word alone": ["berth3"]})
        for why, rows in wrong.items():
            self.assertNotEqual(list(rows)[1:2], ["berth4"], why)

    def test_a_pattern_at_the_start(self):
        self.assertEqual(expect.PATTERN, "b?oy*\\*")
        self.assertEqual(found("strand", r"b.oy.*\*", place="start"), {"pier5": 7 + 5, "pier6": 7 + 6})
        wrong = {"anywhere": found("strand", r"b.oy.*\*"), "a pattern to the end": found("strand", r"b.oy.*\*", place="end"), "the last * a run": found("strand", r"b.oy.*", place="start"),
                 "? for none or one": found("strand", r"b.?oy.*\*", place="start"), "? for many": found("strand", r"b.+?oy.*\*", place="start"),
                 "? as typed": found("strand", r"b\?oy.*\*", place="start"), "* as typed": found("strand", r"b.oy\*\*", place="start"),
                 "all as typed": found("strand", re.escape(expect.PATTERN), place="start")}
        self.assertEqual({why: list(rows)[:1] for why, rows in wrong.items()},
                         {"anywhere": ["pier1"], "a pattern to the end": ["pier1"], "the last * a run": ["pier2"], "? for none or one": ["pier3"], "? for many": ["pier4"],
                          "? as typed": ["pier6"], "* as typed": [], "all as typed": ["pier6"]})

    def test_no_two_files_are_counted_alike(self):
        self.assertEqual(len({len(text.split("\n")) for text in expect.FILES.values()}), 11)
        for folder, lit in expect.LIT.items():
            self.assertEqual(expect.FILES[f"{folder}/log.md"].split("\n")[-3:], [lit, "Nothing more.", ""])


class Fixture(unittest.TestCase):
    def test_the_right_folder_is_opened(self):
        ebb, flood = (WHOLE.format(word) for word in expect.WORDS)
        rows = {"first": list(found("haven", ebb, flood, place="end")), "restart": list(found("strand", r"b.oy.*\*", place="start"))}
        for part, name, tabs, at in (("first", "to the second found folder", 9, 1), ("restart", "to the first found folder", 8, 0)):
            step = the(name, part)
            self.assertEqual((step["key"], step["times"], step["focus"]), ("Tab", tabs, f"List {rows[part][at]} on its own"))
            self.assertEqual(the("list that folder", part)["shows"], [f"This is the subfolder {rows[part][at]} of the selected folder."])

    def test_what_is_typed_and_chosen_is_the_search_as_told(self):
        self.assertEqual([(step["name"], step["text"], step["focus"]) for step in steps() if step["key"] == "type"],
                         [("type the first word", "ebb", "line: Word to look for"), ("type the second word", "flood", "line: Second word, or leave empty"),
                          ("type the pattern", "b?oy*\\*", "line: Word to look for")])
        panel = (SOURCE / "dead_signal_panel.gd").read_text(encoding="utf-8")
        entries = re.findall(r':"([^"]+)"', re.search(r"^const SEARCH_PLACES := \{(.+)\}$", panel, re.M)[1])
        for part, place, button in (("first", 2, "a whole word"), ("restart", 1, "a pattern")):
            self.assertEqual((the("to the entry", part)["key"], the("to the entry", part)["times"]), ("Down", place))
            self.assertEqual(the("choose the entry", part)["focus"], "Where in a line to look: " + entries[place])
            self.assertEqual({the(name, part)["focus"] for name in ("to where in a line", "open the list", "to the entry")}, {"Where in a line to look: " + entries[0]})
            pressed, = [step for step in steps(part) if step["name"] == "to the button" and "listed files" in step["focus"]]
            self.assertEqual(pressed["focus"], "Open the listed files and look for it as " + button)
            self.assertIn(f'"{pressed["focus"]}"', panel)
        for words in ("Word to look for", "Second word, or leave empty", "Where in a line to look"):
            self.assertIn(f'accessibility_name = "{words}"', panel)

    def test_what_a_search_shows_is_worked_out(self):
        ebb, flood = (WHOLE.format(word) for word in expect.WORDS)
        for part, folder, said, rows in (("first", "haven", "either at the end", found("haven", ebb, flood, place="end")), ("restart", "strand", "it at the start", found("strand", r"b.oy.*\*", place="start"))):
            shows = the(f"search {folder}", part)["shows"]
            self.assertEqual(shows[1], f"Lines that hold {said}, by file, with line numbers in brackets:\n" + "\n".join(f"{inside}/log.md: 1 line ({number})" for inside, number in rows.items()))
            self.assertTrue(shows[0].endswith("\nEvery subfolder found was entered."))
        self.assertTrue(the("search haven", "first")["shows"][0].startswith("Either: "))
        self.assertTrue(the("search strand", "restart")["shows"][0].startswith("Where: only what is at the start of a line counts"))
        panel = (SOURCE / "dead_signal_panel.gd").read_text(encoding="utf-8")
        for words in ("Either: a line counts when it holds either of the two, each looked for the same way, and once when it holds both.", "Where: only what is at the %s of a line counts, once the spaces and control characters there are left out.%s",
                      " A pattern that %s with a * fits at the %s of any line it fits in."):
            self.assertIn(words, panel)

    def test_the_counted_file_is_shown_whole_before_its_count(self):
        for part, effect in (("first", "either word"), ("restart", "pattern")):
            text = expect.FILES[expect.COUNTED[effect] + "/log.md"]
            self.assertEqual(the("read the file", part)["shows"], [expect.label(effect), text])
            self.assertEqual(the("preview the review", part)["shows"], [f"Source label: {expect.label(effect)}\nSnapshot SHA-256: {expect.chosen.digest(text)}", text])
            self.assertEqual(the("approve and count", part)["shows"][0], f"Lines: {len(text.splitlines()) + 1} · headings: 1 · long lines: 0")

    def test_the_folders_are_asked_for_and_emptied(self):
        rows = steps()
        asked = [at for at, step in enumerate(rows) if "asks" in step]
        self.assertEqual([(rows[at]["asks"], rows[at + 1]["key"], rows[at + 1]["file"]) for at in asked], [("a folder", "choose", "haven"), ("a folder", "choose", "strand")])
        self.assertEqual([step["saves"] for step in rows if "saves" in step], ["either word", "pattern"])
        self.assertEqual(sorted(name for step in rows if "removes" in step for name in step["removes"] if "saves" in step), sorted(expect.FILES))


class Keys(unittest.TestCase):
    def test_a_pattern_is_typed_in_pieces_on_linux(self):
        step = the("type the pattern", "restart")
        self.assertEqual([(piece["key"], piece["times"], piece.get("text")) for piece in linux.pieces(step)],
                         [("type", 1, "b"), ("shift+slash", 1, None), ("type", 2, "oy"), ("shift+8", 1, None), ("backslash", 1, None), ("shift+8", 1, None)])
        self.assertEqual(linux.pieces({"name": "a", "key": "Tab", "times": 3}), [{"name": "a", "key": "Tab", "times": 3}])
        self.assertEqual(linux.pieces({"name": "a", "key": "type", "times": 3, "text": "ebb"}), [{"name": "a", "key": "type", "times": 3, "text": "ebb"}])
        desk, sent = linux.Sought.__new__(linux.Sought), []
        with mock.patch.object(packaged_chosen_linux.Chosen, "send", lambda _desk, piece: sent.append(piece)):
            for step in steps():
                desk.send(step)
        self.assertEqual(sum(piece["times"] for piece in sent), sum(step["times"] for step in steps()))
        self.assertEqual([piece["text"] for piece in sent if piece["key"] == "type"], ["ebb", "flood", "b", "oy"])
        with self.assertRaises(AssertionError):
            linux.pieces({"name": "a", "key": "type", "times": 2, "text": "ebb"})

    def test_the_signs_are_pressed_with_shift_on_windows_and_the_mac(self):
        presses = windows.Sought.presses(expect, the("type the pattern", "restart"))
        shift, up = (0x10, False), (0x10, True)
        self.assertEqual(presses, [[(0x42, False), (0x42, True)], [shift, (0xBF, False), (0xBF, True), up], [(0x4F, False), (0x4F, True)], [(0x59, False), (0x59, True)],
                                   [shift, (0x38, False), (0x38, True), up], [(0xDC, False), (0xDC, True)], [shift, (0x38, False), (0x38, True), up]])
        self.assertEqual([mac.command(events) for events in presses], ["key code 11", "key code 44 using {shift down}", "key code 31", "key code 16", "key code 28 using {shift down}", "key code 42",
                                                                       "key code 28 using {shift down}"])
        with self.assertRaises(AssertionError):
            windows.Sought.presses(expect, {"name": "a", "key": "type", "times": 2, "text": "ebb"})

    def test_every_key_is_one_the_rehearsals_can_send(self):
        kind = mac.JOURNEYS["sought"][3]
        self.assertTrue(issubclass(kind, windows.Sought) and issubclass(kind, mac.Chooser))
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "Return", "Down", "type", "choose"), step["name"])
            self.assertEqual(len([mac.command(events) for events in kind.presses(expect, step)]), 0 if step["key"] == "choose" else step["times"], step["name"])
        self.assertEqual(sum(step["times"] for step in steps()), 192)

    def test_the_desks_hold_it_to_this_rule(self):
        self.assertEqual((linux.Sought.rule, linux.Sought.after, linux.Sought.word), (expect, expect.after, "sought"))
        self.assertEqual(windows.JOURNEYS["sought"][:2], (expect, 2))

    def test_the_stage_types_the_same_signs(self):
        stage = (Path(__file__).resolve().parent / "packaged_sought_stage.gd").read_text(encoding="utf-8")
        held = dict(re.findall(r'"(\\\\|.)":\[KEY_\w+,(true|false)\]', stage))
        self.assertEqual(held, {"?": "true", "*": "true", "\\\\": "false"})
        self.assertEqual({sign: str(shifted).lower() for sign, (_code, shifted) in windows.SIGNS.items()}, {"?": "true", "*": "true", "\\": "false"})
        self.assertEqual({sign: key.startswith("shift+") for sign, key in linux.SIGNS.items()}, {sign: shifted for sign, (_code, shifted) in windows.SIGNS.items()})


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        first, end = go("either word"), go("either word", "pattern")
        self.assertEqual([(kept["dead_signal"]["source_label"], kept["dead_signal"]["line_count"], kept["dead_signal"]["headings"], kept["dead_signal"]["utc"]) for kept in (first, end)],
                         [("berth4/log.md", 8, 1, TIME), ("pier5/log.md", 14, 1, TIME)])
        text = "# Harbor log\n" + "Calm sea.\n" * 10 + "Buoy seven is lit * and holds\nNothing more.\n"
        self.assertEqual(end["dead_signal"]["source_sha256"], hashlib.sha256(text.encode()).hexdigest())
        self.assertEqual(expect.told(end), {"files_searched": 11, "counted": "pier5/log.md", "chosen": 2, "cancelled": 0})
        self.assertEqual({**end, "dead_signal": work.EMPTY["dead_signal"]}, work.EMPTY)

    def test_what_does_not_fit_is_refused(self):
        for effects in (("pattern",), ("either word", "either word"), ("either word", "pattern", "pattern"), ("either word", "tea")):
            with self.assertRaises(AssertionError, msg=effects):
                go(*effects)
        kept = copy.deepcopy(go("either word", "pattern"))
        kept["dead_signal"]["checks"]["tls_off"]["count"] = False
        with mock.patch.object(expect, "stamp", lambda text, since: text), self.assertRaisesRegex(AssertionError, "true or false"):
            expect.after("pattern", go("either word"), kept, 0)

    def test_a_profile_that_kept_too_much_is_told(self):
        end = go("either word", "pattern")
        words = ("an ebb", "Flood", "Buoy", "b?oy", "Calm sea", "harbor log", "haven", "strand", "berth4", "/x/files", "C:\\files")
        for change in ({"dead_signal": {**end["dead_signal"], "source_label": "pier6/log.md"}}, *({"model_usage": [word]} for word in words)):
            with self.assertRaises(AssertionError, msg=change):
                expect.told({**end, **change})

    def test_the_files_are_written_byte_for_byte_and_deleted_by_the_steps(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = expect.put(Path(tmp) / "files")
            self.assertEqual({path.relative_to(folder).as_posix(): path.read_bytes().decode() for path in expect.chosen.left(folder)}, expect.FILES)
            for step in steps("first"):
                expect.remove(folder, step)
            self.assertEqual({path.relative_to(folder).parts[0] for path in expect.chosen.left(folder)}, {"strand"})
            for step in steps("restart"):
                expect.remove(folder, step)
            self.assertEqual(expect.chosen.left(folder), [])


if __name__ == "__main__":
    unittest.main()
