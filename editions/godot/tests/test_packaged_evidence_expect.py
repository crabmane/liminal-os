"""packaged_evidence_expect.py and its fixture, checked without the app."""
import copy
import hashlib
import json
from pathlib import Path
import tempfile
import time
import types
import unittest

import packaged_evidence_expect as expect
import packaged_evidence_linux as linux
import packaged_evidence_windows as windows
import packaged_work_expect as work

ORDER = ["note", "import", "count", "cite", "infer", "quote", "change"]


def app(effect, before):
    """What an app would have on disk after `effect`, with new times where the rule reads them."""
    found = copy.deepcopy(work.EMPTY if before is None else before)
    stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    if effect == "count":
        found["dead_signal"] = {"utc": stamp}
    elif effect in expect.CITED:
        found["abyssal"].setdefault("rows", []).append({"utc": stamp})
    return found


def go(*effects, profile=None):
    for effect in effects:
        profile = expect.after(effect, profile, app(effect, profile), time.time() - 5)
    return profile


def upto(effect):
    return go(*ORDER[:ORDER.index(effect)])


def steps():
    return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]


class Fixture(unittest.TestCase):
    def test_its_savings_are_the_journey_in_order_with_the_report_last(self):
        self.assertEqual([step["saves"] for step in steps() if "saves" in step], ORDER)
        self.assertEqual([step["saves"] for step in expect.FIXTURE["restart"] if "saves" in step], ["infer", "quote", "change"])
        self.assertEqual([step["name"] for step in steps() if "reports" in step], [steps()[-1]["name"]])

    def test_what_is_typed_is_what_the_rule_holds(self):
        typed = [step["text"] for step in steps() if step["key"] == "type"]
        self.assertEqual(typed, ["lamp", "glow", "ledger", *expect.BODY.split("\n"), "lan", "lanterns", "4", "late", "2", "glow", "1", "dim"])
        self.assertEqual("dim" + expect.OLD, expect.NEW)
        lines = [step["key"] for step in steps() if step["name"].startswith(("type line ", "end line "))]
        self.assertEqual(lines, ["type", "Return"] * 4 + ["type"])

    def test_every_citation_is_reviewed_with_its_note_weight_and_line_before_it_is_saved(self):
        words = {"confirmed_in_source": "Confirmed in source (exact quote)", "inferred": "Inferred by you"}
        reviewed = [step["shows"] for step in steps() if step["name"] == "preview the citation"]
        self.assertEqual(reviewed, [[f"Claim: {claim}", f"Archive note: {note}", f"Assessment: {words[weight]}"]
                                    for note, claim, weight, _line in expect.CITED.values()])

    def test_the_refused_quote_and_the_search_save_nothing(self):
        for name in ("ask for a quote of no line", "find them"):
            step, = [step for step in steps() if step["name"] == name]
            self.assertNotIn("saves", step)
        refused, = [step for step in steps() if step["name"] == "ask for a quote of no line"]
        self.assertEqual(refused["status"], "Confirmed in source requires the claim to be an exact quote on that line.")

    def test_the_count_on_the_page_is_the_count_worked_out(self):
        counted = expect.counts(expect.BODY)
        page = [f"Lines: {counted['line_count']} · headings: 0 · long lines: 0", f"TODO: {counted['todos']} · FIXME: {counted['fixmes']} · assignment-like lines: 0",
                "TODO · lines " + ", ".join(map(str, counted["lines"]["todos"])), "FIXME · line " + str(counted["lines"]["fixmes"][0])]
        self.assertEqual([step["shows"] for step in steps() if page[0] in step.get("shows", [])], [page, page])

    def test_every_key_is_one_both_rehearsals_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down", "Delete", "ctrl+m", "type"), step["name"])
            sent = windows.Archive.presses(expect, step)
            self.assertEqual(len(sent), step["times"], step["name"])
            for events in sent:
                self.assertEqual(sorted(code for code, up in events if up), sorted(code for code, up in events if not up), step["name"])
        self.assertEqual(windows.Archive.presses(expect, {"key": "type", "times": 1, "text": "4"}), [[(0x34, False), (0x34, True)]])
        self.assertEqual(windows.Archive.presses(expect, {"key": "Delete", "times": 1}), [[(0x2E, False), (0x2E, True)]])


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(go(*ORDER)), {"lines_counted": 5, "todos": 2, "fixmes": 1, "confirmed_in_source": 1, "inferred": 1, "unknown": 1, "reports": 1})

    def test_each_step_changes_its_own_part_and_nothing_else(self):
        parts = {"import": "notes", "count": "dead_signal", "cite": "abyssal", "infer": "abyssal", "quote": "abyssal", "change": "notes"}
        for effect, part in parts.items():
            before = upto(effect)
            now = go(effect, profile=before)
            self.assertEqual([key for key in now if now[key] != before[key]], [part], effect)

    def test_the_count_is_numbers_and_a_time(self):
        review = go("count", profile=upto("count"))["dead_signal"]
        self.assertEqual((review["line_count"], review["todos"], review["fixmes"], review["headings"], review["long_lines"], review["assignment_lines"]), (5, 2, 1, 0, 0, 0))
        self.assertEqual(review["lines"], {"todos": [2, 5], "fixmes": [3], "headings": [], "long_lines": [], "assignment_lines": []})
        self.assertEqual(expect.counts("todo todo\nfixmes")["todos"], 2)
        self.assertEqual(expect.counts("todo todo\nfixmes")["lines"]["todos"], [1])
        self.assertEqual(expect.counts("todo todo\nfixmes")["fixmes"], 0)
        for text in ("# harbor", "harbor = one", "h" * 101):
            with self.assertRaises(AssertionError, msg=text):
                expect.counts(text)

    def test_a_citation_out_of_order_a_second_change_or_an_unknown_effect_is_refused(self):
        for effect, profile in (("infer", upto("cite")), ("cite", upto("infer")), ("change", go(*ORDER)), ("lose", go(*ORDER)), ("note", go("note"))):
            with self.assertRaises(AssertionError, msg=effect):
                go(effect, profile=profile)

    def test_a_quote_must_be_on_the_line_it_names_and_an_inference_need_not(self):
        for effect, line in (("cite", 4), ("infer", 2)):
            profile = upto(effect)
            rows = profile["notes"]["ledger"].split("\n")
            rows[line - 1] = "gulls"
            profile["notes"]["ledger"] = "\n".join(rows)
            if effect == "infer":
                self.assertEqual(go(effect, profile=profile)["abyssal"]["rows"][-1]["line"], line)
                continue
            with self.assertRaises(AssertionError):
                go(effect, profile=profile)

    def test_a_revision_covers_the_title_and_the_whole_text_as_the_app_writes_them(self):
        written = b'["abyssal-archive-revision-v1","ledger","harbor\\ntodo"]'
        self.assertEqual(expect.revision("ledger", "harbor\ntodo"), hashlib.sha256(written).hexdigest())

    def test_a_time_must_have_its_z_and_lie_in_the_run(self):
        now = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime())
        self.assertEqual(expect.stamp(now + "Z", time.time() - 5), now + "Z")
        for wrong in (now, "2020-01-01T00:00:00Z", None, now.replace("T", " ") + "Z"):
            with self.assertRaises(AssertionError, msg=wrong):
                expect.stamp(wrong, time.time() - 5)

    def test_kept_words_a_lost_change_or_a_lost_citation_are_not_the_told_end(self):
        end = go(*ORDER)
        wordy, unchanged, short = copy.deepcopy(end), copy.deepcopy(end), copy.deepcopy(end)
        wordy["dead_signal"]["source_label"] = "ledger"
        unchanged["notes"]["lamp"] = "glow"
        del short["abyssal"]["rows"][1]
        for wrong in (wordy, unchanged, short):
            with self.assertRaises(AssertionError):
                expect.told(wrong)


