"""Type four costs into AFTERHOURS, remove one and save the operations report in the packaged Windows x64 app with real keys.

The argument is the packaged app's own executable. The journey, its rule and what it does not
show are told in packaged_costs_linux.py; the app, its starts, its keys, its closing and where
this may run are packaged_work_windows.py's.
"""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_costs_expect as costs
import packaged_work_windows as journeys

# A digit's virtual key is its own code. These three signs have keys of their own on every layout.
SIGNS = {",": 0xBC, "-": 0xBD, ".": 0xBE}


class Counter(journeys.Desk):
    """This journey's desk: it also types digits and three signs, and has its own text of the report."""
    kind = costs.KIND

    @staticmethod
    def presses(_rule, step):
        if step["key"] != "type":
            return journeys.strokes(step)
        assert len(step["text"]) == step["times"], step
        return [journeys.letter_key(sign) if sign in journeys.LETTERS else [(code, False), (code, True)]
                for sign in step["text"] for code in [SIGNS[sign] if sign in SIGNS else ord(sign)]]

    def report(self):
        return costs.report(json.loads(self.kept)) if self.reported else None


def told(desk, end):
    assert desk.reported, "No report was saved."
    return costs.told(end)


JOURNEYS = {"costs": (costs, 5, told, Counter, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
