"""Form, change and found the colony simulation's factions in the packaged Windows x64 app with real keys.

The argument is the packaged app's own executable. The journey, its rule and what it does not
show are told in packaged_factions_linux.py; the app, its starts, its keys, its closing and where
this may run are packaged_work_windows.py's.
"""
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_factions_expect as factions
import packaged_work_windows as journeys

PAUSE = 31  # Seconds before the second run: one tick of the colony is owed every thirty.


class Desk(journeys.Desk):
    """The usual desk, whose second run waits until a tick is owed."""

    def start(self):
        if self.starts == 1:
            time.sleep(PAUSE)
        super().start()


JOURNEYS = {"factions": (factions, 6, lambda _desk, end: factions.told(end), Desk, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
