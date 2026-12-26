"""Reach the two Copy buttons of the packaged app with real keys and read the system clipboard.

The argument is the packaged app's own executable: on Linux inside a disposable X11 server
(xvfb-run) with xdotool on the path, on Windows and macOS on a desktop named disposable by
LIMINAL_DISPOSABLE_DESKTOP=1, because real keys go to whichever window is in front. The app is
started as shipped, in a window, with a data folder made for the run; nothing names a script.

A packaged app takes no script, so no test stage can build the saved work the two exports need.
The run starts the app once with nothing saved to learn where it keeps its data (the folder its
writer lease appears in), closes it, and places fixtures/packaged-clipboard-profile.json there as
the saved profile: one CROSSROADS universe with one approved entry, and one ABYSSAL citation of a
saved note. That file is what the app wrote after the clipboard rehearsal's seed stage built it
through the real screens; packaged_clipboard_source_smoke.py pins that.

Then, once per world and each time from a fresh start, the keys of that world's route in
fixtures/packaged-clipboard.json are sent: F6, Tab and Enter alone, through the text box that
shows the reviewed export, to its Copy button, and Enter on it. Before the first key and after
every step short of the last, the clipboard must hold no text. After the last one it must hold
that world's reviewed export: the text is parsed and compared with the export rebuilt from the
same profile file without the app's export code (packaged_clipboard_expect.py), and its letters
outside ASCII must have arrived as themselves. The profile file must stay byte for byte what was
placed, with no half-written file beside it. The window is then asked to close, and the app must
exit by itself and release its writer lease.

The clipboard is read the way another program would read it: on Linux as a second X client that
asks the owner of the CLIPBOARD selection for UTF-8 text, on Windows as CF_UNICODETEXT through
user32, on macOS with pbpaste. Windows and macOS keep the text after the app has gone, so there
the run empties the clipboard before each route, and the text must still be there after the app
has exited. On a bare X server the clipboard lives in the app that owns it and goes with it; the
run reports that and does not require it either way.

Last, the text is pasted into another program, by that program's own keys, and the file it saves
must hold what was copied: paste_elsewhere.py. On Windows and macOS that is after the app has gone.

What this does not show. The keyboard focus and the screen cannot be read from outside a packaged
app: packaged_clipboard_source_smoke.py checks the same routes step by step on the source scene,
and here only the end is checked, by what the clipboard holds. The saved profile is placed on
disk, not typed. On Linux the presses the X server delivered to the app's window are counted, as
in packaged_keys_linux.py; on Windows and macOS a press is only known to have been sent while the
app was in front. Hosted runners only: no person, no screen reader, no paste
into the app itself, no installer and no signature. The same in a Wayland session is
packaged_wayland_linux.py.
"""
import ctypes
import ctypes.util
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile
import time

from packaged_clipboard_expect import PROFILE, WORLDS, check
import paste_elsewhere

FIXTURES = Path(__file__).resolve().parent / "fixtures"
PLAN = json.loads((FIXTURES / "packaged-clipboard.json").read_text(encoding="utf-8"))
SAVED = (FIXTURES / "packaged-clipboard-profile.json").read_bytes()
TITLE = "LIMINAL OS Godot"
SETTLE = 3.0
PAUSE = 0.8


class SelectionEvent(ctypes.Structure):
    _fields_ = [("type", ctypes.c_int), ("serial", ctypes.c_ulong), ("send_event", ctypes.c_int),
                ("display", ctypes.c_void_p), ("requestor", ctypes.c_ulong), ("selection", ctypes.c_ulong),
                ("target", ctypes.c_ulong), ("property", ctypes.c_ulong), ("time", ctypes.c_ulong)]


class Trouble(Exception):
    """A step could not be carried out as named. A fault of the rehearsal or its desktop, not a finding about the app."""


