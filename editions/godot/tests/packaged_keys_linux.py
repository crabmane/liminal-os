"""Drive the packaged Linux app with real X11 keys and watch what it saves.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-keys.json to the focused window: F6, Shift+Tab, Enter, Enter, Tab and
Enter to choose a fixed light, Tab and Enter to turn the strong keyboard focus on. Up to the
first choice the app must have written no profile; after each choice the profile file on
disk must hold exactly that choice. The window is then asked to close, the app must exit by
itself and release its writer lease, and a second start on the same folder must leave the
profile byte for byte until the keys choose another light.

The keyboard focus cannot be read from outside the app. packaged_keys_source_smoke.py checks
the same fixture on the source scene, where it can. The wait before the first key is a fixed
pause after the window and the writer lease appear; nothing here reads the screen. Linux x64
and ARM64, each on its own hosted runner. No pointer, screen reader, installer or signature is
exercised.

When LIMINAL_KEYS_SHOTS names a folder and ImageMagick's import is on the path, a picture of
the screen is kept there after each start and each step, for a person reading the run. The
test does not look at the pictures. When a step fails and convert is on the path too, the
last pictures are printed small, as base64 lines marked PACKAGED_KEYS_PICTURE, so they can be
read from the job log alone.

The run also listens on the app's window as a second X client and counts the key presses the X
server delivers there, with the modifiers held at each press. A step whose presses did not all
arrive exactly as the fixture names them fails as "not delivered as named", which is a fault of
the rehearsal and not of the app. When a step fails, the delivered keys of every step are
printed as PACKAGED_KEYS_DELIVERED lines: + is a press, - a release, then keycode/modifiers.

The window is asked to close with the WM_DELETE_WINDOW message a window manager sends for the
close button. The engine only answers that message when the X server already knew its name as
the app started, which a window manager sees to on a desktop. This server has none, so the
run names it before the first start and stays connected to the end.

Each key is given to xdotool by its keycode, not its name. Given the name F6, the hosted
runner's xdotool held Alt while it pressed F6 (the listener showed keycode 64, then keycode 72
with modifier 0x8), and the app rightly did not take Alt+F6 for its F6 shortcut.
"""
import base64
import ctypes
import ctypes.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-keys.json").read_text(encoding="utf-8"))
PROFILE = "colony-v1.json"
TITLE = "LIMINAL OS Godot"
SHOTS = os.environ.get("LIMINAL_KEYS_SHOTS", "")
SETTLE = 3.0
HELD = 0x4D  # ShiftMask | ControlMask | Mod1Mask (Alt) | Mod4Mask (Super)


class KeyEvent(ctypes.Structure):
    _fields_ = [("type", ctypes.c_int), ("serial", ctypes.c_ulong), ("send_event", ctypes.c_int), ("display", ctypes.c_void_p),
                ("window", ctypes.c_ulong), ("root", ctypes.c_ulong), ("subwindow", ctypes.c_ulong), ("time", ctypes.c_ulong),
                ("x", ctypes.c_int), ("y", ctypes.c_int), ("x_root", ctypes.c_int), ("y_root", ctypes.c_int),
                ("state", ctypes.c_uint), ("keycode", ctypes.c_uint), ("same_screen", ctypes.c_int)]


class ClientMessage(ctypes.Structure):
    _fields_ = [("type", ctypes.c_int), ("serial", ctypes.c_ulong), ("send_event", ctypes.c_int), ("display", ctypes.c_void_p),
                ("window", ctypes.c_ulong), ("message_type", ctypes.c_ulong), ("format", ctypes.c_int), ("data", ctypes.c_long * 5)]


class AnyEvent(ctypes.Union):
    _fields_ = [("type", ctypes.c_int), ("key", KeyEvent), ("client", ClientMessage), ("pad", ctypes.c_long * 24)]


