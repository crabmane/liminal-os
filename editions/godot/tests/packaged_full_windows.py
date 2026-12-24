"""Give ABYSSAL the longest document it reads and DEAD SIGNAL the widest folder it searches in the packaged Windows x64 app, with real keys.

The journey is told in packaged_full_linux.py. The document and the folders are chosen in Windows'
own choosers with real keys, by packaged_chosen_windows.py, which also says what that does not show.
"""
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_windows as chosen
import packaged_full_expect as full
import packaged_work_windows as journeys


class Full(chosen.Chooser):
    """The chooser's desk, which also gives the app time for a step that reads very much."""

    def send(self, step):
        super().send(step)
        time.sleep(step.get("works", 0))


JOURNEYS = {"full": (full, 2, chosen.told, Full, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