def routes(plan):
    """The packaged routes as [(world, steps)]. ValueError unless each is a walk that ends with one Enter that copies that world."""
    walks = []
    for world in plan["packaged"]:
        steps = plan["routes"].get(world)
        if world not in WORLDS or not steps:
            raise ValueError(f"No packaged route for {world!r}.")
        if any(not step.get("name") or not step.get("key") or not isinstance(step.get("times"), int) or step["times"] < 1 for step in steps):
            raise ValueError(f"A step of the {world} route names no key or no count.")
        *walk, last = steps
        if last != {"name": "copy", "key": "Return", "times": 1, "copies": world} or any("copies" in step for step in walk):
            raise ValueError(f"The {world} route must end with one Enter that copies {world}, and copy nowhere else.")
        walks.append((world, steps))
    if not walks:
        raise ValueError("No packaged route.")
    return walks


def pressable(system, key):
    """ValueError unless the rehearsal on this system has a key for a fixture key name."""
    *held, name = key.split("+")
    if system == "win32":
        import packaged_keys_windows
        packaged_keys_windows.presses(key)
    elif system == "darwin":
        import packaged_keys_macos
        packaged_keys_macos.press(key)
    elif held not in ([], ["shift"]) or not name:
        # On Linux the name is an X keysym name; the X server is asked for its key when the step is sent.
        raise ValueError(f"The Linux rehearsal has no key for {key!r}.")


def refusal(system, environment, arguments):
    """Why this run may not start, or None. Real keys go to whichever window is in front."""
    given = len(arguments) == 1 and Path(arguments[0]).is_file()
    if system == "linux":
        return None if environment.get("DISPLAY") and given else \
            "Run on Linux inside a disposable X11 server and give the packaged app's executable."
    if system in ("win32", "darwin"):
        return None if environment.get("LIMINAL_DISPOSABLE_DESKTOP") == "1" and given else \
            "Run on a disposable desktop: set LIMINAL_DISPOSABLE_DESKTOP=1 and give the packaged app's executable."
    return f"There is no clipboard rehearsal for {system!r}."


def decoded(raw):
    """Clipboard bytes as text; None where there are none. Bytes that are not UTF-8 raise: no letter is guessed."""
    return raw.decode("utf-8") if raw else None


def half_written(names):
    """The names in a data folder that show a save still under way."""
    return sorted(name for name in names if name.endswith(".tmp"))


class Selection:
    """A second X client that asks whoever owns the CLIPBOARD selection for its text, as a paste into another program would."""

    def __init__(self):
        pointer, word, number, text = ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_char_p
        x11 = ctypes.CDLL(ctypes.util.find_library("X11") or "libX11.so.6")
        for name, result, arguments in (
                ("XOpenDisplay", pointer, [text]),
                ("XDefaultRootWindow", word, [pointer]),
                ("XCreateSimpleWindow", word, [pointer, word] + [number] * 2 + [ctypes.c_uint] * 3 + [word] * 2),
                ("XInternAtom", word, [pointer, text, number]),
                ("XGetSelectionOwner", word, [pointer, word]),
                ("XConvertSelection", number, [pointer] + [word] * 5),
                ("XPending", number, [pointer]),
                ("XNextEvent", number, [pointer, pointer]),
                ("XGetWindowProperty", number, [pointer, word, word, ctypes.c_long, ctypes.c_long, number, word]
                 + [ctypes.POINTER(kind) for kind in (word, number, word, word, pointer)]),
                ("XFree", number, [pointer]),
                ("XSync", number, [pointer, number]),
                ("XCloseDisplay", number, [pointer])):
            function = getattr(x11, name)
            function.restype, function.argtypes = result, arguments
            setattr(self, name, function)
        self.display = self.XOpenDisplay(None)
        assert self.display, "The clipboard reader could not open the display."
        self.window = self.XCreateSimpleWindow(self.display, self.XDefaultRootWindow(self.display), 0, 0, 1, 1, 0, 0, 0)
        self.atoms = {name: self.XInternAtom(self.display, name.encode(), 0)
                      for name in ("CLIPBOARD", "UTF8_STRING", "LIMINAL_REHEARSAL")}

    def owner(self):
        """The window that owns the clipboard; 0 when nothing does."""
        self.XSync(self.display, 0)
        return self.XGetSelectionOwner(self.display, self.atoms["CLIPBOARD"])

    def read(self):
        """The bytes the owner hands to another client that asks for UTF-8 text."""
        atoms = self.atoms
        self.XConvertSelection(self.display, atoms["CLIPBOARD"], atoms["UTF8_STRING"], atoms["LIMINAL_REHEARSAL"], self.window, 0)
        self.XSync(self.display, 0)
        event = ctypes.create_string_buffer(192)
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            if not self.XPending(self.display):
                time.sleep(0.02)
                continue
            self.XNextEvent(self.display, event)
            answer = SelectionEvent.from_buffer(event)
            if answer.type != 31:  # SelectionNotify
                continue
            if answer.property != atoms["LIMINAL_REHEARSAL"]:
                raise Trouble("the clipboard's owner refused to hand over UTF-8 text.")
            kind, width, count, left = ctypes.c_ulong(), ctypes.c_int(), ctypes.c_ulong(), ctypes.c_ulong()
            data = ctypes.c_void_p()
            status = self.XGetWindowProperty(self.display, self.window, answer.property, 0, 1 << 24, 1, 0,
                                             *(ctypes.byref(value) for value in (kind, width, count, left, data)))
            if status != 0 or kind.value != atoms["UTF8_STRING"] or width.value != 8 or left.value != 0:
                raise Trouble("the clipboard was not handed over as one piece of UTF-8 text.")
            copied = ctypes.string_at(data, count.value)
            self.XFree(data)
            return copied
        raise Trouble("the clipboard's owner did not answer within five seconds.")

    def close(self):
        self.XCloseDisplay(self.display)


