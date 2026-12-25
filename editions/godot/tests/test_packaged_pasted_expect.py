"""packaged_pasted_expect.py, its fixture and its desks, checked without the app."""
import contextlib
import copy
import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unicodedata
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_clipboard as clipboard
import packaged_journeys_macos as mac
import packaged_pasted_expect as expect
import packaged_pasted_linux as linux
import packaged_pasted_windows as windows
import packaged_work_expect as work
import packaged_work_windows as journeys
import paste_elsewhere

SOURCE = Path(__file__).resolve().parent.parent / "src"
SINCE = 1766570000
# What DEAD SIGNAL must count, written out by hand beside the rule.
COUNT = {"line_count": 7, "todos": 2, "fixmes": 1, "headings": 0, "long_lines": 0, "assignment_lines": 0,
         "lines": {"todos": [3, 7], "fixmes": [4], "headings": [], "long_lines": [], "assignment_lines": []}, "utc": "2025-12-24T09:53:21Z"}


def steps():
    return expect.FIXTURE["first"] + expect.FIXTURE["restart"]


def imported():
    return expect.after("import", None, None, SINCE)


def counted():
    before = imported()
    with mock.patch.object(expect, "stamp", lambda text, since: text):
        return expect.after("count", before, {"dead_signal": COUNT}, SINCE)


class Text(unittest.TestCase):
    def test_no_key_of_a_journey_could_type_it(self):
        lines = expect.BODY.split("\n")
        self.assertEqual((len(lines), lines[1], lines[2][0]), (7, "", "\t"))
        self.assertNotIn("\r", expect.BODY)
        self.assertFalse(expect.BODY.endswith("\n"))
        scripts = {unicodedata.name(letter).split()[0] for letter in expect.BODY if letter.isalpha()}
        self.assertEqual(scripts, {"LATIN", "GREEK", "CYRILLIC", "CJK", "HIRAGANA", "HANGUL"})
        self.assertTrue(any(ord(letter) > 0xFFFF for letter in expect.BODY))  # Two units in the text Windows and macOS hand over.
        self.assertEqual(unicodedata.normalize("NFC", expect.BODY), expect.BODY)
        self.assertLess(len(expect.BODY.encode()), 32768)

    def test_the_journey_pastes_once_and_names_the_page_that_shows_all_of_it(self):
        pastes = [step for step in steps() if step["key"] == "ctrl+v"]
        self.assertEqual([(step["times"], step["focus"], step["title"]) for step in pastes], [(1, "TextEdit", "ABYSSAL · Import source")])
        review = next(step for step in steps() if step["name"] == "preview the import")
        self.assertEqual(review["shows"], [expect.NOTE, expect.BODY])
        self.assertEqual([step["saves"] for step in steps() if "saves" in step], ["import", "count"])
        self.assertEqual(expect.SAVES, 2)
        self.assertEqual(sum(step["times"] for step in steps()), 103)
        typed = [step["text"] for step in steps() if step["key"] == "type"]
        self.assertEqual(typed, [expect.NOTE, "jalape"])
        self.assertTrue(all(len(step["text"]) == step["times"] for step in steps() if step["key"] == "type"))

    def test_the_named_words_are_the_apps(self):
        panel = (SOURCE / "abyssal_panel.gd").read_text(encoding="utf-8")
        for step in steps():
            if step["title"].startswith("ABYSSAL") and step["focus"] not in ("nothing", "LineEdit", "TextEdit"):
                self.assertIn(f'_btn("{step["focus"]}"', panel, step)
        found = next(step for step in steps() if step["name"] == "find the line")["shows"]
        self.assertEqual(found, ["Line 3: " + expect.BODY.split("\n")[2]])
        self.assertIn('lines.append("Line %d: %s" % [row.line, row.excerpt])', panel)
        said = "\n".join(next(step for step in steps() if step.get("saves") == "count")["shows"])
        for words in ("Lines: 7 ", "TODO: 2 ", "FIXME: 1 ", "TODO · lines 3, 7", "FIXME · line 4"):
            self.assertIn(words, said)


class Rule(unittest.TestCase):
    def test_the_note_is_the_text_to_the_letter_and_nothing_else(self):
        self.assertEqual(imported(), {**copy.deepcopy(work.EMPTY), "notes": {"harbor": expect.FIXTURE["pasted"]}})
        self.assertEqual(work.EMPTY["notes"], {})

    def test_the_count_is_the_one_written_out_by_hand(self):
        self.assertEqual(counted(), {**imported(), "dead_signal": COUNT})

    def test_what_does_not_fit_is_refused(self):
        with self.assertRaises(AssertionError):
            expect.after("import", imported(), None, SINCE)
        with self.assertRaises(AssertionError):
            expect.after("tea", None, None, SINCE)
        changed = imported()
        changed["notes"]["harbor"] = expect.BODY.replace("\n", "\r\n")
        with self.assertRaises(AssertionError):
            expect.after("count", changed, {"dead_signal": COUNT}, SINCE)
        for time in ("2025-12-24T09:53:21", "2020-01-01T00:00:00Z", 5):  # No zone, long before the run, no text.
            with self.assertRaises(AssertionError, msg=time):
                expect.after("count", imported(), {"dead_signal": {"utc": time}}, SINCE)

    def test_true_is_not_one(self):
        found = copy.deepcopy(counted())
        found["dead_signal"]["fixmes"] = True
        with mock.patch.object(expect, "stamp", lambda text, since: text), self.assertRaisesRegex(AssertionError, "true or false"):
            expect.after("count", imported(), found, SINCE)

    def test_the_last_line_tells_what_was_left(self):
        self.assertEqual(expect.told(counted()), {"characters": len(expect.BODY), "lines_counted": 7, "todos": 2})
        for change in ({"notes": {"harbor": expect.BODY + "\n"}}, {"notes": {}}, {"dead_signal": {**COUNT, "title": "Harbor log, “night shift”"}}):
            with self.assertRaises(AssertionError, msg=change):
                expect.told({**counted(), **change})


