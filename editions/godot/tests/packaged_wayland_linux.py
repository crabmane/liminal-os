"""Copy from the packaged Linux app in a Wayland session, read it as another program would, and paste it into one.

The argument is the packaged app's own executable. Two desktops are made for the run, one after the
other (wayland_session.py): sway with no screen, a folder of its own and one keyboard.

1. With Xwayland, as most Wayland desktops have it. The app is started as shipped and speaks X11,
   which is the engine's own choice; sway must show it as an Xwayland window.
2. Without any X server. The app is first started as shipped: it must find its way to Wayland by
   itself, show its window and end when that is closed. Then it is started with the engine's
   Wayland driver named, and sway must show it as a Wayland window.

On each, the whole of packaged_clipboard.py is run: the same saved profile, the same keys to both
Copy buttons, no text on the clipboard before the last Enter, the reviewed export after it, the
profile file untouched, and a polite end. The clipboard is read by wl-paste, a Wayland client that
is not the app and has no window. Then l3afpad, started as a Wayland program, is given its own
Paste and Save, and the file it writes must hold what was copied.

What this does not show. The keyboard's presses are given to sway, which must say before and after
them that the app's window has the focus; what the app then received is known only by the end. sway
is one Wayland desktop: GNOME's and KDE's were not tried. Drawing is done by the processor. No
person, no real screen, no pointer, no screen reader, no other input method.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

import packaged_clipboard as clipboard
from packaged_clipboard import PROFILE, TITLE, Desk, Trouble, decoded
import paste_elsewhere
import wayland_session as wayland

TEXT = "text/plain;charset=utf-8"
NATIVE = ("--display-driver", "wayland")
SHELLS = {True: "xwayland", False: "xdg_shell"}  # What sway calls a window that speaks X11, and one that speaks Wayland.


class Leaf(paste_elsewhere.Leaf):
    """l3afpad as a Wayland program, in the desk's session."""

    def open(self, path):
        before = os.environ.get("GDK_BACKEND")
        os.environ["GDK_BACKEND"] = "wayland"
        try:
            super().open(path)
        finally:
            os.environ.pop("GDK_BACKEND")
            if before is not None:
                os.environ["GDK_BACKEND"] = before

    def window(self, _path):
        if self.process.poll() is not None:
            raise paste_elsewhere.NotPasted(f"{self.name} ended by itself with {self.process.returncode}.")
        found = self.desk.session.window(self.process.pid, paste_elsewhere.NAME)
        if found and found["shell"] != SHELLS[False]:
            raise paste_elsewhere.NotPasted(f"{self.name} opened as {found['shell']}, not as a Wayland program.")
        return found and found["id"]

    def keys(self, window, what):
        try:
            self.desk.session.attend(window)
            time.sleep(0.3)
            self.desk.session.keyboard.press(self.KEYS[what])
        except wayland.Refused as refused:
            raise paste_elsewhere.NotPasted(str(refused)) from refused


