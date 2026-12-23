"""Make the tour of the saved work in the packaged Linux app with real X11 keys, by ear alone.

The argument is the packaged app's own executable. Run inside a disposable X11 server and a
private message bus (xvfb-run, dbus-run-session) with xdotool on the path. The app is started
once with no key, so that it makes its own data folder, and closed. The profile of
fixtures/saved-work.json is put there, and the app is started again beside an accessibility
desktop, which is this check (tests/screen_reader_bus.py).

Each page of the fixture's tour is then reached as somebody who cannot see the screen would reach
it: F6 for the World Directory, Tab until the app says that the wanted button has the keyboard,
and Enter. Nothing counts the presses beforehand and nothing looks at the screen. On the page the
app must tell what saved_work_told.py names from the profile, and a changed title must have been
asked to be spoken. The window is then asked to close. The saved profile must be the same byte
for byte after every page and after closing, and no other file may appear beside it.

It does not run a screen reader, so it says nothing about how any of them pronounces, orders or
interrupts this, nor whether a blind person finds it usable. Linux x64 and ARM64. No pointer,
model, installer or signature is exercised.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
from packaged_keys_linux import Listener
from packaged_work_linux import Packaged
from packaged_work_expect import PROFILE
from saved_work_told import FIXTURE, HOME, faults, plain
from screen_reader_bus import Desktop, Gone

REACH = 150  # Presses of Tab after which a button counts as out of reach. No page has as many stops.
TOLD = 3.0  # How long the app may take to pass a page on.


class Told(Packaged):
    """The packaged app beside an accessibility desktop that must be listened to all the while."""
    word = "told"

    def __init__(self, app, folder):
        super().__init__(app, folder)
        self.desktop = Desktop()
        self.desktop.follow()
        self.pause = self.desktop.listen

    def start(self):
        self.desktop.apps.clear()
        super().start()
        self.need(len(self.desktop.apps) == 1, f"{len(self.desktop.apps)} applications offered themselves to the accessibility desktop.")

    def press(self, key):
        self.send({"key": key, "times": 1})

    def stands(self):
        """What the app says holds the keyboard, or None."""
        try:
            return self.desktop.one(*self.desktop.focus) if self.desktop.focus else None
        except Gone:
            return None

    def move(self, key):
        """Press a key that moves the keyboard on, and wait until the app says where it went."""
        self.desktop.focus = None
        self.press(key)
        until = time.monotonic() + 1
        while self.desktop.focus is None and time.monotonic() < until:
            self.desktop.listen(.02)

    def reach(self, caption):
        met = []
        while not (here := self.stands()) or here["name"] != caption:
            met.append(here["name"] if here else "nothing")
            self.need(len(met) <= REACH, f"Tab never came to '{caption}'. It met: {met}")
            if here and here["lines"]:
                self.press("ctrl+m")  # Otherwise a text box of several lines keeps Tab.
            self.move("Tab")

    def visit(self, stop):
        self.at = f"run {self.starts}, page '{stop['screen']}'"
        self.move("F6")
        self.desktop.listen(.2)
        self.desktop.spoken.clear()
        for caption in stop["press"]:
            self.reach(caption)
            self.move("Return") if caption != stop["press"][-1] else self.press("Return")
        until = time.monotonic() + TOLD
        while (wrong := faults(stop, rows := self.desktop.tree())) and time.monotonic() < until:
            self.desktop.listen(.05)
        if stop["title"] != HOME and stop["title"] not in self.desktop.spoken:
            wrong.append(f"the title was not asked to be spoken; heard {self.desktop.spoken}")
        self.need(self.saved() == self.kept, "Looking changed the saved profile.")
        self.beside("after the page")
        self.alive()
        if wrong:
            wrong.append(f"told there: {[plain(row['name']) for row in rows if row['name']]}")
        return len(rows), [f"{stop['screen']}: {what}" for what in wrong]

    def tour(self):
        told, wrong = 0, []
        try:
            self.start()
            for stop in FIXTURE["tour"]:
                count, found = self.visit(stop)
                told, wrong = told + count, wrong + found
            self.close()
            self.beside("after closing")
        finally:
            if self.process.poll() is None:
                self.process.kill()
                self.process.wait(timeout=30)
        assert not wrong, "\n".join(wrong)
        return told


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool") or not os.environ.get("DBUS_SESSION_BUS_ADDRESS"):
        raise SystemExit("xdotool and a private message bus (dbus-run-session) are needed.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-told-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Told(str(Path(sys.argv[1]).resolve()), Path(tmp))
        packaged.run([])
        base, = (path for path in packaged.home.rglob("app_userdata") if path.is_dir())
        folder, = base.iterdir()
        packaged.kept = json.dumps(FIXTURE["profile"], ensure_ascii=False).encode()
        (folder / PROFILE).write_bytes(packaged.kept)
        told = packaged.tour()
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
    print("GODOT_PACKAGED_TOLD_OK " + json.dumps({"pages": len(FIXTURE["tour"]), "told": told, "keys": packaged.keys, "starts": packaged.starts}))


if __name__ == "__main__":
    main()
