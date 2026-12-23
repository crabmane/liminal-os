"""Write an observation and a brief, then take a traveler and a room in from files, in the packaged Windows x64 app with real keys.

The journey is told in packaged_brought_linux.py. Both files are chosen in Windows' own chooser
with real keys, by packaged_chosen_windows.py, which also says what that does not show.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_brought_expect as brought
import packaged_chosen_windows as chosen
import packaged_work_windows as journeys

JOURNEYS = {"brought": (brought, 5, chosen.told, chosen.Chooser, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
