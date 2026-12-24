"""packaged_guides_expect.py and its fixture, checked without the app."""
import copy
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import types
import unittest

import packaged_guides_expect as expect
import packaged_guides_linux as linux
import packaged_guides_windows as windows
import packaged_work_expect as work

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent / "src"
STORE, PANEL, STATION, PROFILE = [(SOURCE / name).read_text(encoding="utf-8") for name in ("guide_check.gd", "guide_check_panel.gd", "station.gd", "profile.gd")]
SHIFT, ACADEMY = [(HERE.parents[2] / "src" / "core" / name).read_text(encoding="utf-8") for name in ("shift.js", "academy.js")]
PARITY = json.loads((HERE / "fixtures" / "guide-parity.json").read_text(encoding="utf-8"))
SAMPLES = re.findall(r'^\t"(\w+)":\{"label":"([^"]+)", "missing":"([^"]+)"', STORE, re.M)


def steps(part=None):
    return [step for run in ([part] if part else ("first", "restart")) for step in expect.FIXTURE[run]]


ALL = [step["saves"] for step in steps() if "saves" in step]


def go(*effects, profile=None):
    for effect in effects:
        profile = expect.after(effect, profile, None, 0)
    return profile


def found(sample, choice=None):
    """What Electron makes of a sample: [verdict, links before, links after, candidates, patch, proposed]."""
    missing = dict((word, address) for word, _label, address in SAMPLES)[sample]
    guides = {"single": 1, "two": 2, "varied": 3}[sample]
    text = next(index for index, words in enumerate(PARITY["texts"]) if words.startswith("# Closing Shift") and f"({missing})" in words)
    return next(result for at, shelf, pick, result in PARITY["cases"] if (at, shelf, PARITY["choices"][pick]) == (text, guides, choice))


class Samples(unittest.TestCase):
    def test_the_guides_that_fit_are_electrons(self):
        self.assertEqual({sample: found(sample)[3] for sample in expect.FITS}, expect.FITS)
        self.assertEqual({sample: found(sample)[0] for sample in expect.FITS}, {"single": "review", "two": "choice", "varied": "review"})

    def test_the_samples_are_electrons(self):
        self.assertEqual([word for word, _label, _missing in SAMPLES], list(expect.FITS))
        for text in [f"'{words}'" for _word, *named in SAMPLES for words in named] + re.findall(r'"(# [^"%]+)"', STORE[STORE.index("const STARTED"):STORE.index("## Each example")]):
            self.assertTrue(text in SHIFT, text)
        self.assertIn(r'const README := "# Closing Shift\n\nThe service desk opens at 11.\n[Opening checklist](%s)\n"', STORE)
        self.assertTrue(r"'# Closing Shift\n\nThe service desk opens at 11.\n[Opening checklist](' + missing + ')\n'" in SHIFT)

    def test_the_examples_are_the_academys(self):
        listed = STORE[STORE.index("const HOLDOUTS"):STORE.index("static var _link")]
        for word in re.findall(r"id:'([^']+)'", ACADEMY):
            self.assertIn(f'"id":"{word}"', listed)
        texts = set(re.findall(r'"(#[^"]*)"', listed))
        self.assertEqual(texts, set(re.findall(r"'(#[^']*)'", ACADEMY)))
        self.assertEqual(re.findall(r'"status":"(\w+)", "missing":(\d)', listed), re.findall(r"status:'(\w+)', targets:.*missing:(\d)", ACADEMY))

    def test_the_shared_evidence_holds_every_verdict(self):
        verdicts = [result[0] if result else "refused" for *_at, result in PARITY["cases"]]
        self.assertEqual({word: verdicts.count(word) for word in set(verdicts)}, {"blocked": 115, "review": 42, "refused": 91, "choice": 21})
        for *_at, result in PARITY["cases"]:
            if result:
                self.assertEqual((result[4] is None, result[5] is None), (result[0] != "review",) * 2)

    def test_a_patch_puts_one_guide_in_the_place_of_the_missing_one(self):
        for text, _shelf, _pick, result in PARITY["cases"]:
            if not result or result[0] != "review":
                continue
            [(line, missing, _there, offset)] = [link for link in result[1] if not link[2]]
            [guide] = [new[1] for old, new in zip(result[1], result[2]) if not old[2]]
            lines = PARITY["texts"][text].split("\n")
            old = lines[line - 1]
            lines[line - 1] = old[:offset] + guide + old[offset + len(missing):]
            self.assertEqual(result[5], "\n".join(lines))
            self.assertIn(f"\n-{old}\n+{lines[line - 1]}\n", result[4])


class Fixture(unittest.TestCase):
    def test_what_it_saves(self):
        self.assertEqual([[step["saves"] for step in steps(part) if "saves" in step] for part in ("first", "restart")],
                         [["run single", "run two", "choose 2 docs/quick-start.md"], ["run varied", "clear"]])
        self.assertEqual(sum(step["times"] for step in steps()), 46)
        self.assertEqual([step["name"] for step in steps() if "reports" in step], ["save the patch"])

    def test_every_key_is_one_every_rehearsal_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down"), step["name"])
            self.assertEqual(len(windows.journeys.Desk.presses(expect, step)), step["times"], step["name"])

    def test_the_buttons_and_words_are_the_pages(self):
        for step in steps():
            focus = re.sub(r"(?<=check )\d", "%d", step["focus"])
            if focus not in ("picker", "district picker", "Open Arcade QA fixture", "Approve and run exact fixture", "Open the sample guide checks") and not focus.startswith(("Check ", "Choose docs/")):
                self.assertIn(f'"{focus}"', PANEL, step["name"])
            if focus.startswith("Check "):
                self.assertIn(focus.removeprefix("Check "), [label for _word, label, _missing in SAMPLES])
        for caption in ("Open Arcade QA fixture", "Approve and run exact fixture", "Open the sample guide checks"):
            self.assertIn(f'_btn("{caption}"', STATION)
        for step in steps():
            if "saves" not in step and step["key"] == "Return" and step["focus"] == "Erase every saved check":
                self.assertIn(step["status"].replace("checks.", "checks%s."), PANEL)

    def test_the_patches_shown_are_electrons(self):
        shown = {step["saves"]: "\n".join(step["shows"]) for step in steps() if step.get("saves", "clear") != "clear"}
        for effect, sample, choice in (("run single", "single", None), ("choose 2 docs/quick-start.md", "two", "docs/quick-start.md"), ("run varied", "varied", None)):
            added = next(line for line in found(sample, choice)[4].splitlines() if line.startswith("+["))
            self.assertIn(added, shown[effect])
        self.assertNotIn("+[", shown["run two"])


