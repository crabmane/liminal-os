"""Paste what another program copied into the packaged Windows x64 app with real keys, and save it.

The argument is the packaged app's own executable. The journey, its rule and what it does not show
are told in packaged_pasted_linux.py. Here the other program is Notepad, and in
packaged_journeys_macos.py TextEdit. Both systems keep copied text, so the program is closed again
before the app starts, and the clipboard must still hold the text then. The app, its starts, its
keys, its closing and where this may run are packaged_work_windows.py's.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_clipboard as clipboard
import packaged_pasted_expect as pasted
from packaged_rooms_windows import PASTE
import packaged_work_windows as journeys
import paste_elsewhere


class Reader(journeys.Desk):
    """The work journey's desk, whose clipboard is filled by another program before the first start."""
    program = None

    @staticmethod
    def presses(rule, step):
        return [PASTE] * step["times"] if step["key"] == "ctrl+v" else journeys.Desk.presses(rule, step)

    def start(self):
        if self.program is None:
            self.at = "before the first start"
            elsewhere = self.home.parent / "elsewhere"
            elsewhere.mkdir()
            try:
                with paste_elsewhere.copied(clipboard.DESKS[sys.platform](), elsewhere, pasted.BODY) as program:
                    self.program = program
            except (paste_elsewhere.NotPasted, clipboard.Trouble, OSError, UnicodeDecodeError) as trouble:
                self.need(False, f"{journeys.NOT_SENT}the text could not be copied in another program: {trouble}")
        super().start()


def told(desk, end):
    return {"copied_in": desk.program, **pasted.told(end)}


JOURNEYS = {"pasted": (pasted, pasted.SAVES, told, Reader, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
