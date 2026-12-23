"""Carry the packaged handoff journey through the packaged Windows x64 app with real keys.

The argument is the packaged app's own executable. The journey, its keys, its rule and what
it does not show are told in packaged_handoff_linux.py; the app, its starts, its keys, its
closing and where this may run are packaged_work_windows.py's, and the stand-in's part is
packaged_traveler_windows.py's.
"""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_stand_in import StandIn
import packaged_handoff_expect as handoff
import packaged_work_windows as journeys
from packaged_traveler_windows import Quarters


class Handover(Quarters):
    """The traveler journey's desk, held to this journey's report as well."""

    def report(self):
        return self.rule.report(json.loads(self.kept)) if self.reported else None


def told(desk, end):
    assert desk.reported, "No report was saved."
    return handoff.told(end, desk.model)


JOURNEYS = {"handoff": (handoff, 9, told, Handover, ("first", "restart", ""))}


def main():
    with StandIn(hold=True) as model:
        Handover.model = model
        journeys.main(JOURNEYS)


if __name__ == "__main__":
    main()
