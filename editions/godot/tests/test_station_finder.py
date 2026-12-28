import json
from pathlib import Path
import re
import unicodedata
import unittest

GODOT = Path(__file__).resolve().parents[1]
STATION = (GODOT / "src/station.gd").read_text(encoding="utf-8")
FINDER = (GODOT / "src/station_finder.gd").read_text(encoding="utf-8")
# What these two places offer that is not a page of its own, or is one only for a while.
STEPS = {"Board to ", "Review cancellation", "Return to district tools", "Journey log", "Take the garden shortcut to ", "Enter ", "Board train or lift"}


def body(name, source=STATION):
    return re.search(rf"^func {name}\(.*?(?=^\S)", source, re.M | re.S)[0]


def rows():
    """What each page is called, its district and its other words."""
    return re.findall(r'^\t\t\[("[^"]*"|Concourse\.ENTRY),"([^"]*)","([^"]*)",(.*)\],$', body("pages", FINDER), re.M)


class StationFinder(unittest.TestCase):
    def test_every_page_a_district_or_the_world_directory_opens_is_found_under_that_name(self):
        said = [(name.strip('"') + " " + words).lower() for name, _where, words, _open in rows()]
        captions = re.findall(r'_btn\((?:"([^"]*)"|(Concourse\.ENTRY))', body("_world_panel") + body("_select"))
        named = {text or other for text, other in captions} - STEPS
        self.assertGreater(len(named), 18)
        for caption in named:
            self.assertTrue(any(caption.lower() in row for row in said), caption)

    def test_every_row_is_read_and_named_once(self):
        self.assertEqual(len(rows()), body("pages", FINDER).count("\t\t["))
        names = [name for name, *_ in rows()]
        self.assertEqual(len(names), len(set(names)))
        districts = {row["id"] for row in json.loads((GODOT / "data/atlas.json").read_text(encoding="utf-8"))["districts"]}
        self.assertLessEqual({where for _name, where, *_ in rows()} - {""}, districts)
        for *_, opens in rows():
            for function in re.findall(r"^station\.(_\w+)", opens):
                self.assertIn(f"\nfunc {function}(", STATION)

    def test_accents_are_folded_as_unicode_folds_them(self):
        """Every small letter from À to ſ that is one letter and its marks."""
        table = json.loads(re.search(r"^const MARKED := (\{.*\})$", FINDER, re.M)[1])
        made = {}
        for letter in map(chr, range(0xC0, 0x180)):
            under = "".join(part for part in unicodedata.normalize("NFKD", letter) if not unicodedata.category(part).startswith("M"))
            if letter == letter.lower() and len(under) == 1 and under != letter:
                made[under] = made.get(under, "") + letter
        self.assertEqual({under: "".join(sorted(letters)) for under, letters in table.items()}, made)

    def test_the_contrast_run_expects_the_page(self):
        stage = (GODOT / "tests/contrast_x11_stage.gd").read_text(encoding="utf-8")
        plan = re.findall(r'^\t\t\["([^"]+)", ', stage[stage.index("var plan: Array = ["):], re.M)
        smoke = (GODOT / "tests/contrast_x11_smoke.py").read_text(encoding="utf-8")
        self.assertGreater(len(plan), 90)
        # The run ends with a few profiles of its own, after the plan.
        self.assertEqual(plan, re.findall(r'^    \("([^"]+)", \[', smoke[smoke.index("\nSAVED = ["):smoke.index("\nSAVED_OUTPOST")], re.M)[:len(plan)])

    def test_what_is_typed_is_only_compared(self):
        self.assertNotRegex(FINDER, r"profile|FileAccess|OS\.|Expression|callv?\(typed|HTTP|status\.text")

    def test_the_keys_that_led_into_a_page_still_do(self):
        layout = body("_layout")
        self.assertIn("find.focus_mode = Control.FOCUS_NONE", layout)
        world = body("_world_panel")
        self.assertLess(world.index("Return to district tools"), world.index("StationFinder.ENTRY"))

    def test_godot_runs_its_check_and_measures_its_text(self):
        workflow = (GODOT.parents[1] / ".github/workflows/godot.yml").read_text(encoding="utf-8")
        self.assertRegex(workflow, r"for page in station_finder ")
        entry = re.search(r'const ENTRY := "([^"]+)"', FINDER)[1]
        self.assertIn(f'directory + ["{entry}"]', (GODOT / "tests/contrast_x11_stage.gd").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
