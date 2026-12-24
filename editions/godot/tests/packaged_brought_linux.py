"""Write an observation and a brief, then take a traveler and a room in from files, in the packaged Linux app with real X11 keys.

Run it as packaged_chosen_linux.py, whose app, portal and steps these are. That the portal is a
stand-in and shows no chooser, and what else is not exercised, is told there.

In the first run two lines are written at SOMNIA's Quiet Stacks and saved, and two in the brief of
AFTERHOURS' Research department. For a crew file one choice is cancelled, a room's file is refused,
and one of the two people in the right file is reviewed and taken in. For a community room the
crew file is refused, and the right file is reviewed, deleted and then approved. In the second run
both texts, the traveler and the room are there, the observation gets another first line, and the
room is entered. A third run is opened and closed with no key. What a page says cannot be seen
from outside; packaged_brought_source_smoke.py reads it.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_brought_expect as brought
import packaged_chosen_linux as chosen


class Brought(chosen.Chosen):
    """The chosen rehearsal's steps, held to this journey's rule."""
    rule, word = brought, "brought"
    after = staticmethod(brought.after)


if __name__ == "__main__":
    chosen.main(Brought, 5)
