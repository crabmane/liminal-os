"""packaged_flows_expect.py and its fixture, checked without the app."""
import collections
import copy
import hashlib
import json
from pathlib import Path
import re
import types
import unittest

import packaged_flows_expect as expect
import packaged_flows_linux as linux
import packaged_flows_source_smoke as source
import packaged_flows_windows as windows
import packaged_guides_expect as guides
import packaged_nights_expect as nights
import packaged_work_expect as work

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent / "src"
STORE, PANEL, CHECKS, CHECK_PAGE, NIGHT_PAGE, STATION, PROFILE = [(SOURCE / name).read_text(encoding="utf-8") for name in (
    "guide_flow.gd", "guide_flow_panel.gd", "guide_check.gd", "guide_check_panel.gd", "guide_night_panel.gd", "station.gd", "profile.gd")]
CORE = HERE.parents[2] / "src"
GRAPH, EDITOR = [(CORE / name).read_text(encoding="utf-8") for name in ("core/workflow-graph.js", "ui/graph-editor.mjs")]
PARITY = json.loads((HERE / "fixtures" / "flow-parity.json").read_text(encoding="utf-8"))
SAMPLES = dict(re.findall(r'^\t"(\w+)":\{"label":"([^"]+)"', CHECKS, re.M))
GOOD = [(raw, want) for raw, want in PARITY["recipes"] if isinstance(want, list)]


def steps(part=None):
    return [step for run in ([part] if part else ("first", "restart")) for step in expect.FIXTURE[run]]


ALL = [step["saves"] for step in steps() if "saves" in step]


def go(*effects, profile=None):
    for effect in effects:
        profile = expect.after(effect, profile, None, 0)
    return profile


class Shared(unittest.TestCase):
    def test_the_evidence_holds_every_answer_and_every_way_a_run_goes(self):
        self.assertEqual((len(PARITY["recipes"]), len(GOOD), len(PARITY["runs"])), (240, 94, 94))
        refused = {want for _raw, want in PARITY["recipes"] if isinstance(want, str)}
        told = set(re.findall(r'return "([^"]+)"', STORE[STORE.index("static func normalize"):STORE.index("static func _is_id")]))
        # The last of these cannot be reached: one start and one end leave no step outside the collection.
        self.assertEqual(told - refused, {"Collection must follow every branch."})
        self.assertEqual(refused - told, set())
        for words in told:
            self.assertTrue(words in GRAPH, words)
        ways = collections.Counter((run[5], run[2]) for run in PARITY["runs"])
        self.assertEqual(set(ways), {("waiting", None), ("complete", "approved"), ("blocked", None), ("blocked", "declined"), ("blocked", "changed")})
        self.assertGreater(min(ways.values()), 10)
        for run in PARITY["runs"]:
            self.assertEqual(run[7] is not None, run[5] == "complete")  # No draft before the review is approved.

    def test_the_kinds_the_limits_and_the_template_are_electrons(self):
        self.assertEqual(re.findall(r'"(\w+)"', re.search(r"const KINDS := \[(.*)\]", STORE)[1]), re.findall(r"'(\w+)'", re.search(r"const kinds=\[(.*?)\]", GRAPH)[1]))
        self.assertEqual({word: re.search(rf"const {word} := (\d+)", STORE)[1] for word in ("LIMIT", "FEWEST", "WAITS")}, {"LIMIT": "12", "FEWEST": "5", "WAITS": "8"})
        labels = dict(re.findall(r'"(\w+)":"([^"]+)"', re.search(r"const LABELS := \{(.*)\}", PANEL)[1]))
        self.assertEqual(labels, dict(re.findall(r"(\w+):'([^']+)'", re.search(r"const labels=\{(.*?)\}", EDITOR)[1])))
        self.assertEqual(re.findall(r'"(\w+)"', re.search(r"const ADDED := \[(.*)\]", PANEL)[1]), re.findall(r"'(\w+)'", re.search(r"for\(const id of \[(.*?)\]\)kinds", EDITOR)[1]))
        drawn = [{"id": name, "kind": kind, "after": re.findall(r'"([^"]+)"', waits)} for name, kind, waits in re.findall(r'\{"id":"([^"]+)", "kind":"(\w+)", "after":\[(.*?)\]\}', STORE[STORE.index("const TEMPLATE"):STORE.index("const REASONS")])]
        self.assertEqual(drawn, expect.TEMPLATE)
        self.assertEqual(PARITY["recipes"][0][0], {"name": expect.NAME, "steps": expect.TEMPLATE})

    def test_the_reasons_are_electrons(self):
        told = dict(re.findall(r'"(\w+)":"([^"]+)"', STORE[STORE.index("const REASONS"):STORE.index("static var _step")]))
        self.assertEqual(set(told), {"skipped", "waiting", "approved", "declined", "changed"})
        self.assertEqual(set(told.values()), {step[2] for run in PARITY["runs"] for step in run[6] if step[2]})

    def test_a_recipe_is_kept_in_the_order_electron_gives_it_and_known_by_the_same_fingerprint(self):
        for raw, (name, order, sha, _number) in GOOD:
            made = expect.ordered(raw["steps"])
            self.assertEqual([step["id"] for step in made], order)
            text = json.dumps({"name": name, "steps": [{key: step[key] for key in ("id", "kind", "after")} for step in made]}, separators=(",", ":"), ensure_ascii=False)
            self.assertEqual(hashlib.sha256(text.encode()).hexdigest(), sha)


    def test_the_walks_through_the_editor_meet_every_limit(self):
        edits = [row for walk in PARITY["edits"] for row in walk]
        self.assertEqual((len(PARITY["edits"]), {row[0][0] for row in edits}), (12, {"add", "remove", "turn"}))
        self.assertEqual(max(len(row[1]) for row in edits), 12)
        self.assertEqual(max(len(step["after"]) for row in edits for step in row[1]), 8)
        still = {(new[0][0], new[0][1]) for walk in PARITY["edits"] for old, new in zip(walk, walk[1:]) if old[1:] == new[1:]}
        self.assertEqual(still, {("add", "inspect"), ("add", "verify"), ("add", "draft"), ("turn", "owner-review")})  # What had no room.


