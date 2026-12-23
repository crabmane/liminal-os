"""Walk the generated wings, put up buildings, open them and take two down in the packaged Windows x64 app with real keys.

The argument is the packaged app's own executable. The journey, its rule and what it does not
show are told in packaged_wings_linux.py; the app, its starts, its keys, its closing and where
this may run are packaged_work_windows.py's.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_wings_expect as wings
import packaged_work_windows as journeys

JOURNEYS = {"wings": (wings, 7, lambda _desk, end: wings.told(end), journeys.Desk, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