class WaylandDesk(Desk):
    """packaged_clipboard.py's desk, on one session."""

    def __init__(self, session):
        self.session = session
        self.name = "wayland, through Xwayland" if session.xwayland else "wayland"

    def environment(self, home):
        env = dict(os.environ, LIBGL_ALWAYS_SOFTWARE="1")
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        return env

    def command(self, app):
        return super().command(app) if self.session.xwayland else [app, *NATIVE, *super().command(app)[1:]]

    def other(self):
        return Leaf(self)

    def asked(self, do, *given):
        try:
            return do(*given)
        except wayland.Refused as refused:
            raise Trouble(str(refused)) from refused

    def window(self, process):
        found = self.asked(self.session.window, process.pid, TITLE)
        if found and found["shell"] != SHELLS[self.session.xwayland]:
            raise Trouble(f"the app's window is {found['shell']}, not {SHELLS[self.session.xwayland]}.")
        return found and found["id"]

    def attend(self, process, window):
        self.asked(self.session.attend, window)

    def press(self, process, window, step):
        for _ in range(step["times"]):
            if process.poll() is not None:
                raise Trouble("the app ended before the press.")
            self.attend(process, window)
            self.asked(self.session.keyboard.press, step["key"])
            time.sleep(0.12)
        front = self.asked(self.session.focused)
        if not front or front["id"] != window:
            raise Trouble(f"not sent as named. The keyboard left the app's window for {front and front['name']!r}.")
        return f"keyboard then with {front['name']!r}, an {front['shell']} window"

    def ask_to_close(self, process, window):
        self.asked(self.session.tell, f"[con_id={window}] kill")  # sway's word for asking a window to close.

    def paster(self, *words):
        return subprocess.run(["wl-paste", *words], capture_output=True, timeout=30, check=False)

    def empty(self):
        done = subprocess.run(["wl-copy", "--clear"], capture_output=True, text=True, timeout=30, check=False)
        if done.returncode != 0:
            raise Trouble(f"the clipboard could not be emptied: {done.stderr.strip()}")

    def text(self):
        listed = self.paster("--list-types")
        if listed.returncode != 0:
            if b"othing is copied" in listed.stderr:
                return None
            raise Trouble(f"wl-paste could not ask for the clipboard: {listed.stderr.decode(errors='replace').strip()}")
        if TEXT not in listed.stdout.decode().split("\n"):
            raise Trouble(f"the clipboard holds no {TEXT}: {listed.stdout.decode().split()}")
        given = self.paster("--no-newline", "--type", TEXT)
        if given.returncode != 0:
            raise Trouble(f"the clipboard named text and handed none over: {given.stderr.decode(errors='replace').strip()}")
        return decoded(given.stdout)

    def left(self):
        # The session lets go of what was copied when it notices that the program has gone.
        paste_elsewhere.until(lambda: self.text() is None, 5)
        return self.text()

    def state(self, process):
        return f"windows: {[(one['pid'], one['shell'], one['name'], one['focused']) for one in self.asked(self.session.windows)]}"


def by_itself(session, app):
    """The app as shipped where there is no X server: it opens as a Wayland program, keeps its data where told, and ends when closed."""
    assert not os.environ.get("DISPLAY"), "This session has an X server."
    desk = WaylandDesk(session)
    with tempfile.TemporaryDirectory(prefix="liminal-wayland-shipped-", ignore_cleanup_errors=True) as tmp:
        home, log = Path(tmp) / "home", Path(tmp) / "app.log"
        home.mkdir()
        with log.open("wb") as out:
            process = subprocess.Popen([app, "--audio-driver", "Dummy"], env=desk.environment(home), stdout=out, stderr=subprocess.STDOUT)

        def leases():
            return [path for path in home.rglob("owner") if path.parent.name == PROFILE + ".writer"]

        def told():
            return log.read_text(encoding="utf-8", errors="replace")[-3000:]

        try:
            window = paste_elsewhere.until(lambda: process.poll() is not None or (leases() and desk.window(process)), desk.patience)
            assert window and process.poll() is None, f"Started as shipped without an X server, the app showed no window ({process.poll()}).\n{told()}"
            desk.attend(process, window)
            time.sleep(clipboard.SETTLE)
            desk.ask_to_close(process, window)
            code = process.wait(timeout=30)
            assert code == 0 and not leases(), f"The app exited with {code} and left the writer leases {leases()}.\n{told()}"
            assert not list(home.rglob(PROFILE)), "A start that pressed no key wrote a profile."
        finally:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=30)
        # What the engine says when it finds no X server is its own; it is shown to whoever reads the run.
        return [line.strip() for line in told().splitlines() if "ERROR" in line or "WARNING" in line]


def main():
    stopped = wayland.refusal(sys.platform, shutil.which)
    if stopped or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit(stopped or "Give the packaged app's executable.")
    for _, steps in clipboard.routes(clipboard.PLAN):
        for step in steps:
            wayland.split(step["key"])  # A key this run cannot press stops it before the app starts.
    app = str(Path(sys.argv[1]).resolve())
    for xwayland in (True, False):
        with wayland.session(xwayland) as session:
            if not xwayland:
                print("GODOT_PACKAGED_WAYLAND_SHIPPED_OK " + json.dumps({"window": SHELLS[False], "engine_said": by_itself(session, app)}))
            clipboard.main(lambda: WaylandDesk(session))
    print("GODOT_PACKAGED_WAYLAND_OK " + json.dumps({"sessions": list(SHELLS.values())}))


if __name__ == "__main__":
    main()
