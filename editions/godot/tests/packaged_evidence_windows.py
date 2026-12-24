"""Carry the packaged evidence journey through the packaged Windows x64 app with real keys.

The argument is the packaged app's own executable. The journey, its keys, its rule and what it
does not show are told in packaged_evidence_linux.py; the app, its starts, its keys, its closing
and where this may run are packaged_work_windows.py's. The journey has a file of its own so that
packaged_upgrade_windows.py, which hands over every journey of that file, does not take it to an
earlier app.
"""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_evidence_expect as evidence
from packaged_traveler_windows import LEAVE
import packaged_work_windows as journeys


class Archive(journeys.Desk):
    """This journey's desk: it also types a line number, lets Tab leave a text box, and saves its own kind of report."""
    kind = evidence.KIND

    @staticmethod
    def presses(_rule, step):
        if step["key"] == "ctrl+m":
            return [LEAVE] * step["times"]
        if step["key"] == "type" and step["text"] in tuple("123456789"):
            assert step["times"] == 1, step
            return [[(ord(step["text"]), False), (ord(step["text"]), True)]]  # A digit's virtual key is its own code.
        return journeys.strokes(step)

    def report(self):
        return evidence.report(json.loads(self.kept)) if self.reported else None


def told(desk, end):
    assert desk.reported, "No report was saved."
    return evidence.told(end)


JOURNEYS = {"evidence": (evidence, 7, told, Archive, ("first", "restart", ""))}


def main():
    journeys.main(JOURNEYS)


if __name__ == "__main__":
    main()