class Fixture(unittest.TestCase):
    def test_what_it_saves(self):
        self.assertEqual([[step["saves"] for step in steps(part) if "saves" in step] for part in ("first", "restart")],
                         [["save s", "run 1 single", "approve 1", "run 1 two", "revise 1 inspect"], ["run 2 varied", "decline 3", "clear checks", "clear recipes"]])
        self.assertEqual(sum(step["times"] for step in steps()), 168)
        self.assertEqual([step["name"] for step in steps() if "reports" in step], ["save the draft"])

    def test_every_key_is_one_every_rehearsal_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down", "type"), step["name"])
            self.assertEqual(len(windows.journeys.Desk.presses(expect, step)), step["times"], step["name"])
            if step["key"] == "type":
                self.assertRegex(step["text"], r"\A[a-z]+\Z")

    def test_the_buttons_and_words_are_the_pages(self):
        pages = PANEL + CHECK_PAGE + STATION
        words = pages + STORE
        for step in steps():
            focus = re.sub(r"(?<=run )\d|(?<=recipe )\d", "%d", step["focus"]).replace("Save handoff-draft", "Save %s")
            if focus not in ("picker", "district picker", "LineEdit") and not focus.startswith("Check "):
                self.assertTrue(f'"{focus}"' in pages, (step["name"], focus))
            status = re.sub(r"(?<=recipe )\d|(?<=Run )\d", "%d", step["status"]).replace("Added inspect", "Added %s").replace("checks and the workflow runs.", "checks%s.")
            self.assertTrue(status in words, (step["name"], status))
        self.assertIn('return "the workflow runs"', PANEL)
        self.assertIn(' and %s"', CHECK_PAGE)

    def test_what_it_reads_is_what_a_run_came_to(self):
        shown = {step["saves"]: "\n".join(step.get("shows", [])) for step in steps() if "saves" in step}
        for effect, label, stands in (("run 1 single", "Relay Electronics", "waiting"), ("approve 1", "Relay Electronics", "complete"), ("run 1 two", "After Hours Annex", "blocked"),
                                      ("run 2 varied", "Directory Workshop", "waiting"), ("decline 3", "Directory Workshop", "blocked")):
            self.assertIn(f"{label} · {stands}", shown[effect])
            self.assertIn(label, SAMPLES.values())
        for line in shown["approve 1"].splitlines()[1:]:
            self.assertIn(line, expect.report().splitlines())
        self.assertIn("Draft for human review. No changes were applied.", shown["approve 1"])
        self.assertNotIn("Draft for human review", "\n".join(text for effect, text in shown.items() if effect != "approve 1"))


