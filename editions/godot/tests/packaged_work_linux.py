"""Carry saved AFTERHOURS and SOMNIA work through the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-work.json to the focused window. In the first run an offline sample is
queued, approved and run, linked to Research, handed to Engineering, and two made-up days
pass at the SOMNIA outpost. The window is asked to close. A second run acknowledges the
handoff, saves the operations report and lets a third day pass, which it can only do from
what the first run saved. A third run is opened and closed with no key.

After every step the whole saved profile must be what packaged_work_expect.py works out, so a
step may change its own part and nothing else, and a step that saves nothing must leave the
file byte for byte. The report must be one file with exactly the expected text, and no other
file may appear beside the profile. Each start and each close must leave the profile as it was.

The keyboard focus and the screen cannot be read from outside the app:
packaged_work_source_smoke.py checks the same fixture on the source scene, where they can.
How keys are delivered and heard, and how the window is asked to close, is told in
packaged_keys_linux.py, whose listener this extends. Linux x64 and ARM64. No pointer, model,
screen reader, installer or signature is exercised.

When LIMINAL_KEYS_SHOTS names a folder and ImageMagick's import is on the path, a picture of
the screen is kept there after each saving step and at a failure, for a person reading the
run. The test does not look at the pictures.
"""
import ctypes
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

from packaged_keys_linux import HELD, SETTLE, TITLE, Listener
from packaged_work_expect import FIXTURE, PROFILE, after, check_beside, differences

SHOTS = os.environ.get("LIMINAL_KEYS_SHOTS", "")
QUIET = 0.4  # How long a step that saves nothing is watched before the next key.


class Ear(Listener):
    """The listener, on the app's child windows too. While a text field is being edited, the
    engine gives the keyboard to a small window of its own inside the app's window."""

    def __init__(self, window):
        super().__init__(window)
        x, word = self.x, ctypes.c_ulong
        x.XQueryTree.argtypes = [ctypes.c_void_p, word, ctypes.POINTER(word), ctypes.POINTER(word),
                                 ctypes.POINTER(ctypes.POINTER(word)), ctypes.POINTER(ctypes.c_uint)]
        x.XFree.argtypes = [ctypes.c_void_p]
        root, parent, children, count = word(), word(), ctypes.POINTER(word)(), ctypes.c_uint()
        assert x.XQueryTree(self.display, self.window, root, parent, children, count), "The app's windows could not be listed."
        for index in range(count.value):
            x.XSelectInput(self.display, children[index], 3)  # KeyPressMask | KeyReleaseMask
        if children:
            x.XFree(children)
        x.XSync(self.display, 0)


