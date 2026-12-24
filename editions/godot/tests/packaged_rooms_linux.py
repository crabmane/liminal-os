"""Install, update, walk, copy out and remove two community rooms in the packaged Linux app with real X11 keys.

Run it as packaged_chosen_linux.py, whose app, portal and steps these are. That the portal is a
stand-in and shows no chooser, and what else is not exercised, is told there.

In the first run the application's two example rooms are installed, the second is updated from a
chosen file to a version that requires the first, and its older version is refused. In the second
run the first room is walked to its door and through it. Its removal is refused. The second is
copied, removed, pasted from the display server's clipboard and installed again, and then both are
removed. The app is both the owner and the reader of that clipboard; clipboard_x11_smoke.py reads
one from outside. A third run is opened and closed with no key.
"""
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_linux as chosen
import packaged_rooms_expect as rooms

WALK = 2  # A step in a room takes the app less than a tenth of a second.


class Rooms(chosen.Chosen):
    """The chosen rehearsal's steps, held to this journey's rule."""
    rule, word = rooms, "rooms"
    after = staticmethod(rooms.after)

    def send(self, step):
        super().send(step)
        if "walks" in step:
            time.sleep(WALK)


if __name__ == "__main__":
    chosen.main(Rooms, 7)