class Listener:
    """A second X client that selects key events on the app's window, and at the end sends the
    window the close request its close button would send. It does nothing else to the app."""

    def __init__(self, window):
        x = ctypes.CDLL(ctypes.util.find_library("X11") or "libX11.so.6")
        x.XOpenDisplay.restype = ctypes.c_void_p
        x.XOpenDisplay.argtypes = [ctypes.c_char_p]
        x.XSelectInput.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_long]
        x.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]
        x.XPending.argtypes = [ctypes.c_void_p]
        x.XNextEvent.argtypes = [ctypes.c_void_p, ctypes.POINTER(AnyEvent)]
        x.XStringToKeysym.restype = ctypes.c_ulong
        x.XStringToKeysym.argtypes = [ctypes.c_char_p]
        x.XKeysymToKeycode.restype = ctypes.c_ubyte
        x.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
        x.XCloseDisplay.argtypes = [ctypes.c_void_p]
        x.XInternAtom.restype = ctypes.c_ulong
        x.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
        x.XSendEvent.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_long, ctypes.POINTER(AnyEvent)]
        self.x = x
        self.window = int(window) if window else 0
        self.display = x.XOpenDisplay(None)
        assert self.display, "The key listener could not open the display."
        # Naming these makes them known to the X server for as long as a client stays connected.
        self.protocols = x.XInternAtom(self.display, b"WM_PROTOCOLS", 0)
        self.delete = x.XInternAtom(self.display, b"WM_DELETE_WINDOW", 0)
        if self.window:
            x.XSelectInput(self.display, self.window, 3)  # KeyPressMask | KeyReleaseMask
        x.XSync(self.display, 0)

    def code(self, name):
        return int(self.x.XKeysymToKeycode(self.display, self.x.XStringToKeysym(name.encode("ascii"))))

    def read(self):
        # Every key event delivered to the window since the last read: (pressed, keycode, modifier state).
        self.x.XSync(self.display, 0)
        seen = []
        event = AnyEvent()
        while self.x.XPending(self.display) > 0:
            self.x.XNextEvent(self.display, ctypes.byref(event))
            if event.type in (2, 3):  # KeyPress, KeyRelease
                seen.append((event.type == 2, int(event.key.keycode), int(event.key.state)))
        return seen

    def ask_to_close(self):
        # WM_DELETE_WINDOW, as a window manager sends it when the close button is pressed.
        event = AnyEvent()
        event.client.type = 33  # ClientMessage
        event.client.window = self.window
        event.client.message_type = self.protocols
        event.client.format = 32
        event.client.data[0] = self.delete
        assert self.x.XSendEvent(self.display, self.window, 0, 0, ctypes.byref(event)) != 0, "The close request could not be sent."
        self.x.XSync(self.display, 0)

    def close(self):
        if self.display:
            self.x.XCloseDisplay(self.display)
            self.display = None


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    app = str(Path(sys.argv[1]).resolve())
    counts = {"keys": 0, "saves": 0, "shots": 0}
    delivered = []
    ears = {}

    def shot(name):
        if not SHOTS or not shutil.which("import"):
            return
        counts["shots"] += 1
        word = "".join(letter if letter.isalnum() else "-" for letter in name.lower())
        subprocess.run(["import", "-window", "root", str(Path(SHOTS) / f"{counts['shots']:02d}-{word}.png")],
                       capture_output=True, timeout=30, check=False)

    with tempfile.TemporaryDirectory(prefix="liminal-packaged-keys-") as tmp:
        home = Path(tmp) / "home"
        home.mkdir()
        env = dict(os.environ, LIBGL_ALWAYS_SOFTWARE="1")
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        log = Path(tmp) / "app.log"

        def listing():
            return sorted(str(path.relative_to(home)) for path in home.rglob("*"))

        def pictures():
            # The last pictures, small and in few colors, as text in the log.
            if not SHOTS or not shutil.which("convert"):
                return
            for picture in sorted(Path(SHOTS).glob("*.png"))[-9:]:
                small = Path(tmp) / ("small-" + picture.name)
                made = subprocess.run(["convert", str(picture), "-resize", "800x500", "-colors", "24", "-strip", "png8:" + str(small)],
                                      capture_output=True, timeout=60, check=False)
                if made.returncode != 0 or not small.is_file():
                    print(f"PACKAGED_KEYS_PICTURE {picture.name} unavailable")
                    continue
                text = base64.b64encode(small.read_bytes()).decode("ascii")
                for index in range(0, len(text), 3000):
                    print(f"PACKAGED_KEYS_PICTURE {picture.name} {index // 3000:04d} {text[index:index + 3000]}")
            sys.stdout.flush()

        def tool(*args):
            result = subprocess.run(["xdotool", *args], capture_output=True, text=True, timeout=30)
            assert result.returncode == 0, f"xdotool {args} failed: {result.stdout}{result.stderr}"
            return result.stdout

        def profile_bytes():
            files = list(home.rglob(PROFILE))
            assert len(files) <= 1, files
            return files[0].read_bytes() if files else None

        def watched(raw):
            if raw is None:
                return None
            whole = json.loads(raw.decode("utf-8"))
            return {field: whole.get(field) for field in FIXTURE["watched"]}

        def leases():
            return [path for path in home.rglob("owner") if path.parent.name == PROFILE + ".writer"]

        def told(seen):
            return " ".join(f"{'+' if pressed else '-'}{code}/{state:#x}" for pressed, code, state in seen) or "none"

        def fail(message, process):
            text = log.read_text(encoding="utf-8", errors="replace") if log.exists() else ""
            shot("failed")
            for name, seen in delivered:
                print(f"PACKAGED_KEYS_DELIVERED {name}: {told(seen)}")
            pictures()
            raise AssertionError(f"{message}\nrunning={process.poll() is None}\n{listing()}\n{text[-3000:]}")

        def start():
            out = log.open("ab")
            process = subprocess.Popen([app, "--display-driver", "x11", "--audio-driver", "Dummy"], env=env, stdout=out, stderr=subprocess.STDOUT)
            out.close()
            window = ""
            deadline = time.monotonic() + 60
            while time.monotonic() < deadline and process.poll() is None:
                found = subprocess.run(["xdotool", "search", "--onlyvisible", "--pid", str(process.pid), "--name", TITLE],
                                       capture_output=True, text=True, timeout=30).stdout.split()
                if found and leases():
                    window = found[0]
                    break
                time.sleep(0.2)
            if not window:
                fail("The packaged app showed no window or took no writer lease.", process)
            tool("windowfocus", "--sync", window)
            ears["now"] = Listener(window)
            time.sleep(SETTLE)
            shot("started")
            return process, window

        def journey(process, steps, before):
            for step in steps:
                # The key by its keycode, so xdotool adds no modifier of its own; shift+Tab keeps its shift.
                *held, name = step["key"].split("+")
                assert held in ([], ["shift"]), step["key"]
                code = ears["now"].code(name)
                tool("key", "--clearmodifiers", "--delay", "120", *(["+".join([*held, str(code)])] * step["times"]))
                counts["keys"] += step["times"]
                seen = ears["now"].read()
                delivered.append((step["name"], seen))
                # Shift, Control, Alt and Super at the press must be exactly what the fixture names.
                arrived = sum(1 for pressed, key, state in seen if pressed and key == code and state & HELD == (1 if held else 0))
                if arrived != step["times"]:
                    fail(f"{step['name']}: not delivered as named. The X server gave the app's window {arrived} of {step['times']} presses of {step['key']} (keycode {code}); see PACKAGED_KEYS_DELIVERED.", process)
                want = step["saved"]
                if want == watched(before):
                    # Nothing may be saved by this step: the file stays as it was, or stays absent.
                    time.sleep(0.8)
                    if profile_bytes() != before:
                        fail(f"{step['name']} changed the saved profile: {watched(profile_bytes())}", process)
                else:
                    deadline = time.monotonic() + 15
                    while time.monotonic() < deadline and watched(profile_bytes()) != want:
                        time.sleep(0.2)
                    if watched(profile_bytes()) != want:
                        fail(f"{step['name']} did not save {want}: found {watched(profile_bytes())}", process)
                    before = profile_bytes()
                    counts["saves"] += 1
                if process.poll() is not None:
                    fail(f"The app ended during {step['name']}.", process)
                if "window" in step:
                    title = tool("getwindowname", str(ears["now"].window)).strip()
                    if title != step["window"]:
                        fail(f"{step['name']}: expected window {step['window']!r}, found {title!r}.", process)
                    print(f"PACKAGED_KEYS_WINDOW_OK: {title}; profile unchanged")
                shot(step["name"])
            return before

        def close(process, window):
            # Ask the window to close, as its close button would; the app must end by itself.
            listener = ears.pop("now")
            listener.ask_to_close()
            listener.close()
            try:
                code = process.wait(timeout=30)
            except subprocess.TimeoutExpired:
                process.kill()
                fail("The app did not exit after its window was asked to close.", process)
            assert code == 0 and not leases(), f"exit {code}, leases {leases()}, {listing()}"

        # A desktop's window manager has named the close request before any app starts, and the
        # engine only looks the name up: it does not make it. A bare X server has no window
        # manager, so this client names it first and stays connected until the run ends.
        ears["desk"] = Listener(None)
        process, window = start()
        try:
            assert profile_bytes() is None, f"A first start wrote a profile: {listing()}"
            kept = journey(process, FIXTURE["first"], None)
            close(process, window)
        finally:
            if process.poll() is None:
                process.kill()
        assert profile_bytes() == kept and watched(kept) == FIXTURE["first"][-1]["saved"]

        process, window = start()
        try:
            assert profile_bytes() == kept, "A second start changed the saved profile before any key."
            last = journey(process, FIXTURE["restart"], kept)
            close(process, window)
        finally:
            if process.poll() is None:
                process.kill()
        assert profile_bytes() == last and watched(last) == FIXTURE["restart"][-1]["saved"]
        ears.pop("desk").close()
        text = log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, text[-3000:]
    print("GODOT_PACKAGED_KEYS_OK " + json.dumps({"keys": counts["keys"], "saves": counts["saves"], "starts": 2, **FIXTURE["restart"][-1]["saved"]}))


if __name__ == "__main__":
    main()
