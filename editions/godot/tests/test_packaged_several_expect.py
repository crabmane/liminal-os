"""packaged_several_expect.py and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import tempfile
import time
import unittest

import packaged_several_expect as expect
import packaged_several_linux as linux
import packaged_several_windows as windows
import packaged_work_expect as work

SOURCE = Path(__file__).resolve().parents[1] / "src"
TIME = "2026-01-02T03:04:05Z"


def app():
    """What an app would have on disk after the count, as far as the rule reads it."""
    return {**copy.deepcopy(work.EMPTY), "dead_signal": {"utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}}


def end():
    return expect.after("count", None, app(), time.time() - 5)


def steps():
    return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]


class Fixture(unittest.TestCase):
    def test_one_count_and_one_report_are_all_it_saves(self):
        self.assertEqual([step["saves"] for step in steps() if "saves" in step], ["count"])
        self.assertEqual([step["name"] for step in steps() if "reports" in step], ["save the report"])

    def test_every_chooser_is_answered_by_the_very_next_step(self):
        rows = steps()
        asked = [at for at, step in enumerate(rows) if "asks" in step]
        self.assertEqual([at + 1 for at in asked], [at for at, step in enumerate(rows) if step["key"] in ("choose", "cancel")])
        self.assertEqual([rows[at + 1]["file"] for at in asked], ["pier.py", "tide.md", "gull.txt", "tide.md", "pier.py", "gull.txt"])
        self.assertEqual({rows[at]["asks"] for at in asked}, {"DEAD SIGNAL"})

    def test_a_file_is_left_out_before_the_approval_and_changed_after_the_report(self):
        names = [step["name"] for step in steps()]
        self.assertLess(names.index("gather gull.txt"), names.index("leave gull.txt out"))
        self.assertLess(names.index("leave gull.txt out"), names.index("approve and count both"))
        self.assertEqual([(step["name"], step["changes"]) for step in steps() if "changes" in step], [("save the report", ["pier.py"])])
        self.assertTrue("reports" in expect.FIXTURE["first"][-1])

    def test_each_file_is_told_what_it_is_after_the_restart(self):
        self.assertEqual([(step["name"], step["status"]) for step in expect.FIXTURE["restart"] if step["name"].startswith("compare ")], [
            ("compare tide.md", "The same text as when it was reviewed: tide.md."),
            ("compare pier.py", "Not the text that was reviewed as pier.py."),
            ("compare gull.txt", "No text in the last report matches this file.")])
        self.assertEqual(sorted(expect.FIXTURE["restart"][-1]["removes"]), sorted(expect.FILES))

    def test_the_page_shows_the_counts_and_hashes_worked_out(self):
        review = expect.review()
        shown = [step["shows"] for step in steps() if step.get("shows", [""])[0].startswith("Lines: ")]
        self.assertEqual(len(shown), 2)
        for page in shown:
            self.assertEqual(page[0], f"Lines: {review['line_count']} · headings: {review['headings']} · long lines: {review['long_lines']}")
            self.assertEqual(page[1], f"TODO: {review['todos']} · FIXME: {review['fixmes']} · assignment-like lines: {review['assignment_lines']}")
            self.assertEqual([page[5], page[9]], ["Address that starts with http:// (not this computer): line 4", "No line matches the four patterns."])
            self.assertEqual([page[3], page[7]], [f"Snapshot SHA-256: {row['source_sha256']}" for row in review["files"]])

    def test_every_key_is_one_both_rehearsals_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "ctrl+m", "choose"), step["name"])
            self.assertEqual(len(windows.Several.presses(expect, step)), step["times"], step["name"])


class Files(unittest.TestCase):
    def test_a_step_changes_a_file_as_told_and_deletes_the_rest(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = expect.put(Path(tmp) / "files")
            expect.remove(folder, {"changes": ["pier.py"], "removes": ["gull.txt"]})
            self.assertEqual({path.name: path.read_text(encoding="utf-8") for path in folder.iterdir()},
                             {"pier.py": expect.FILES["pier.py"] + "lamps = 4\n", "tide.md": expect.FILES["tide.md"]})

    def test_the_source_stage_adds_the_same_line(self):
        stage = (Path(__file__).resolve().parent / "packaged_several_stage.gd").read_text(encoding="utf-8")
        added = expect.NEW["pier.py"].removeprefix(expect.FILES["pier.py"])
        self.assertIn(f"file.store_string({json.dumps(added)})", stage)


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(end()), {"counted": ["pier.py", "tide.md"], "lines_counted": 11, "todos": 3, "left_out": 1, "same": 1,
                                              "changed": 1, "not_reviewed": 1, "reports": 1, "chosen": 6, "cancelled": 0})

    def test_the_totals_are_the_two_files_counts(self):
        one, two = expect.review()["files"]
        self.assertEqual((one["lines"]["todos"], one["lines"]["assignment_lines"], two["lines"]["headings"], two["todos"], two["fixmes"]), ([2], [1, 4], [1, 4], 2, 1))
        self.assertEqual((one["checks"]["plain_http"], sum(row["count"] for row in two["checks"].values())), ({"count": 1, "lines": [4]}, 0))
        self.assertEqual([expect.review()[name] for name in expect.TOTALS], [11, 3, 3, 1, 0, 2])

    def test_only_the_count_from_nothing_is_a_saving(self):
        for effect, before in (("keep", None), ("count", copy.deepcopy(work.EMPTY))):
            with self.assertRaises(AssertionError, msg=effect):
                expect.after(effect, before, app(), time.time() - 5)

    def test_a_count_from_another_day_is_refused(self):
        found = app()
        found["dead_signal"]["utc"] = TIME
        with self.assertRaises(AssertionError):
            expect.after("count", None, found, time.time() - 5)

    def test_the_file_left_out_or_words_of_a_file_are_not_the_told_end(self):
        for label in ("gull.txt", "/tmp/files/pier.py", "lamps = 3"):
            kept = end()
            kept["dead_signal"]["files"][0]["source_label"] = label
            with self.assertRaises(AssertionError, msg=label):
                expect.told(kept)

    def test_the_report_is_the_saved_review_with_its_own_time_and_no_words(self):
        profile = {"dead_signal": {"utc": TIME}}
        text = expect.report(profile)
        self.assertEqual(json.loads(text), {**expect.review(), "utc": TIME})
        self.assertFalse([word for word in ("noon", "lamps", "Gulls", "gull.txt", "/") if word in text])
        self.assertTrue(text.startswith('{\n  "assignment_lines": 2,\n  "files": [\n    {\n      "assignment_lines": 2,\n      "check_set": '), text)

    def test_the_report_is_the_apps_own_kind(self):
        prefix, name = expect.KIND.split("/")
        self.assertIn(f'"{prefix}-","{name}"', (SOURCE / "dead_signal_panel.gd").read_text(encoding="utf-8"))
        self.assertEqual((linux.Several.kind, windows.Several.kind), (expect.KIND, expect.KIND))


if __name__ == "__main__":
    unittest.main()
