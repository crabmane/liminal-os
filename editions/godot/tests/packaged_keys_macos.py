"""Drive the packaged macOS app with real keys and watch what it saves.

The argument is the packaged app's own executable, inside its .app folder. Run only on a
disposable macOS desktop, with LIMINAL_DISPOSABLE_DESKTOP=1: the keys are real, and macOS gives
them to whichever app is in front. The app is started as shipped, in a window, with a home
folder made for the run; nothing names a script. The keys are those of
fixtures/packaged-keys.json, the list packaged_keys_linux.py presses on Linux: up to the first
choice the app must have written no profile; after each choice the profile file on disk must
hold exactly that choice. The app is then asked to quit, it must exit by itself and release its
writer lease, and a second start on the same folder must leave the profile byte for byte until
the keys choose another light.

The fixture names keys as xdotool does. Here each name is one macOS key code, pressed by System
Events through osascript, with Shift held around it where the fixture says shift+. The script
that presses a key first checks, in the same breath, that the app is the frontmost process, so
a key is never pressed into another app. Before every press Shift, Control, Option and Command
must all be up; after a step's presses the app must still be in front. A step that cannot meet
that fails as "not sent as named", which is a fault of the rehearsal and not of the app. Unlike
the Linux run, nothing here listens on the app's window: that the app received a key is shown
only by what it then saved.

macOS lets System Events press keys only for a program the Mac's owner has allowed under
Accessibility. This run asks for nothing and changes no setting: where osascript is not
allowed, the first step fails and says so.

The app is asked to quit with Command+Q, the key a person presses. The engine answers it with
the same close request the window's close button leads to.

The keyboard focus cannot be read from outside the app. packaged_keys_source_smoke.py checks
the same fixture on the source scene, where it can. The wait before the first key is a fixed
pause after the window and the writer lease appear; nothing here reads the screen. The
processor is the one the Mac has; the run prints it. No pointer, screen reader, installer,
notarization or Gatekeeper prompt is exercised.

When LIMINAL_KEYS_SHOTS names a folder, a picture of the screen is kept there after each
start and each step, for a person reading the run. The test does not look at the pictures.
When a step fails, one picture of the screen at that moment is printed small, as base64
lines marked PACKAGED_KEYS_PICTURE, so it can be read from the job log alone, and the keys
sent in every step are printed as PACKAGED_KEYS_SENT lines.
"""
import base64
import ctypes
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import tempfile
import time

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-keys.json").read_text(encoding="utf-8"))
PROFILE = "colony-v1.json"
TITLE = "LIMINAL OS Godot"
SHOTS = os.environ.get("LIMINAL_KEYS_SHOTS", "")
SETTLE = 3.0
# The fixture's key names (xdotool's) as macOS key codes, which name a place on the keyboard.
KEYS = {"F6": 97, "Tab": 48, "Return": 36, "Escape": 53, "space": 49,
        "Left": 123, "Right": 124, "Down": 125, "Up": 126}
HOLDS = {"shift": "shift down"}
QUIT = "key code 12 using {command down}"  # Command+Q; 12 is the Q key.
# The modifier bits of the session's keyboard state.
MODIFIERS = {"Shift": 0x20000, "Control": 0x40000, "Option": 0x80000, "Command": 0x100000}
NOT_FRONT = "LIMINAL_NOT_FRONT"


def press(name):
    """One press of a fixture key, as the System Events command that presses it."""
    *held, key = name.split("+")
    if key not in KEYS or any(word not in HOLDS for word in held):
        raise ValueError(f"The macOS rehearsal has no key for {name!r}.")
    return f"key code {KEYS[key]}" + (" using {" + ", ".join(HOLDS[word] for word in held) + "}" if held else "")


def guarded(pid, command):
    """AppleScript lines that give System Events one command only while this process is frontmost."""
    return ['tell application "System Events"',
            f'if (unix id of first process whose frontmost is true) is not {int(pid)} then error "{NOT_FRONT}"',
            command,
            "end tell"]


def held(flags):
    """The names of the modifier keys that are down in a keyboard state."""
    return [name for name, bit in MODIFIERS.items() if flags & bit]


def refusal(system, switch, arguments):
    """Why this run may not start, or None. Real keys go to whichever app is in front, so the desktop must be named disposable."""
    if system != "darwin" or switch != "1" or len(arguments) != 1 or not Path(arguments[0]).is_file():
        return "Run on a disposable macOS desktop: set LIMINAL_DISPOSABLE_DESKTOP=1 and give the packaged app's executable."
    return None


