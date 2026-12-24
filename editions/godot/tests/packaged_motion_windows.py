"""Show that the packaged Windows x64 app follows Windows' own setting for less motion, with real keys.

The argument is the packaged app's own executable. Windows keeps the setting as "Animation
effects", on or off; it is turned off before the first run and on before the second, through
SystemParametersInfo and for this desktop session only, and put back as it was at the end. Nothing
tells the app: what it heard is known by what the first press on the motion button saves, by the
rule in packaged_motion_expect.py. The third run is opened and closed with no key.

What moves on the screen is not looked at, and a change of the setting while the app is open is
only checked on the source scene, by motion_smoke.gd. The app, its starts, its keys, its closing and
where this may run are packaged_work_windows.py's. The same is not shown for macOS, where another
program may not change that setting.
"""
import ctypes
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_motion_expect as motion
import packaged_work_windows as journeys

GET, SET, TELL = 0x1042, 0x1043, 0x0002  # SPI_GETCLIENTAREAANIMATION, SPI_SETCLIENTAREAANIMATION, SPIF_SENDCHANGE.


def animated(user32=None):
    """Whether Windows animates now."""
    on = ctypes.c_int(-1)
    assert (user32 or ctypes.windll.user32).SystemParametersInfoW(GET, 0, ctypes.byref(on), 0) and on.value in (0, 1), "Windows did not tell its animation setting."
    return bool(on.value)


def animate(on, user32=None):
    """Set it, and see that it is set. The value goes in place of the pointer."""
    assert (user32 or ctypes.windll.user32).SystemParametersInfoW(SET, 0, ctypes.c_void_p(int(on)), TELL), "Windows did not take its animation setting."
    assert animated(user32) == on, "Windows did not keep its animation setting."


class Desk(journeys.Desk):
    """The usual desk, on a desktop whose animation setting is the run's."""

    def start(self):
        part = ("first", "restart")[min(self.starts, 1)]
        animate(not self.rule.ASKED[part])
        super().start()


JOURNEYS = {"motion": (motion, 4, lambda _desk, end: motion.told(end), Desk, ("first", "restart", ""))}


def main():
    if sys.platform != "win32":
        raise SystemExit("Run on a disposable Windows desktop.")
    before = animated()
    try:
        journeys.main(JOURNEYS)
    finally:
        animate(before)


if __name__ == "__main__":
    main()