class Desk:
    """What one system gives the rehearsal: a start, real keys, a polite close and a look at the clipboard."""

    keeps = None  # True where the system itself keeps copied text after the app has gone.
    patience = 60

    def environment(self, home):
        raise NotImplementedError

    def command(self, app):
        return [app, "--audio-driver", "Dummy"]

    def beside(self, app):
        return None

    def other(self):
        """The other program that what was copied is pasted into."""
        return paste_elsewhere.EDITORS[self.name](self)

    def read(self, path):
        try:
            return path.read_bytes()
        except FileNotFoundError:
            return None

    def empty(self):
        """Leave no text on the clipboard."""

    def left(self):
        """The text on the clipboard once the app has exited."""
        return self.text()

    def state(self, process):
        return ""

    def finish(self):
        """Let go of what the desk held open."""


class LinuxDesk(Desk):
    name = "linux"

    def __init__(self):
        from packaged_keys_linux import HELD, Listener
        if not shutil.which("xdotool"):
            raise SystemExit("xdotool not found.")
        self.listener, self.held, self.ears = Listener, HELD, None
        # A desktop's window manager has named the close request before any app starts, and the engine only looks
        # the name up. A bare X server has no window manager, so this client names it first and stays to the end.
        self.keeper = Listener(None)
        self.reader = Selection()

    def environment(self, home):
        env = dict(os.environ, LIBGL_ALWAYS_SOFTWARE="1")
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        return env

    def command(self, app):
        return [app, "--display-driver", "x11", "--audio-driver", "Dummy"]

    def tool(self, *args):
        result = subprocess.run(["xdotool", *args], capture_output=True, text=True, timeout=30)
        if result.returncode != 0:
            raise Trouble(f"xdotool {args} failed: {result.stdout}{result.stderr}")
        return result.stdout

    def window(self, process):
        found = subprocess.run(["xdotool", "search", "--onlyvisible", "--pid", str(process.pid), "--name", TITLE],
                               capture_output=True, text=True, timeout=30).stdout.split()
        return found[0] if found else None

    def attend(self, process, window):
        # Nothing on a bare X server gives a new window the keyboard; a window manager would.
        self.tool("windowfocus", "--sync", window)
        self.ears = self.listener(window)

    def press(self, process, window, step):
        *held, name = step["key"].split("+")
        code = self.ears.code(name)
        if not code:
            raise Trouble(f"not sent as named. This keyboard has no key for {name}.")
        # The key by its keycode, so xdotool adds no modifier of its own.
        self.tool("key", "--clearmodifiers", "--delay", "120", *(["+".join([*held, str(code)])] * step["times"]))
        seen = self.ears.read()
        # Shift, Control, Alt and Super at each press must be exactly what the fixture names.
        arrived = sum(1 for pressed, key, state in seen if pressed and key == code and state & self.held == (1 if held else 0))
        if arrived != step["times"]:
            told = " ".join(f"{'+' if pressed else '-'}{key}/{state:#x}" for pressed, key, state in seen) or "none"
            raise Trouble(f"not delivered as named. The X server gave the app's window {arrived} of {step['times']} "
                          f"presses of {step['key']} (keycode {code}). Delivered: {told}")
        return f"keycode {code}, {arrived} delivered to the app's window"

    def ask_to_close(self, process, window):
        listener, self.ears = self.ears, None
        listener.ask_to_close()
        listener.close()

    def text(self):
        return decoded(self.reader.read()) if self.reader.owner() else None

    def left(self):
        # The X server drops a selection when it notices that its owner's connection has closed, a moment after the exit.
        deadline = time.monotonic() + 5
        while self.reader.owner() and time.monotonic() < deadline:
            time.sleep(0.1)
        return self.text()

    def state(self, process):
        return f"the clipboard's owner is window {self.reader.owner():#x}"

    def finish(self):
        self.reader.close()
        self.keeper.close()


