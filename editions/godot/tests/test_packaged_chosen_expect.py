"""packaged_chosen_expect.py, its fixture and the portal's stand-in, checked without the app."""
import copy
import hashlib
import json
from pathlib import Path
import re
import tempfile
import time
import types
import unittest

import chooser_portal as portal
import packaged_chosen_expect as expect
import packaged_chosen_linux as linux
import packaged_chosen_windows as windows
import packaged_work_expect as work

SOURCE = Path(__file__).resolve().parents[1] / "src"


def app(effect, before):
    """What an app would have on disk after `effect`, with new times where the rule reads them."""
    found = copy.deepcopy(work.EMPTY if before is None else before)
    if effect == "count":
        found["dead_signal"] = {"utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    return found


def go(*effects, profile=None):
    for effect in effects:
        profile = expect.after(effect, profile, app(effect, profile), time.time() - 5)
    return profile


def steps():
    return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]


class Fixture(unittest.TestCase):
    def test_its_savings_are_the_count_then_the_letter_and_none_after_the_restart(self):
        self.assertEqual([step["saves"] for step in expect.FIXTURE["first"] if "saves" in step], ["count", "keep"])
        self.assertFalse([step for step in expect.FIXTURE["restart"] if "saves" in step])

    def test_every_chooser_is_answered_by_the_very_next_step(self):
        rows = steps()
        asked = [at for at, step in enumerate(rows) if "asks" in step]
        self.assertEqual([at + 1 for at in asked], [at for at, step in enumerate(rows) if step["key"] in ("choose", "cancel")])
        self.assertEqual([rows[at + 1].get("file") for at in asked], [None, "HUGEDATA.txt", "harbor.py", "letter.md", "gone.txt"])
        self.assertEqual([rows[at]["asks"] for at in asked], ["DEAD SIGNAL"] * 3 + ["ABYSSAL", "DEAD SIGNAL"])

    def test_nothing_is_read_before_a_second_yes_and_the_page_names_the_file(self):
        rows = steps()
        for at, step in enumerate(rows):
            if step["key"] == "choose":
                self.assertEqual((step["shows"], step["title"].endswith(("selected source file", "selected file"))), ([step["file"]], True))
                self.assertTrue(rows[at + 1]["focus"].startswith("Read selected "), rows[at + 1])

    def test_every_file_is_deleted_once_and_the_last_one_before_it_is_read(self):
        rows = steps()
        gone = [name for step in rows for name in step.get("removes", [])]
        self.assertEqual(sorted(gone), sorted(expect.FILES))
        self.assertEqual(expect.FIXTURE["first"][-1]["removes"], ["harbor.py", "letter.md", "HUGEDATA.txt"])
        at, = [at for at, step in enumerate(rows) if step.get("removes") == ["gone.txt"]]
        self.assertEqual((rows[at]["key"], rows[at + 2]["status"]), ("choose", "This file could not be opened."))

    def test_the_count_on_the_page_is_the_count_worked_out(self):
        counted, names = expect.counts(expect.FILES["harbor.py"]), {"headings": "Headings", "todos": "TODO", "fixmes": "FIXME", "long_lines": "Long lines", "assignment_lines": "Assignment-like lines"}
        matched = expect.checks(expect.FILES["harbor.py"])["checks"]
        page = [f"Lines: {counted['line_count']} · headings: {counted['headings']} · long lines: {counted['long_lines']}",
                f"TODO: {counted['todos']} · FIXME: {counted['fixmes']} · assignment-like lines: {counted['assignment_lines']}",
                "Source label: harbor.py\nSnapshot SHA-256: " + expect.digest(expect.FILES["harbor.py"]),
                "\n".join(f"{label} · line{'s' * (len(counted['lines'][name]) > 1)} {', '.join(map(str, counted['lines'][name]))}" for name, label in names.items()),
                "Address that starts with http:// (not this computer): line " + ", ".join(map(str, matched["plain_http"]["lines"]))]
        self.assertEqual([step["shows"] for step in steps() if page[0] in step.get("shows", [])], [page, page])

    def test_every_key_is_one_both_rehearsals_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "Return", "ctrl+m", "type", "choose", "cancel"), step["name"])
            self.assertEqual(len(windows.Chooser.presses(expect, step)), step["times"], step["name"])


