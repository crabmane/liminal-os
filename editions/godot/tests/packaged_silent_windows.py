"""Carry the packaged unanswered journey through the packaged Windows x64 app with real keys.

The argument is the packaged app's own executable. The journey, its keys, its rule and what
it does not show are told in packaged_silent_linux.py; the app, its starts, its keys, its
closing and where this may run are packaged_work_windows.py's, and the stand-in's part is
packaged_traveler_windows.py's.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_stand_in import StandIn
import packaged_silent_expect as silent
import packaged_work_windows as journeys
from packaged_traveler_windows import Quarters


class Unanswered(silent.Alone, Quarters):
    """The traveler journey's desk, with no model until the journey starts one. A closed port is refused at
    once elsewhere; here the engine goes on trying until its own limit for a connection, half a minute."""
    silence = 45

    def take(self, number, step):
        self.patience = 60 if "fails" in step else Quarters.patience
        super().take(number, step)


JOURNEYS = {"silent": (silent, 6, lambda desk, end: silent.told(end, desk.model), Unanswered, ("first", "restart", ""))}


def main():
    model = Unanswered.model = StandIn(hold=True)
    model.alone()
    try:
        journeys.main(JOURNEYS)
    finally:
        model.stop()


if __name__ == "__main__":
    main()