class WindowsDesk(Desk):
    name, keeps = "windows", True

    def __init__(self):
        from ctypes import wintypes
        import packaged_keys_windows as keys
        self.keys = keys
        user32, kernel32, handle = keys.user32, keys.kernel32, keys.HANDLE
        self.open_clipboard = keys.bind(user32, "OpenClipboard", wintypes.BOOL, handle)
        self.close_clipboard = keys.bind(user32, "CloseClipboard", wintypes.BOOL)
        self.empty_clipboard = keys.bind(user32, "EmptyClipboard", wintypes.BOOL)
        self.has_format = keys.bind(user32, "IsClipboardFormatAvailable", wintypes.BOOL, wintypes.UINT)
        self.clipboard_data = keys.bind(user32, "GetClipboardData", handle, wintypes.UINT)
        self.lock = keys.bind(kernel32, "GlobalLock", ctypes.c_void_p, handle)
        self.unlock = keys.bind(kernel32, "GlobalUnlock", wintypes.BOOL, handle)

    def environment(self, home):
        # The data folder follows APPDATA on Windows.
        return dict(os.environ, APPDATA=str(home), LOCALAPPDATA=str(home))

    def beside(self, app):
        return str(Path(app).parent)

    def read(self, path):
        # Through a handle that lets the app write, replace or delete the file meanwhile.
        return self.keys.read_shared(path)

    def window(self, process):
        found = [handle for handle, text in self.keys.windows_of(process.pid) if TITLE in text]
        return found[0] if found else None

    def attend(self, process, window):
        keys = self.keys
        for attempt in range(25):
            if keys.GetForegroundWindow() == window:
                return
            if attempt:
                # Windows lets a process take the foreground right after its own key press.
                keys.send([(keys.MODIFIERS["Alt"], False), (keys.MODIFIERS["Alt"], True)])
            keys.SetForegroundWindow(window)
            time.sleep(0.2)
        raise Trouble("not sent as named. The app's window did not take the keyboard.")

    def press(self, process, window, step):
        keys = self.keys
        events = keys.presses(step["key"])
        for _ in range(step["times"]):
            if process.poll() is not None:
                raise Trouble("the app ended before the press.")
            self.attend(process, window)
            if keys.held_now():
                raise Trouble(f"not sent as named. Held on this desktop before the press: {keys.held_now()}.")
            if not keys.send(events):
                raise Trouble("not sent as named. Windows refused the key.")
            time.sleep(0.12)
        front = keys.GetForegroundWindow()
        if front != window:
            raise Trouble(f"not sent as named. The keyboard left the app's window for {keys.window_text(front)!r}.")
        return f"keyboard then with {keys.window_text(front)!r}"

    def ask_to_close(self, process, window):
        if not self.keys.PostMessageW(window, 0x0010, 0, 0):  # WM_CLOSE
            raise Trouble("the close request could not be sent.")

    def opened(self):
        # Only one program has the clipboard open at a time; the app may be the one, for a moment.
        for _ in range(50):
            if self.open_clipboard(None):
                return
            time.sleep(0.1)
        raise Trouble("the clipboard could not be opened: another program kept it open for five seconds.")

    def empty(self):
        self.opened()
        try:
            if not self.empty_clipboard():
                raise Trouble("the clipboard could not be emptied.")
        finally:
            self.close_clipboard()

    def text(self):
        self.opened()
        try:
            if not self.has_format(13):  # CF_UNICODETEXT
                return None
            handle = self.clipboard_data(13)
            pointer = self.lock(handle) if handle else None
            if not pointer:
                raise Trouble("the clipboard named text and handed none over.")
            try:
                return ctypes.wstring_at(pointer) or None
            finally:
                self.unlock(handle)
        finally:
            self.close_clipboard()

    def state(self, process):
        keys = self.keys
        return f"keyboard is with {keys.window_text(keys.GetForegroundWindow())!r}; held: {keys.held_now()}"