class Rule(unittest.TestCase):
    def test_every_step_can_start_from_what_the_app_wrote(self):
        # The app writes every number with a point, so a saved 1 is read here as 1.0.
        plain = pointed = None
        for effect in ALL:
            plain, pointed = go(effect, profile=plain), go(effect, profile=pointed)
            self.assertEqual(plain, pointed, effect)
            pointed = json.loads(json.dumps(pointed), parse_int=float)

    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(go(*ALL)), {"samples": 3, "patches": 1})

    def test_only_the_checks_part_ever_changes(self):
        for done in range(1, len(ALL) + 1):
            profile = go(*ALL[:done])
            self.assertEqual({key: value for key, value in profile.items() if key != "guide_checks"}, work.EMPTY, ALL[done - 1])
        self.assertNotIn("guide_checks", PROFILE)  # Nor in a new profile of the app.

    def test_what_a_choice_saves(self):
        self.assertEqual(go(*ALL[:3])["guide_checks"]["checks"], [{"id": 1, "sample": "single", "parent": None, "choice": None},
                                                                   {"id": 2, "sample": "two", "parent": None, "choice": None},
                                                                   {"id": 3, "sample": "two", "parent": 2, "choice": "docs/quick-start.md"}])

    def test_what_the_rule_was_given_stays_as_it_was(self):
        before = go(*ALL[:2])
        same = copy.deepcopy(before)
        go("run varied", profile=before)["guide_checks"]["checks"][0]["sample"] = "lost"
        go(*ALL)["guide_checks"]["checks"].append("lost")
        go("run two")["guide_checks"]["checks"].append("lost")
        self.assertEqual((before, expect.START), (same, {"checks": []}))

    def test_a_step_out_of_place_is_refused(self):
        for wrong in (["clear"], ["run four"], ["walk single"], ["run single", "clear all"], ["run single", "choose 1 docs/getting-started.md"], ["run two", "choose 1 docs/start.md"],
                      [*ALL[:3], "choose 2 docs/getting-started.md"], [*ALL[:3], "choose 3 docs/quick-start.md"]):
            with self.assertRaises(AssertionError, msg=wrong):
                go(*wrong)

    def test_the_end_is_not_told_of_another_profile(self):
        for wrong in (go(*ALL[:-1]), {**go(*ALL), "tasks": [1]}, {**go(*ALL), "colony": {}}):
            with self.assertRaises(AssertionError):
                expect.told(wrong)


class Patch(unittest.TestCase):
    def test_the_saved_patch_is_electrons_for_the_chosen_guide(self):
        choice = next(step["saves"].split(" ")[2] for step in steps("first") if step.get("saves", "").startswith("choose"))
        self.assertEqual(expect.report(), found("two", choice)[4])

    def test_git_applies_it_to_the_samples_readme(self):
        text = next(words for words in PARITY["texts"] if words.startswith("# Closing Shift") and "(docs/start.md)" in words)
        with tempfile.TemporaryDirectory() as tmp:
            readme = Path(tmp) / "README.md"
            readme.write_text(text, encoding="utf-8", newline="")
            clean = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
            subprocess.run(["git", "apply", "--whitespace=error", "-"], cwd=tmp, env={**clean, "GIT_CEILING_DIRECTORIES": str(Path(tmp).parent)}, input=expect.report().encode(), check=True, timeout=30)
            self.assertEqual(readme.read_bytes().decode(), found("two", "docs/quick-start.md")[5])

    def test_its_place_is_the_apps(self):
        folder, name = expect.KIND.split("/")
        self.assertIn(f'LocalReport.save(_profile,"{folder}-","{name}",reviewed)', STORE)

    def test_a_run_wants_it_only_once_it_is_saved(self):
        for desk in (linux.Guides, windows.Fixture):
            self.assertEqual(desk.kind, expect.KIND)
            self.assertEqual([desk.report(types.SimpleNamespace(reported=saved)) for saved in (False, True)], [None, expect.report()])


class Runs(unittest.TestCase):
    def test_every_run_holds_the_same_journey(self):
        self.assertEqual((linux.SAVES, linux.Guides.word, linux.Guides.after), (5, "guides", expect.after))
        rule, saves, told, desk, parts = windows.JOURNEYS["guides"]
        self.assertEqual((rule, saves, desk, parts), (expect, 5, windows.Fixture, ("first", "restart", "")))
        self.assertEqual(told(types.SimpleNamespace(reported=True), go(*ALL)), {"samples": 3, "patches": 1})
        with self.assertRaises(AssertionError):
            told(types.SimpleNamespace(reported=False), go(*ALL))


if __name__ == "__main__":
    unittest.main()