def osascript(*lines, patience=30):
    """Run AppleScript lines. Returns (exit code, what it printed, what it complained of)."""
    command = ["/usr/bin/osascript"]
    for line in lines:
        command += ["-e", line]
    try:
        result = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=patience)
    except subprocess.TimeoutExpired:
        return 124, "", f"osascript gave no answer in {patience} seconds."
    return result.returncode, result.stdout.strip(), result.stderr.strip()


def front(patience=30):
    """The frontmost process as (process id, name); (None, why) where it cannot be read."""
    code, out, error = osascript('tell application "System Events"',
                                 "set frontProcess to first process whose frontmost is true",
                                 'return ((unix id of frontProcess) as text) & " " & (name of frontProcess)',
                                 "end tell", patience=patience)
    number, _, name = out.partition(" ")
    return (int(number), name) if code == 0 and number.isdigit() else (None, error or out)


def windows_of(pid, patience=30):
    """The names of one process's windows as System Events gives them; (None, why) where it cannot."""
    code, out, error = osascript(f'tell application "System Events" to get name of every window of (first process whose unix id is {int(pid)})', patience=patience)
    return (out, "") if code == 0 else (None, error)


class Refusals:
    """Tells a Mac that does not allow osascript from one that refused an ask in passing.

    System Events can refuse to name the windows of an app that has only just started, on a Mac where the same
    osascript pressed keys moments before. So one refusal decides nothing: only refusals on end, for as long as
    `patience` names, say that the Mac's owner has not allowed it. Waiting longer than that changes nothing.
    """

    def __init__(self, patience=20.0, clock=time.monotonic):
        self.patience, self.clock = patience, clock
        self.since, self.asks = None, 0

    def last(self, error):
        """Take what System Events complained of ("" where it answered). True once refusals have lasted."""
        now = self.clock()
        if "assistive access" not in error:
            if self.asks:
                print(f"SYSTEM_EVENTS_REFUSED {self.asks} asks in {now - self.since:.1f} s, then no longer")
            self.since, self.asks = None, 0
            return False
        if self.since is None:
            self.since = now
        self.asks += 1
        return now - self.since >= self.patience


