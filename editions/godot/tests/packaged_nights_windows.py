"""Approve, run and cancel Night Shifts in the packaged Windows x64 app with real keys.

The argument is the packaged app's own executable. The journey, its rule and what it does not
show are told in packaged_nights_linux.py; the app, its starts, its keys, its closing, its waiting
and where this may run are packaged_work_windows.py's.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_nights_expect as nights
import packaged_work_windows as journeys

JOURNEYS = {"nights": (nights, 6, lambda _desk, end: nights.told(end), journeys.Office, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