class Desks(unittest.TestCase):
    def test_every_step_has_a_key_on_windows_and_on_a_mac(self):
        self.assertEqual(windows.Reader.presses(expect, {"key": "ctrl+v", "times": 1}), [[(0x11, False), (0x56, False), (0x56, True), (0x11, True)]])
        self.assertEqual(windows.JOURNEYS["pasted"][:2], (expect, 2))
        kind = mac.JOURNEYS["pasted"][3]
        self.assertTrue(issubclass(kind, windows.Reader) and issubclass(kind, mac.Desk))
        sent = [mac.command(events) for step in steps() for events in kind.presses(expect, step)]
        self.assertEqual((len(sent), sent.count(mac.PASTE)), (103, 1))

    def test_the_text_is_copied_once_before_the_first_start(self):
        told, given = [], []

        @contextlib.contextmanager
        def copied(desk, folder, text):
            given.append((desk, folder.name, folder.is_dir(), text))
            yield "Notepad"

        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(paste_elsewhere, "copied", copied), \
                mock.patch.dict(clipboard.DESKS, {sys.platform: lambda: "desk"}), \
                mock.patch.object(journeys.Desk, "start", lambda desk: told.append(len(given))):
            desk = windows.Reader("app", Path(tmp), "pasted", expect, None)
            desk.start()
            desk.start()
            self.assertEqual(given, [("desk", "elsewhere", True, expect.BODY)])
        self.assertEqual(told, [1, 1])
        self.assertEqual(windows.told(desk, counted())["copied_in"], "Notepad")

    def test_a_copy_that_failed_is_a_fault_of_the_rehearsal(self):
        for trouble in (paste_elsewhere.NotPasted("no window"), clipboard.Trouble("no window"), OSError("no window")):
            with tempfile.TemporaryDirectory() as tmp, mock.patch.object(paste_elsewhere, "copied", side_effect=trouble), \
                    mock.patch.dict(clipboard.DESKS, {sys.platform: lambda: None}), \
                    mock.patch.object(journeys.Desk, "need", side_effect=AssertionError) as need, self.assertRaises(AssertionError):
                windows.Reader("app", Path(tmp), "pasted", expect, None).start()
            self.assertEqual(need.call_args.args, (False, journeys.NOT_SENT + "the text could not be copied in another program: no window"))

    def test_on_linux_the_app_runs_while_the_editor_is_open(self):
        told = []

        @contextlib.contextmanager
        def copied(desk, folder, text):
            told.append(("copied", folder.name, text == expect.BODY))
            yield "l3afpad"
            told.append("closed")

        class App:
            keys, saves, starts, kept = 103, 2, 3, json.dumps(counted())

            def __init__(self, app, folder):
                self.log = folder / "app.log"
                self.log.write_text("")

            def run(self, part):
                told.append(len(part))

        with tempfile.NamedTemporaryFile() as app, mock.patch.object(paste_elsewhere, "copied", copied), mock.patch.object(linux, "Pasted", App), \
                mock.patch.object(clipboard, "LinuxDesk", lambda: SimpleNamespace(finish=lambda: told.append("finished"))), \
                mock.patch.object(linux.shutil, "which", return_value="there"), mock.patch.object(linux.sys, "platform", "linux"), \
                mock.patch.object(linux.sys, "argv", ["run", app.name]), mock.patch.dict(linux.os.environ, {"DISPLAY": ":9"}), \
                mock.patch("builtins.print") as said:
            linux.main()
            App.saves = 1
            with self.assertRaises(AssertionError):
                linux.main()
        parts = [len(expect.FIXTURE["first"]), len(expect.FIXTURE["restart"]), 0]
        self.assertEqual(told[:6], [("copied", "elsewhere", True), *parts, "closed", "finished"])
        self.assertTrue(said.call_args.args[0].startswith("GODOT_PACKAGED_PASTED_OK "))

    def test_linux_holds_the_steps_to_this_rule(self):
        self.assertIs(linux.Pasted.after, expect.after)
        self.assertEqual(linux.Pasted.word, "pasted")


if __name__ == "__main__":
    unittest.main()