class Report(unittest.TestCase):
    def test_a_changed_or_missing_note_makes_its_quote_unknown_and_keeps_what_was_reviewed(self):
        end = go(*ORDER)
        gone = copy.deepcopy(end)
        del gone["notes"]["lamp"]
        for profile, status in ((end, "changed"), (gone, "missing")):
            claims = json.loads(expect.report(profile))["claims"]
            row, = claims["unknown"]
            self.assertEqual((row["claim"], row["status"], row["assessment"], row["reviewed_assessment"]), ("glow", status, "unknown", "confirmed_in_source"))
            self.assertEqual([row["claim"] for row in claims["confirmed_in_source"] + claims["inferred"]], ["lanterns", "late"])
        before = json.loads(expect.report(upto("change")))["claims"]
        self.assertEqual(([row["id"] for row in before["confirmed_in_source"]], before["unknown"]), ([1, 3], []))

    def test_numbers_read_back_from_the_file_with_a_point_give_the_same_text(self):
        end = go(*ORDER)
        text = expect.report(end)
        for row in end["abyssal"]["rows"]:
            row.update(id=float(row["id"]), line=float(row["line"]))
        self.assertEqual(expect.report(end), text)

    def test_the_saved_file_must_be_this_text_in_this_kind_of_folder(self):
        text = expect.report(go(*ORDER))
        for root in ("godot", "Godot"):
            with tempfile.TemporaryDirectory() as tmp:
                home = Path(tmp, root, "app_userdata", "LIMINAL OS Godot")
                folder = home / ("abyssal-report-" + "0" * 24)
                folder.mkdir(parents=True)
                saved = folder / "citation-report.json"
                saved.write_bytes(text.encode())
                work.check_beside(Path(tmp), True, "now", root, text, expect.KIND)
                with self.assertRaisesRegex(AssertionError, "not one saved report"):
                    work.check_beside(Path(tmp), True, "now", root, text)  # Not the operations report.
                with self.assertRaisesRegex(AssertionError, "beside the profile"):
                    work.check_beside(Path(tmp), False, "now", root, text, expect.KIND)
                for wrong in (text + "\n", text.replace('"changed"', '"current"'), expect.report(upto("change"))):
                    saved.write_bytes(wrong.encode())
                    with self.assertRaisesRegex(AssertionError, "not the expected one"):
                        work.check_beside(Path(tmp), True, "now", root, text, expect.KIND)

    def test_both_desks_look_for_this_report_and_ask_for_its_text_once_it_is_saved(self):
        end = go(*ORDER)
        for desk in (linux.Evidence, windows.Archive):
            self.assertEqual(desk.kind, expect.KIND)
            asked = types.SimpleNamespace(kept=json.dumps(end).encode(), reported=False)
            self.assertIsNone(desk.report(asked))
            asked.reported = True
            self.assertEqual(desk.report(asked), expect.report(end))
        with tempfile.TemporaryDirectory() as tmp:
            for desk, place in ((linux.Evidence, "home"), (windows.Archive, "data")):
                seen = types.SimpleNamespace(kind=desk.kind, **{place: Path(tmp)})
                self.assertFalse(desk.report_saved(seen))
            (Path(tmp) / "operations-report.json").touch()
            self.assertFalse(windows.Archive.report_saved(seen))
            (Path(tmp) / "citation-report.json").touch()
            self.assertTrue(windows.Archive.report_saved(seen))
            self.assertTrue(linux.Evidence.report_saved(types.SimpleNamespace(kind=linux.Evidence.kind, home=Path(tmp))))


if __name__ == "__main__":
    unittest.main()
