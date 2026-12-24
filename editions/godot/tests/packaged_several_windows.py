"""Gather files for one DEAD SIGNAL review in the packaged Windows x64 app, save its report, and check files against it.

The journey is told in packaged_several_linux.py. The files are chosen in Windows' own file
chooser with real keys, by packaged_chosen_windows.py, which also says what that does not show.
"""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_windows as chosen
import packaged_several_expect as several
import packaged_work_windows as journeys


class Several(chosen.Chooser):
    """The chosen rehearsal's desk, with this journey's own kind of report."""
    kind = several.KIND

    def report(self):
        return several.report(json.loads(self.kept)) if self.reported else None


def told(desk, end):
    assert desk.reported, "No report was saved."
    return chosen.told(desk, end)


JOURNEYS = {"several": (several, 1, told, Several, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
