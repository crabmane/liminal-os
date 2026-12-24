"""Save, run, review and clear workflows for the sample guide checks in the packaged Windows x64 app with real keys.

The argument is the packaged app's own executable. The journey, its rule and what it does not
show are told in packaged_flows_linux.py; the app, its starts, its keys, its closing and where
this may run are packaged_work_windows.py's.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_flows_expect as flows
import packaged_work_windows as journeys


class Fixture(journeys.Desk):
    """This journey's desk: it saves a draft and not a report."""
    kind = flows.KIND

    def report(self):
        return flows.report() if self.reported else None


def told(desk, end):
    assert desk.reported, "No draft was saved."
    return flows.told(end)


JOURNEYS = {"flows": (flows, 9, told, Fixture, ("first", "restart", ""))}


if __name__ == "__main__":
    journeys.main(JOURNEYS)