class Rule(unittest.TestCase):
    def test_every_step_can_start_from_what_the_app_wrote(self):
        # The app writes every number with a point, so a saved 1 is read here as 1.0.
        plain = pointed = None
        for effect in ALL:
            plain, pointed = go(effect, profile=plain), go(effect, profile=pointed)
            self.assertEqual(plain, pointed, effect)
            pointed = json.loads(json.dumps(pointed), parse_int=float)

    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(go(*ALL)), {"recipes": 2, "runs": 3, "drafts": 1})

    def test_only_the_two_parts_ever_change(self):
        for done in range(1, len(ALL) + 1):
            profile = go(*ALL[:done])
            self.assertEqual({key: value for key, value in profile.items() if key not in ("guide_flows", "guide_checks")}, work.EMPTY, ALL[done - 1])
        self.assertNotIn("guide_checks", go(ALL[0]))  # Saving a recipe checks nothing.
        self.assertFalse("guide_flows" in PROFILE)  # Nor is there such a part in a new profile of the app.

    def test_what_is_saved(self):
        first = go(*ALL[:5])
        self.assertEqual(first["guide_flows"]["runs"], [{"id": 1, "recipe": 1, "sample": "single", "digest": nights.digest("single"), "check": 1, "decision": "approved"},
                                                        {"id": 2, "recipe": 1, "sample": "two", "digest": nights.digest("two"), "check": 2, "decision": None}])
        self.assertEqual([row["sample"] for row in first["guide_checks"]["checks"]], ["single", "two"])
        [old, new] = first["guide_flows"]["recipes"]
        self.assertEqual(old, {"parent": None, "name": "Documentation handoffs", "steps": expect.TEMPLATE})
        self.assertEqual((new["parent"], new["name"], [step["id"] for step in new["steps"]]), (1, "Documentation handoffs", ["check-links", "verify-patch", "review-scope", "inspect", "owner-review", "handoff-draft", "outbox"]))
        self.assertEqual(new["steps"][4]["after"], ["verify-patch", "review-scope", "inspect"])
        self.assertEqual(go(*ALL[:7])["guide_flows"]["runs"][2]["decision"], "declined")

    def test_clearing_the_checks_leaves_the_recipes_and_clearing_the_recipes_the_checks(self):
        cleared = go(*ALL[:8])
        self.assertEqual((cleared["guide_checks"], cleared["guide_flows"]["runs"], cleared["guide_flows"]["last"], len(cleared["guide_flows"]["recipes"])), ({"checks": []}, [], 3, 2))
        other = go(*ALL[:5], "clear recipes")
        self.assertEqual((other["guide_flows"], len(other["guide_checks"]["checks"])), ({"last": 2, "recipes": [], "runs": []}, 2))

    def test_a_step_out_of_place_is_refused(self):
        for wrong in (["walk 1"], ["run 1 single"], ["save s", "run 2 single"], ["save s", "run 0 single"], ["save s", "run 1 four"], ["save s", "clear all"], ["save s", "clear checks"], ["clear recipes"],
                      [*ALL[:3], "approve 1"], [*ALL[:4], "approve 2"], [*ALL[:4], "decline 2"], [*ALL[:2], "approve 3"], [*ALL[:5], "revise 2 inspect"], [ALL[0], "revise 1 verify"]):
            with self.assertRaises((AssertionError, ValueError), msg=wrong):
                go(*wrong)

    def test_what_the_rule_was_given_stays_as_it_was(self):
        before = go(*ALL[:3])
        same = copy.deepcopy(before)
        go("revise 1 inspect", profile=before)["guide_flows"]["recipes"][0]["steps"][1]["after"].append("lost")
        go("run 1 varied", profile=before)["guide_flows"]["runs"][0]["sample"] = "lost"
        go(ALL[0])["guide_flows"]["recipes"][0]["steps"][3]["after"].append("lost")
        self.assertEqual((before, expect.START, expect.TEMPLATE), (same, {"last": 0, "recipes": [], "runs": []}, PARITY["recipes"][0][0]["steps"]))

    def test_the_end_is_not_told_of_another_profile(self):
        whole = go(*ALL)
        for wrong in (go(*ALL[:-1]), go(*ALL[:-2]), {**whole, "tasks": [1]}, {**whole, "colony": {}}, {**whole, "guide_flows": {**whole["guide_flows"], "last": 2}}):
            with self.assertRaises(AssertionError):
                expect.told(wrong)


class Draft(unittest.TestCase):
    def test_the_saved_draft_is_electrons(self):
        for run in PARITY["runs"]:
            if run[7]:
                self.assertEqual(expect.report().replace("receipt #1\n", f"receipt #{run[3]}\n").replace("workflow #1\n", f"workflow #{run[4]}\n"), run[7])

    def test_its_place_is_the_apps(self):
        folder, name = expect.KIND.split("/")
        self.assertIn('LocalReport.save(_profile,"%s-","%s"' % (folder, name.replace("1", "%d").replace("handoff-draft", "%s")), STORE)

    def test_a_run_wants_it_only_once_it_is_saved(self):
        for desk in (linux.Flows, windows.Fixture):
            self.assertEqual(desk.kind, expect.KIND)
            self.assertEqual([desk.report(types.SimpleNamespace(reported=saved)) for saved in (False, True)], [None, expect.report()])


class Runs(unittest.TestCase):
    def test_every_run_holds_the_same_journey(self):
        self.assertEqual((linux.SAVES, linux.Flows.word, linux.Flows.after), (9, "flows", expect.after))
        self.assertEqual((source.SAVES, source.OURS["word"], source.OURS["after"], source.OURS["fixture"], source.OURS["kind"]), (9, "flows", expect.after, expect.FIXTURE, expect.KIND))
        rule, saves, told, desk, parts = windows.JOURNEYS["flows"]
        self.assertEqual((rule, saves, desk, parts), (expect, 9, windows.Fixture, ("first", "restart", "")))
        self.assertEqual(told(types.SimpleNamespace(reported=True), go(*ALL)), expect.told(go(*ALL)))
        with self.assertRaises(AssertionError):
            told(types.SimpleNamespace(reported=False), go(*ALL))


if __name__ == "__main__":
    unittest.main()
