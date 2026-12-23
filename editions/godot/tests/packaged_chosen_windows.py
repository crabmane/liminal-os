"""Choose files for DEAD SIGNAL and ABYSSAL in the packaged Windows x64 app, in Windows' own file chooser with real keys.

The argument is the packaged app's own executable. The journey, its files, its rule and what it
does not show are told in packaged_chosen_linux.py; the app, its starts, its keys, its closing
and where this may run are packaged_work_windows.py's. Here nothing stands in for the chooser:
the app opens the one that Windows gives every program, and this rehearsal waits until that
window of the app's own process has the keyboard. A choice is the file's whole path typed into
the name box the chooser starts in, then Return; a cancel is Escape. After either the chooser
must be gone and the app's main window must have the keyboard again.

A path has capitals, digits and signs, so each character's key is asked of the desktop's own
keyboard layout. The chooser belongs to Windows and may remember the choice in the disposable
desktop's own lists, as it does for any program; that is not read here.
"""
import ctypes
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_expect as chosen
import packaged_keys_windows as base
from packaged_traveler_windows import LEAVE
import packaged_work_windows as journeys

DIALOG = "#32770"  # The class of every Windows dialog window.
SHIFT = 0x10


def class_of(window):
    text = ctypes.create_unicode_buffer(64)
    base.user32.GetClassNameW(ctypes.c_void_p(window), text, 64)
    return text.value


def layout(character):
    """The key that types this character on the desktop's layout: its code, and which of Shift (1), Control (2) and Alt (4) it needs."""
    found = base.user32.VkKeyScanW(ctypes.c_wchar(character)) & 0xFFFF
    return found & 0xFF, found >> 8


def typed(text, key=layout):
    """The presses that type a path, each with Shift held where its character needs it."""
    sent = []
    for character in text:
        code, holds = key(character)
        if code == 0xFF or holds not in (0, 1):
            raise ValueError(f"No plain key types {character!r} on this desktop's keyboard layout.")
        sent.append([(SHIFT, False), (code, False), (code, True), (SHIFT, True)] if holds else [(code, False), (code, True)])
    return sent


class Chooser(journeys.Desk):
    """This journey's desk: it also lets Tab leave a text box, and works the chooser that a step asks for."""
    showing = 30  # How long Windows may take to show a chooser, the first one above all.
    closed = 15  # How long it may take to close one.
    again = 4  # How long a folder's chooser may take to close before it gets the next press.

    def __init__(self, app, folder, word, rule, desktop):
        super().__init__(app, folder, word, rule, desktop)
        self.files, self.chooser = rule.put(folder / "files"), None
        self.chosen = self.cancelled = 0

    @staticmethod
    def presses(_rule, step):
        if step["key"] in ("choose", "cancel"):
            return []  # Those keys go to the chooser.
        return [LEAVE] * step["times"] if step["key"] == "ctrl+m" else journeys.strokes(step)

    def until(self, seconds, done):
        deadline = time.monotonic() + seconds
        while not (found := done()) and self.process.poll() is None and time.monotonic() < deadline:
            time.sleep(0.1)
        return found

    def kept_keyboard(self):
        return self.until(self.showing, super().kept_keyboard)  # While a chooser opens, no window may have it.

    def dialog(self):
        """The dialog window of the app's own that has the keyboard, or None."""
        front = base.GetForegroundWindow()
        return front if front and self.desktop.with_app(self.process) and class_of(front) == DIALOG else None

    def hand(self, presses):
        """Send these presses to the chooser, which must have the keyboard at each of them."""
        for events in presses:
            self.need(self.dialog() == self.chooser, journeys.NOT_SENT + "the chooser lost the keyboard.")
            held = self.desktop.held()
            self.need(not held, journeys.NOT_SENT + f"held on this desktop before the press: {held}.")
            self.need(self.desktop.press(events), journeys.NOT_SENT + "Windows refused the key.")
            self.keys += 1
            time.sleep(0.05)

    def answer(self, path, name):
        """Give the chooser this path, or send it away where there is none."""
        self.hand(typed(path) if path else [])
        time.sleep(0.5)  # The name box offers completions while a path is typed.
        self.shot(name)
        self.hand([base.presses("Return" if path else "Escape")])
        if path and Path(path).is_dir():
            self.into_folder()

    def gone(self):
        return not base.user32.IsWindow(ctypes.c_void_p(self.chooser))

    def into_folder(self):
        """Windows' chooser for a folder first goes to the folder whose path was typed, and gives it to the
        app on a second Return, or on its own button, which is a Tab further. Only a chooser that is still
        open and still has the keyboard gets another press."""
        for presses in (["Return"], ["Tab", "space"]):
            if self.until(self.again, self.gone):
                return
            self.hand([base.presses(key) for key in presses])

    def back(self):
        """The app takes the keyboard back by itself; if it does not, a person would click it."""
        main = lambda: base.GetForegroundWindow() == self.window
        if not self.until(3, main):
            self.need(self.until(self.closed, lambda: main() or self.desktop.bring(self.window, True)), "The app's main window did not get the keyboard back.")

    def send(self, step):
        self.need((self.chooser is not None) == (step["key"] in ("choose", "cancel")), "A chooser is open where none was asked for, or the other way round.")
        if self.chooser is None:
            super().send(step)
        else:
            path = str(self.files / step["file"]) if step["key"] == "choose" else None
            self.answer(path, step["name"])
            self.need(self.until(self.closed, self.gone), "The chooser did not close.")
            self.chooser = None
            self.back()
            time.sleep(1)  # What the app does with the answer cannot be seen from outside.
            self.chosen += path is not None
            self.cancelled += path is None
            self.sent.append(f"run {self.starts}, {step['name']}: {path or 'Escape'}")
        if "asks" in step:
            self.chooser = self.until(self.showing, self.dialog)
            self.need(self.chooser, "The system showed no file chooser of the app's.")
            time.sleep(1)  # The chooser fills itself and settles on its name box.
        self.rule.remove(self.files, step)


def told(desk, end):
    line = desk.rule.told(end)
    assert (desk.chosen, desk.cancelled) == (line["chosen"], line["cancelled"]) and not chosen.left(desk.files), (desk.chosen, desk.cancelled, chosen.left(desk.files))
    return line


JOURNEYS = {"chosen": (chosen, 2, told, Chooser, ("first", "restart", ""))}


def main():
    journeys.main(JOURNEYS)


if __name__ == "__main__":
    main()
