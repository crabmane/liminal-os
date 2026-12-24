"""Install, update, walk, copy out and remove two community rooms in the packaged Windows x64 app with real keys.

The journey is told in packaged_rooms_linux.py. The one file is chosen in Windows' own chooser,
by packaged_chosen_windows.py, which also says what that does not show. The copy and the paste go
through the disposable desktop's own clipboard, which keeps the text as it would for any program.
"""
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_windows as chosen
import packaged_rooms_expect as rooms
import packaged_work_windows as journeys

PASTE = [(0x11, False), (0x56, False), (0x56, True), (0x11, True)]  # Control and V.
WALK = 2  # A step in a room takes the app less than a tenth of a second.


class Rooms(chosen.Chooser):
    """The chooser's desk, which also pastes and waits for the walker."""

    @staticmethod
    def presses(rule, step):
        return [PASTE] * step["times"] if step["key"] == "ctrl+v" else chosen.Chooser.presses(rule, step)

    def send(self, step):
        super().send(step)
        if "walks" in step:
            time.sleep(WALK)


JOURNEYS = {"rooms": (rooms, 7, chosen.told, Rooms, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
