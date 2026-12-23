"""Put one hired sub-agent under another, hand a task down, fire the lead and save the team report in the packaged Windows x64 app with real keys.

The argument is the packaged app's own executable. The journey, its rule and what it does not
show are told in packaged_teams_linux.py; the app, its starts, its keys, its closing and where
this may run are packaged_work_windows.py's.
"""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_teams_expect as teams
import packaged_work_windows as journeys


class Office(journeys.Desk):
    """This journey's desk, which saves its own kind of report."""
    kind = teams.KIND

    def report(self):
        return teams.report(json.loads(self.kept)) if self.reported else None


def told(desk, end):
    assert desk.reported, "No report was saved."
    return teams.told(end)


JOURNEYS = {"teams": (teams, 12, told, Office, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