class Packaged:
    """One data folder and the packaged app started on it, one start at a time."""

    def __init__(self, app, folder):
        self.app, self.home, self.log = app, folder / "home", folder / "app.log"
        self.home.mkdir()
        self.env = dict(os.environ, LIBGL_ALWAYS_SOFTWARE="1", TZ="UTC",
                        **{key: str(self.home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        self.process = self.ear = None
        self.shots = self.keys = self.saves = 0
        self.kept = None  # The profile's bytes after the last step; None while there is no file.
        self.reported = False

    def saved(self):
        files = list(self.home.rglob(PROFILE))
        assert len(files) <= 1, files
        return files[0].read_bytes() if files else None

    def leased(self):
        return any(path.parent.name == PROFILE + ".writer" for path in self.home.rglob("owner"))

    def shot(self, name):
        if SHOTS and shutil.which("import"):
            self.shots += 1
            word = "".join(letter if letter.isalnum() else "-" for letter in name.lower())
            subprocess.run(["import", "-window", "root", str(Path(SHOTS) / f"work-{self.shots:02d}-{word}.png")],
                           capture_output=True, timeout=30, check=False)

    def need(self, good, message):
        if not good:
            self.shot("failed")
            log = self.log.read_text(encoding="utf-8", errors="replace")[-3000:]
            raise AssertionError(f"{message}\nrunning={self.process.poll() is None}\n{log}")

    def tool(self, *args):
        result = subprocess.run(["xdotool", *args], capture_output=True, text=True, timeout=60)
        self.need(result.returncode == 0, f"xdotool {args} failed: {result.stdout}{result.stderr}")

    def start(self):
        with self.log.open("ab") as out:
            self.process = subprocess.Popen([self.app, "--display-driver", "x11", "--audio-driver", "Dummy"],
                                            env=self.env, stdout=out, stderr=subprocess.STDOUT)
        window, deadline = "", time.monotonic() + 60
        while not window and time.monotonic() < deadline and self.process.poll() is None:
            time.sleep(0.2)
            found = subprocess.run(["xdotool", "search", "--onlyvisible", "--pid", str(self.process.pid), "--name", TITLE],
                                   capture_output=True, text=True, timeout=30).stdout.split()
            window = found[0] if found and self.leased() else ""
        self.need(window, "The packaged app showed no window or took no writer lease.")
        self.tool("windowfocus", "--sync", window)
        self.ear = Ear(window)
        time.sleep(SETTLE)
        self.need(self.saved() == self.kept, "Starting the app changed the saved profile.")

    def send(self, step):
        """Send the step's keys by keycode, and check that the window was given exactly those."""
        *held, name = step["key"].split("+")
        assert held in ([], ["shift"]) and (name != "type" or len(step["text"]) == step["times"]), step
        codes = [self.ear.code(letter) for letter in (step["text"] if name == "type" else [name] * step["times"])]
        self.ear.read()
        self.tool("key", "--clearmodifiers", "--delay", "60", *("+".join([*held, str(code)]) for code in codes))
        heard = self.ear.read()
        given = [code for pressed, code, state in heard if pressed and code in codes and state & HELD == bool(held)]
        self.need(given == codes, f"{step['name']}: not delivered as named, a fault of the rehearsal and not of the app: {heard}")
        self.keys += len(codes)

    def take(self, step):
        since = time.time()
        self.send(step)
        if "saves" in step:
            deadline = time.monotonic() + 15
            while self.saved() == self.kept and time.monotonic() < deadline:
                time.sleep(0.1)
        time.sleep(QUIET)
        now = self.saved()
        before = None if self.kept is None else json.loads(self.kept)
        if "saves" in step:
            self.need(now != self.kept, f"{step['name']} saved nothing.")
            found = json.loads(now)
            want = after(step["saves"], before, found, since)
            self.need(found == want, f"{step['name']} saved something else: {differences(want, found)}")
            self.kept, self.saves = now, self.saves + 1
            self.shot(step["name"])
        self.need(now == self.kept, f"{step['name']} changed the saved profile: {differences(before or {}, json.loads(now or b'{}'))}")
        self.reported = self.reported or "reports" in step
        check_beside(self.home, self.reported, step["name"])
        self.need(self.process.poll() is None, f"The app ended during {step['name']}.")

    def close(self):
        """Ask the window to close, as its close button would; the app must end by itself."""
        self.ear.ask_to_close()
        self.ear.close()
        try:
            code = self.process.wait(timeout=30)
        except subprocess.TimeoutExpired:
            code = None
        self.need(code == 0, f"The app did not exit cleanly after its window was asked to close: {code}")
        self.need(not self.leased(), "The closed app left its writer lease.")
        self.need(self.saved() == self.kept, "Closing the app changed the saved profile.")

    def run(self, steps):
        try:
            self.start()
            for step in steps:
                self.take(step)
            self.close()
            check_beside(self.home, self.reported, "closing")
        finally:
            if self.process.poll() is None:
                self.process.kill()
                self.process.wait(timeout=30)


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-work-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Packaged(str(Path(sys.argv[1]).resolve()), Path(tmp))
        for steps in (FIXTURE["first"], FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.reported and packaged.saves == sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part]) == 8
    print("GODOT_PACKAGED_WORK_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": 3, "reports": 1}))


if __name__ == "__main__":
    main()