class MacDesk(Desk):
    name, keeps, patience = "macos", True, 90

    def __init__(self):
        import packaged_keys_macos as keys
        self.keys = keys
        self.refusals = keys.Refusals()

    def environment(self, home):
        # The data folder follows the home folder on macOS.
        return dict(os.environ, HOME=str(home), CFFIXED_USER_HOME=str(home))

    def window(self, process):
        names, error = self.keys.windows_of(process.pid)
        if self.refusals.last(error):
            raise Trouble(f"the Mac's owner has not allowed osascript to use the keyboard: {error}")
        return process.pid if names and TITLE in names else None

    def attend(self, process, window):
        keys, seen, asked = self.keys, (None, ""), (0, "", "")
        for _ in range(25):
            seen = keys.front()
            if seen[0] == process.pid:
                return
            asked = keys.osascript(f'tell application "System Events" to set frontmost of (first process whose unix id is {process.pid}) to true')
            time.sleep(0.2)
        raise Trouble(f"not sent as named. The app did not come to the front; in front was {seen}. System Events said: {asked[2]!r}")

    def send(self, process, command):
        # One command for System Events, given only while the app is in front.
        keys = self.keys
        for attempt in range(2):
            code, _, error = keys.osascript(*keys.guarded(process.pid, command))
            if code == 0:
                return
            if keys.NOT_FRONT not in error or attempt:
                raise Trouble(f"not sent as named. System Events did not press the key: {error}")
            self.attend(process, None)

    def press(self, process, window, step):
        keys = self.keys
        command = keys.press(step["key"])
        for _ in range(step["times"]):
            if process.poll() is not None:
                raise Trouble("the app ended before the press.")
            down = keys.held_now()
            for _wait in range(10):
                if not down:
                    break
                time.sleep(0.1)
                down = keys.held_now()
            if down:
                raise Trouble(f"not sent as named. Held on this desktop before the press: {down}.")
            self.send(process, command)
            time.sleep(0.12)
        leader = keys.front()
        if leader[0] != process.pid:
            raise Trouble(f"not sent as named. The app was no longer in front: {leader}.")
        return f"as {command!r}; in front then: {leader}"

    def ask_to_close(self, process, window):
        self.send(process, self.keys.QUIT)

    def board(self, tool, given=None, patience=30):
        # pbcopy and pbpaste use the text encoding of the locale. UTF-8 is named here, so no letter depends on the runner's settings.
        done = subprocess.run([f"/usr/bin/{tool}"], input=given, capture_output=True, timeout=patience,
                              env=dict(os.environ, LANG="en_US.UTF-8", LC_ALL="en_US.UTF-8"), check=False)
        if done.returncode != 0:
            raise Trouble(f"{tool} failed: {done.stderr!r}")
        return done.stdout

    def empty(self):
        self.board("pbcopy", b"")

    def text(self):
        return decoded(self.board("pbpaste"))

    def state(self, process):
        keys = self.keys
        return f"in front: {keys.front()}; held: {keys.held_now()}"