class Files(unittest.TestCase):
    def test_they_are_written_byte_for_byte_and_deleted_by_name(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = expect.put(Path(tmp) / "files")
            self.assertEqual({path.name: path.read_bytes() for path in folder.iterdir()}, {name: text.encode() for name, text in expect.FILES.items()})
            expect.remove(folder, {})
            expect.remove(folder, {"removes": ["gone.txt"]})
            self.assertFalse((folder / "gone.txt").exists())
            with self.assertRaises(FileNotFoundError):
                expect.remove(folder, {"removes": ["gone.txt"]})

    def test_only_the_long_one_is_past_the_limit_by_one_byte(self):
        code = (SOURCE / "scoped_text.gd").read_text(encoding="utf-8")
        self.assertRegex(code, r"func _read\(path: String, extensions: Array, limit := REVIEW_LIMIT,")
        limit = int(re.search(r"^const REVIEW_LIMIT := (\d+)$", code, re.M)[1])
        self.assertEqual([name for name, text in expect.FILES.items() if len(text.encode()) > limit], ["HUGEDATA.txt"])
        self.assertEqual(len(expect.FILES["HUGEDATA.txt"]), limit + 1)

    def test_the_letter_has_a_letter_beyond_ascii(self):
        self.assertFalse(expect.FILES["letter.md"].isascii())

    def test_each_chooser_offers_what_its_room_reads(self):
        source = (SOURCE / "scoped_text.gd").read_text(encoding="utf-8")
        for room, told in (("ABYSSAL", r"func read_selected_document\(.*\n\treturn _read\(path,\[(.*?)\]"), ("DEAD SIGNAL", r"const SOURCE := \[(.*?)\]")):
            self.assertEqual(re.findall(r'"([a-z]+)"', re.search(told, source)[1]), expect.SECTIONS[room], room)


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(go("count", "keep")), {"counted": "harbor.py", "lines_counted": 7, "kept_as_note": 1, "refused": 2, "chosen": 4, "cancelled": 1})

    def test_the_count_is_worked_out_line_by_line(self):
        counted = expect.counts(expect.FILES["harbor.py"])
        self.assertEqual(counted["lines"], {"headings": [1, 3], "todos": [3], "fixmes": [4], "long_lines": [6], "assignment_lines": [2, 5, 6]})
        self.assertEqual((counted["line_count"], counted["todos"]), (7, 2))
        saved = go("count")["dead_signal"]
        self.assertEqual({name: row["lines"] for name, row in saved["checks"].items()}, {"credential_like": [], "runs_commands": [], "plain_http": [5], "tls_off": []})
        self.assertEqual((saved["source_label"], saved["source_sha256"]), ("harbor.py", hashlib.sha256(expect.FILES["harbor.py"].encode()).hexdigest()))
        self.assertEqual(expect.counts("todos\nfixme")["todos"], 0)

    def test_the_four_patterns_are_told_apart(self):
        text = 'api_key = "lantern"\nrun = eval(text)\nsite = "http://a.example"\nask(site, verify=False)\nhome = "http://localhost:80"\n'
        self.assertEqual({name: row["lines"] for name, row in expect.checks(text)["checks"].items()},
                         {"credential_like": [1], "runs_commands": [2], "plain_http": [3], "tls_off": [4]})
        source = (SOURCE / "dead_signal.gd").read_text(encoding="utf-8")
        self.assertIn(f'CHECK_SET := "{expect.checks("")["check_set"]}"', source)
        self.assertIn("CHECKS := " + json.dumps(list(expect.checks("")["checks"])), source)

    def test_an_effect_out_of_order_or_unknown_is_refused(self):
        for effect, profile in (("keep", copy.deepcopy(work.EMPTY)), ("count", go("count")), ("keep", go("count", "keep")), ("lose", go("count"))):
            with self.assertRaises(AssertionError, msg=effect):
                go(effect, profile=profile)

    def test_kept_words_or_a_path_are_not_the_told_end(self):
        for part, value in (("source_label", "/tmp/files/harbor.py"), ("body", "lanterns = 4"), ("source_label", "HUGEDATA.txt")):
            end = go("count", "keep")
            end["dead_signal"][part] = value
            with self.assertRaises(AssertionError, msg=value):
                expect.told(end)
        end = go("count", "keep")
        end["notes"]["Imported gone.txt"] = "Soon deleted.\n"
        with self.assertRaises(AssertionError):
            expect.told(end)

    def test_a_flag_saved_as_a_number_is_refused(self):
        before = go("count")
        found = go("keep", profile=before)
        found["reduce_motion"] = 0
        with self.assertRaises(AssertionError):
            expect.after("keep", before, found, time.time() - 5)


