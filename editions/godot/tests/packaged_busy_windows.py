"""Carry the packaged busy journey through the packaged Windows x64 app with real keys.

The argument is the packaged app's own executable. The journey, its keys, its rule and what
it does not show are told in packaged_busy_linux.py; the app, its starts, its keys, its
closing and where this may run are packaged_work_windows.py's, and the stand-in's part is
packaged_traveler_windows.py's.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_stand_in import StandIn
import packaged_busy_expect as busy
import packaged_work_windows as journeys
from packaged_traveler_windows import Quarters


class Personnel(busy.Late, Quarters):
    """The traveler journey's desk, with a refusal and a late answer."""


JOURNEYS = {"busy": (busy, 8, lambda desk, end: busy.told(end, desk.model), Personnel, ("first", "restart", ""))}


def main():
    with StandIn(hold=True) as model:
        Personnel.model = model
        journeys.main(JOURNEYS)


if __name__ == "__main__":
    main()