DESKS = {"linux": LinuxDesk, "win32": WindowsDesk, "darwin": MacDesk}


def main(make=None):
    """The whole run on this system's own desk, or on another that `make` gives once its caller has checked the desktop."""
    stopped = None if make else refusal(sys.platform, os.environ, sys.argv[1:])
    if stopped:
        raise SystemExit(stopped)
    walks = routes(PLAN)
    for _, steps in walks:
        for step in steps:
            pressable(sys.platform, step["key"])  # A key this run cannot press stops it before the app starts.
    profile = json.loads(SAVED)
    app = str(Path(sys.argv[1]).resolve())
    desk = (make or DESKS[sys.platform])()
    counts = {"keys": 0, "starts": 0}
    sent, started, copied, kept, pasted = [], [], {}, {}, {}

    tmp = tempfile.mkdtemp(prefix="liminal-packaged-clipboard-")
    try:
        home = Path(tmp) / "home"
        home.mkdir()
        env = desk.environment(home)
        log = Path(tmp) / "app.log"

        def listing():
            # macOS itself fills a new home folder; the first hundred names are enough to see where the app wrote.
            return sorted(str(path.relative_to(home)) for path in home.rglob("*"))[:100]

        def logged():
            # A windowed build may keep its output out of the redirected file; its own log then has it.
            text = ""
            for path in [log, *sorted(home.rglob("godot.log"))]:
                try:
                    text += path.read_text(encoding="utf-8", errors="replace")
                except OSError:
                    pass
            return text

        def leases():
            return [path for path in home.rglob("owner") if path.parent.name == PROFILE + ".writer"]

        def fail(message, process=None):
            for line in sent:
                print(f"PACKAGED_CLIPBOARD_SENT {line}")
            sys.stdout.flush()
            try:
                state = desk.state(process)
            except (OSError, AssertionError, Trouble) as error:
                state = f"the desktop could not be asked: {error}"
            running = process is not None and process.poll() is None
            raise AssertionError(f"{message}\nrunning={running}; {state}\n{listing()}\n{logged()[-3000:]}")

        def start():
            out = log.open("ab")
            process = subprocess.Popen(desk.command(app), env=env, cwd=desk.beside(app), stdout=out, stderr=subprocess.STDOUT)
            out.close()
            started.append(process)
            counts["starts"] += 1
            try:
                window, deadline = None, time.monotonic() + desk.patience
                while time.monotonic() < deadline and process.poll() is None:
                    window = desk.window(process)
                    # The lease is under the folder made for this run, so the app is keeping its data there.
                    if window and leases():
                        break
                    window = None
                    time.sleep(0.2)
                if not window:
                    fail("The packaged app showed no window or took no writer lease in the run's folder.", process)
                desk.attend(process, window)
            except Trouble as trouble:
                fail(f"start: {trouble}", process)
            time.sleep(SETTLE)
            return process, window

        def close(process, window):
            # Ask the app to close, as its close button (on macOS, Command+Q) would; it must end by itself.
            try:
                desk.ask_to_close(process, window)
            except Trouble as trouble:
                fail(f"close: {trouble}", process)
            try:
                code = process.wait(timeout=30)
            except subprocess.TimeoutExpired:
                fail("The app did not exit after it was asked to close.", process)
            if code != 0 or leases():
                fail(f"The app exited with {code} and left the writer leases {leases()}.", process)

        def clipboard(process, look):
            try:
                return look()
            except (Trouble, AssertionError, UnicodeDecodeError) as trouble:
                fail(f"The clipboard could not be read: {trouble}", process)

        # Where the app keeps its data: started as shipped, with nothing saved, it takes its writer lease there.
        process, window = start()
        if list(home.rglob(PROFILE)):
            fail("A first start wrote a profile.", process)
        folder = leases()[0].parent.parent
        close(process, window)
        if list(home.rglob(PROFILE)):
            fail("A start that pressed no key wrote a profile.")
        (folder / PROFILE).write_bytes(SAVED)

        def paste(world, text, process=None):
            # Into a new folder each time, so no editor can show or keep what it was given before.
            folder = Path(tempfile.mkdtemp(prefix=f"paste-{world}-", dir=tmp))
            editor = desk.other()
            try:
                got = editor.paste(folder)
            except (paste_elsewhere.NotPasted, Trouble, OSError, UnicodeDecodeError) as trouble:
                fail(f"{world}: the copied text could not be pasted into {editor.name}: {trouble}", process)
            if not paste_elsewhere.same(got, text):
                fail(f"{world}: {editor.name} saved something else than was copied: {got[:2000]!r}", process)
            check(world, got, profile)
            pasted[world] = editor.name

        def placed():
            # The saved profile is what was placed, byte for byte, and no save is under way.
            return desk.read(folder / PROFILE) == SAVED and not half_written(path.name for path in folder.iterdir())

        for world, steps in walks:
            process, window = start()
            if leases()[0].parent.parent != folder or not placed():
                fail(f"{world}: the start did not leave the placed profile as it was.", process)
            clipboard(process, desk.empty)
            before = clipboard(process, desk.text)
            if before is not None:
                fail(f"{world}: the clipboard held text before the first key: {before[:200]!r}", process)
            for step in steps:
                try:
                    note = desk.press(process, window, step)
                except Trouble as trouble:
                    fail(f"{world}, {step['name']}: {trouble}", process)
                counts["keys"] += step["times"]
                sent.append(f"{world}, {step['name']}: {step['times']} x {step['key']}; {note}")
                time.sleep(PAUSE)
                if process.poll() is not None:
                    fail(f"The app ended during {world}, {step['name']}.", process)
                if "copies" not in step:
                    early = clipboard(process, desk.text)
                    if early is not None:
                        fail(f"{world}, {step['name']}: text reached the clipboard before Enter on the Copy button: {early[:200]!r}", process)

            text, deadline = None, time.monotonic() + 15
            while text is None and time.monotonic() < deadline:
                text = clipboard(process, desk.text)
                time.sleep(0.2)
            if text is None:
                fail(f"{world}: the last Enter put no text on the clipboard. The route did not end on the Copy button, or the copy did nothing.", process)
            try:
                check(world, text, profile)
            except (AssertionError, ValueError) as error:
                fail(f"{world}: the clipboard does not hold the reviewed export. {error}\n{text[:2000]!r}", process)
            if not placed():
                fail(f"{world}: the route changed the saved profile.", process)
            if not desk.keeps:
                paste(world, text, process)
            close(process, window)
            if not placed():
                fail(f"{world}: closing changed the saved profile.")
            kept[world] = clipboard(None, desk.left) == text
            if desk.keeps and not kept[world]:
                fail(f"{world}: after the app exited the clipboard no longer held what was copied.")
            copied[world] = len(text)
            if desk.keeps:
                paste(world, text)

        desk.finish()
        text = logged()
        assert "ERROR:" not in text, text[-3000:]
    finally:
        for process in started:
            if process.poll() is None:
                process.kill()
            process.wait(timeout=30)
        # The app has ended. Windows may hold a file a moment longer, so the folder gets a few tries.
        for _ in range(75):
            shutil.rmtree(tmp, ignore_errors=True)
            if not Path(tmp).exists():
                break
            time.sleep(0.2)
    # macOS may still be writing its own files into the new home folder when the run ends; leaving some behind is no fault.
    assert sys.platform == "darwin" or not Path(tmp).exists(), \
        f"The run's folder could not be removed: {sorted(str(path) for path in Path(tmp).rglob('*'))[:20]}"
    print("GODOT_PACKAGED_CLIPBOARD_OK " + json.dumps({"worlds": [world for world, _ in walks], "keys": counts["keys"], "starts": counts["starts"],
                                                       "characters": copied, "kept_after_exit": kept, "pasted_into": pasted, "system": desk.name,
                                                       "processor": platform.machine()}))


if __name__ == "__main__":
    main()