class Portal(unittest.TestCase):
    def test_a_filter_is_read_as_file_endings_and_nothing_wider(self):
        self.assertEqual(portal.extensions([["Small", [[0, "*.[gG][dD]"], [0, "*.[tT][xX][tT]"]]]]), ["gd", "txt"])
        named, every = ["Small", [[0, "*.[mM][dD]"]]], ["All Files", [[0, "*"]]]
        self.assertEqual(portal.extensions([named, every]), ["md"])  # The engine's own last filter.
        for wider in ([every], [every, named], [named, every, every], [named, ["All Files", [[0, "*"], [0, "*.*"]]]]):
            with self.assertRaises(AssertionError, msg=wider):
                portal.extensions(wider)
        for pattern in ([0, "*"], [0, "*.*"], [1, "text/plain"], [0, "*.[gG][dDx]"]):
            with self.assertRaises(AssertionError, msg=pattern):
                portal.extensions([["Small", [pattern]]])

    def asked(self, **changes):
        """What the Linux run makes of a request with these changes."""
        row = {"window": "x11:4a", "one": True, "file": True, "endings": expect.SECTIONS["ABYSSAL"], **changes}

        def need(good, message):
            if not good:
                raise AssertionError(message)
        desk = types.SimpleNamespace(portal=types.SimpleNamespace(open=None, request=lambda _wait: row if changes != {"none": 1} else None), own="x11:4a", need=need)
        linux.check(desk, "ABYSSAL")

    def test_the_linux_run_refuses_another_window_more_files_a_folder_or_other_endings(self):
        self.asked()
        for wrong in ({"window": "x11:4b"}, {"window": ""}, {"one": False}, {"file": False}, {"endings": ["md"]}, {"none": 1}):
            with self.assertRaises(AssertionError, msg=wrong):
                self.asked(**wrong)


class Typing(unittest.TestCase):
    def key(self, character):
        return {"a": (0x41, 0), "C": (0x43, 1), ":": (0xBA, 1), "\\": (0xDC, 0), "@": (0x32, 6), "é": (0xFF, 0xFF)}[character]

    def test_a_path_is_typed_with_shift_only_where_its_character_needs_it(self):
        self.assertEqual(windows.typed("C:\\a", self.key), [
            [(0x10, False), (0x43, False), (0x43, True), (0x10, True)], [(0x10, False), (0xBA, False), (0xBA, True), (0x10, True)],
            [(0xDC, False), (0xDC, True)], [(0x41, False), (0x41, True)]])

    def test_a_character_with_no_plain_key_stops_the_run(self):
        for character in "@é":
            with self.assertRaises(ValueError, msg=character):
                windows.typed(character, self.key)


if __name__ == "__main__":
    unittest.main()
