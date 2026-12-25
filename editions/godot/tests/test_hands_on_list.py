"""docs/multiverse/HANDS_ON.md, the list of what only a person can check, held to the app and to the ledger."""
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[3]
PAGE = ROOT / "docs" / "multiverse" / "HANDS_ON.md"
LEDGER = ROOT / "docs" / "multiverse" / "DEVELOPMENT_STATUS.md"


def text():
    return PAGE.read_text(encoding="utf-8")


def anchors(path):
    """The links GitHub makes for a page's headings."""
    return {re.sub(r"[^\w\- ]", "", title.lower()).replace(" ", "-") for title in re.findall(r"^#+ (.+)$", path.read_text(encoding="utf-8"), re.M)}


class List(unittest.TestCase):
    def test_every_name_in_a_step_is_on_a_button_or_a_page_of_the_app(self):
        source = "\n".join(path.read_text(encoding="utf-8") for path in (ROOT / "editions" / "godot" / "src").glob("*.gd"))
        steps = "\n".join(line for line in text().splitlines() if re.match(r"\d\. ", line))
        names = re.findall(r"\*\*(.+?)\*\*", steps)
        self.assertGreater(len(names), 25)
        self.assertEqual([name for name in names if not re.search(r'(?<!== )"' + re.escape(name) + '[" ]', source)], [])  # Not a name that only a check in there compares with.

    def test_it_answers_every_row_that_waits_for_a_person(self):
        rows = re.findall(r"^\| (\d+) \|.*\| ([^|]+) \|$", LEDGER.read_text(encoding="utf-8"), re.M)
        self.assertEqual([int(row) for row, _open in rows], list(range(1, 15)))
        waiting = {row for row, still in rows if re.search(r"\bperson\b|live|really heard|actually heard|real device|real package|graphics card", still)}
        named = {row for found in re.findall(r"^## \d+\. .+ \(rows? ([\d, ]+)\)$", text(), re.M) for row in found.split(", ")}
        self.assertEqual(waiting - named, set())
        self.assertEqual(len(re.findall(r"^## \d+\. ", text(), re.M)), len(re.findall(r"^Right: ", text(), re.M)))

    def test_its_links_lead_somewhere(self):
        for target in re.findall(r"\]\(([^)]+)\)", text()):
            name, _, anchor = target.partition("#")
            path = (PAGE.parent / name).resolve()
            self.assertTrue(path.is_file(), target)
            self.assertTrue(not anchor or anchor in anchors(path), target)

    def test_it_never_asks_for_a_guard_to_be_turned_off(self):
        self.assertIn("Do not turn SmartScreen or Gatekeeper off.", text())
        self.assertIn("Never one named `unreviewed`.", text())
        self.assertIn("name: ${{ env.PREVIEW_ARTIFACT }}", (ROOT / ".github" / "workflows" / "godot.yml").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