def drawn(pid, quartz=None, basic=None):
    """One process's ordinary windows on the screen, from what draws them and not from the app: [(name or None, width, height)].
    The name is None where macOS keeps it back. Nothing here needs the permission System Events needs."""
    quartz = quartz or ctypes.CDLL("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics")
    basic = basic or ctypes.CDLL("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
    pointer = ctypes.c_void_p
    quartz.CGWindowListCopyWindowInfo.restype = pointer
    quartz.CGWindowListCopyWindowInfo.argtypes = [ctypes.c_uint32, ctypes.c_uint32]
    quartz.CGRectMakeWithDictionaryRepresentation.restype = ctypes.c_bool
    quartz.CGRectMakeWithDictionaryRepresentation.argtypes = [pointer, pointer]
    basic.CFArrayGetCount.restype = ctypes.c_long
    basic.CFArrayGetCount.argtypes = [pointer]
    basic.CFArrayGetValueAtIndex.restype = pointer
    basic.CFArrayGetValueAtIndex.argtypes = [pointer, ctypes.c_long]
    basic.CFDictionaryGetValue.restype = pointer
    basic.CFDictionaryGetValue.argtypes = [pointer, pointer]
    basic.CFNumberGetValue.restype = ctypes.c_bool
    basic.CFNumberGetValue.argtypes = [pointer, ctypes.c_long, pointer]
    basic.CFStringGetCString.restype = ctypes.c_bool
    basic.CFStringGetCString.argtypes = [pointer, ctypes.c_char_p, ctypes.c_long, ctypes.c_uint32]
    basic.CFRelease.restype = None
    basic.CFRelease.argtypes = [pointer]

    def value(window, name):
        return basic.CFDictionaryGetValue(window, pointer.in_dll(quartz, name).value)

    def number(window, name):
        found, kept = ctypes.c_int64(-1), value(window, name)
        return found.value if kept and basic.CFNumberGetValue(kept, 4, ctypes.byref(found)) else None  # 4 is a 64-bit number.

    windows = quartz.CGWindowListCopyWindowInfo(1 | 16, 0)  # On the screen, without the desktop's own.
    if not windows:
        return []
    result = []
    try:
        for index in range(basic.CFArrayGetCount(windows)):
            window = basic.CFArrayGetValueAtIndex(windows, index)
            if number(window, "kCGWindowOwnerPID") != pid or number(window, "kCGWindowLayer") != 0:
                continue
            place, kept, text = (ctypes.c_double * 4)(), value(window, "kCGWindowBounds"), value(window, "kCGWindowName")
            if not kept or not quartz.CGRectMakeWithDictionaryRepresentation(kept, place):
                continue
            name = ctypes.create_string_buffer(1024)
            known = text and basic.CFStringGetCString(text, name, len(name), 0x08000100)  # UTF-8.
            result.append((name.value.decode("utf-8", "replace") if known else None, int(place[2]), int(place[3])))
    finally:
        basic.CFRelease(windows)
    return result


def held_now():
    quartz = ctypes.CDLL("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics")
    quartz.CGEventSourceFlagsState.restype = ctypes.c_uint64
    quartz.CGEventSourceFlagsState.argtypes = [ctypes.c_int32]
    return held(quartz.CGEventSourceFlagsState(0))  # 0 is the combined state of the session.


def screen(path):
    """Keep a picture of the screen in a file. False where none could be taken."""
    try:
        taken = subprocess.run(["/usr/sbin/screencapture", "-x", str(path)], capture_output=True, timeout=30, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return False
    return taken.returncode == 0 and Path(path).is_file()


def shrink(whole, small):
    """A small JPEG of a picture, for the log. False where none could be made."""
    try:
        made = subprocess.run(["/usr/bin/sips", "-Z", "800", "-s", "format", "jpeg", "-s", "formatOptions", "40", str(whole), "--out", str(small)],
                              capture_output=True, timeout=60, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return False
    return made.returncode == 0 and Path(small).is_file()


def main():
    stopped = refusal(sys.platform, os.environ.get("LIMINAL_DISPOSABLE_DESKTOP"), sys.argv[1:])
    if stopped:
        raise SystemExit(stopped)
    for step in FIXTURE["first"] + FIXTURE["restart"]:
        press(step["key"])  # A key this run cannot press stops it before the app starts.
    app = str(Path(sys.argv[1]).resolve())
    counts = {"keys": 0, "saves": 0, "shots": 0}
    sent = []
    if SHOTS:
        Path(SHOTS).mkdir(parents=True, exist_ok=True)

    # macOS may still be writing its own files into the new home folder when the run ends; leaving some behind is no fault.
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-keys-", ignore_cleanup_errors=True) as tmp:
        home = Path(tmp) / "home"
        home.mkdir()
        # The data folder follows the home folder on macOS.
        env = dict(os.environ, HOME=str(home), CFFIXED_USER_HOME=str(home))
        log = Path(tmp) / "app.log"

        def listing():
            # macOS itself fills a new home folder; the first hundred names are enough to see where the app wrote.
            return sorted(str(path.relative_to(home)) for path in home.rglob("*"))[:100]

        def desk(process):
            try:
                return f"in front: {front()}; held: {held_now()}; the app's windows: {windows_of(process.pid)}"
            except OSError as error:
                return f"the desktop could not be asked: {error}"

        def logged():
            return log.read_text(encoding="utf-8", errors="replace") if log.exists() else ""

        def shot(name):
            if not SHOTS:
                return
            counts["shots"] += 1
            word = "".join(letter if letter.isalnum() else "-" for letter in name.lower())
            screen(Path(SHOTS) / f"{counts['shots']:02d}-{word}.png")

        def picture():
            # The screen now, small, as text in the log.
            whole, small = Path(tmp) / "failed.png", Path(tmp) / "failed.jpg"
            if not (screen(whole) and shrink(whole, small)):
                print("PACKAGED_KEYS_PICTURE failed.jpg unavailable")
                return
            text = base64.b64encode(small.read_bytes()).decode("ascii")
            for index in range(0, len(text), 3000):
                print(f"PACKAGED_KEYS_PICTURE failed.jpg {index // 3000:04d} {text[index:index + 3000]}")

        def profile_bytes():
            files = list(home.rglob(PROFILE))
            assert len(files) <= 1, files
            try:
                return files[0].read_bytes() if files else None
            except FileNotFoundError:
                return None

        def watched(raw):
            if raw is None:
                return None
            whole = json.loads(raw.decode("utf-8"))
            return {field: whole.get(field) for field in FIXTURE["watched"]}

        def leases():
            return [path for path in home.rglob("owner") if path.parent.name == PROFILE + ".writer"]

        def fail(message, process):
            shot("failed")
            for line in sent:
                print(f"PACKAGED_KEYS_SENT {line}")
            picture()
            sys.stdout.flush()
            raise AssertionError(f"{message}\nrunning={process.poll() is None}; {desk(process)}\n{listing()}\n{logged()[-3000:]}")

        def focus(process, step):
            seen, asked = (None, ""), (0, "", "")
            for _ in range(25):
                seen = front()
                if seen[0] == process.pid:
                    return
                asked = osascript(f'tell application "System Events" to set frontmost of (first process whose unix id is {process.pid}) to true')
                time.sleep(0.2)
            fail(f"{step}: not sent as named. The app did not come to the front; in front was {seen}. System Events said: {asked[2]!r}", process)

        def send(process, command, step):
            # One command for System Events, given only while the app is in front.
            for attempt in range(2):
                code, _, error = osascript(*guarded(process.pid, command))
                if code == 0:
                    return
                if NOT_FRONT not in error or attempt:
                    fail(f"{step}: not sent as named. System Events did not press the key: {error}", process)
                focus(process, step)

        def start():
            out = log.open("ab")
            process = subprocess.Popen([app, "--audio-driver", "Dummy"], env=env, stdout=out, stderr=subprocess.STDOUT)
            out.close()
            shown, seen, refusals = False, (None, ""), Refusals()
            deadline = time.monotonic() + 90
            while time.monotonic() < deadline and process.poll() is None:
                seen = windows_of(process.pid)
                lasting = refusals.last(seen[1])
                # The lease is under the folder made for this run, so the app is keeping its data there.
                if seen[0] and TITLE in seen[0] and leases():
                    shown = True
                    break
                if lasting:
                    break  # The Mac's owner has not allowed osascript to use the keyboard; waiting changes nothing.
                time.sleep(0.5)
            if not shown:
                fail(f"The packaged app showed no window or took no writer lease in the run's folder. System Events said: {seen}", process)
            focus(process, "start")
            time.sleep(SETTLE)
            shot("started")
            return process

        def journey(process, steps, before):
            for step in steps:
                command = press(step["key"])
                for _ in range(step["times"]):
                    if process.poll() is not None:
                        fail(f"The app ended during {step['name']}.", process)
                    down = held_now()
                    for _wait in range(10):
                        if not down:
                            break
                        time.sleep(0.1)
                        down = held_now()
                    if down:
                        fail(f"{step['name']}: not sent as named. Held on this desktop before the press: {down}.", process)
                    send(process, command, step["name"])
                    counts["keys"] += 1
                    time.sleep(0.12)
                leader = front()
                sent.append(f"{step['name']}: {step['times']} x {step['key']} as {command!r}; in front then: {leader}")
                if leader[0] != process.pid:
                    fail(f"{step['name']}: not sent as named. The app was no longer in front.", process)
                want = step["saved"]
                if want == watched(before):
                    # Nothing may be saved by this step: the file stays as it was, or stays absent.
                    time.sleep(0.8)
                    if profile_bytes() != before:
                        fail(f"{step['name']} changed the saved profile: {watched(profile_bytes())}", process)
                else:
                    deadline = time.monotonic() + 15
                    found = profile_bytes()
                    while time.monotonic() < deadline and watched(found) != want:
                        time.sleep(0.2)
                        found = profile_bytes()
                    if watched(found) != want:
                        fail(f"{step['name']} did not save {want}: found {watched(found)}", process)
                    before = found
                    counts["saves"] += 1
                if process.poll() is not None:
                    fail(f"The app ended during {step['name']}.", process)
                shot(step["name"])
            return before

        def close(process):
            # Ask the app to quit, as Command+Q does; it must end by itself.
            send(process, QUIT, "quit")
            try:
                code = process.wait(timeout=30)
            except subprocess.TimeoutExpired:
                fail("The app did not exit after it was asked to quit.", process)
            assert code == 0 and not leases(), f"exit {code}, leases {leases()}, {listing()}\n{logged()[-3000:]}"

        def stop(process):
            if process.poll() is None:
                process.kill()
            process.wait(timeout=30)

        process = start()
        try:
            assert profile_bytes() is None, f"A first start wrote a profile: {listing()}"
            kept = journey(process, FIXTURE["first"], None)
            close(process)
        finally:
            stop(process)
        assert profile_bytes() == kept and watched(kept) == FIXTURE["first"][-1]["saved"]

        process = start()
        try:
            assert profile_bytes() == kept, "A second start changed the saved profile before any key."
            last = journey(process, FIXTURE["restart"], kept)
            close(process)
        finally:
            stop(process)
        assert profile_bytes() == last and watched(last) == FIXTURE["restart"][-1]["saved"]
        text = logged()
        assert "ERROR:" not in text, text[-3000:]
    print("GODOT_PACKAGED_KEYS_MACOS_OK " + json.dumps({"keys": counts["keys"], "saves": counts["saves"], "starts": 2, "processor": platform.machine(),
                                                        **FIXTURE["restart"][-1]["saved"]}))


if __name__ == "__main__":
    main()
