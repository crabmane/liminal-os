"""Run, choose and clear the sample guide checks in the packaged Windows x64 app with real keys.

The argument is the packaged app's own executable. The journey, its rule and what it does not
show are told in packaged_guides_linux.py; the app, its starts, its keys, its closing and where
this may run are packaged_work_windows.py's.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_guides_expect as guides
import packaged_work_windows as journeys


class Fixture(journeys.Desk):
    """This journey's desk: it saves a patch and not a report."""
    kind = guides.KIND

    def report(self):
        return guides.report() if self.reported else None


def told(desk, end):
    assert desk.reported, "No patch was saved."
    return guides.told(end)


JOURNEYS = {"guides": (guides, 5, told, Fixture, ("first", "restart", ""))}


if __name__ == "__main__":
    journeys.main(JOURNEYS)
