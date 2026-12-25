"""Drive the packaged Windows app with real keys and watch what it saves.

The argument is the packaged app's own executable. Run only on a disposable Windows desktop,
with LIMINAL_DISPOSABLE_DESKTOP=1: the keys are real, and Windows gives them to whichever
window has the keyboard. The app is started as shipped, in a window, with a data folder made
for the run; nothing names a script. The keys are those of fixtures/packaged-keys.json, the
list packaged_keys_linux.py presses on Linux: up to the first choice the app must have
written no profile; after each choice the profile file on disk must hold exactly that choice.
The window is then asked to close, the app must exit by itself and release its writer lease,
and a second start on the same folder must leave the profile byte for byte until the keys
choose another light.

The app saves its profile by writing a second file and renaming it over the first. On Windows
an ordinary open handle on the first file makes that rename fail, so the profile is read here
through a handle that shares reading, writing and deleting.

The fixture names keys as xdotool does. Here each name is one Windows virtual key, pressed
and released through SendInput, with Shift held around it where the fixture says shift+.
Before every press the app's window must have the keyboard, and Shift, Control, Alt and the
Windows keys must all be up; after a step's presses the app's window must still have the
keyboard. A step that cannot meet that fails as "not sent as named", which is a fault of the
rehearsal and not of the app. Unlike the Linux run, nothing here listens on the app's window:
that the app received a key is shown only by what it then saved.

The window is asked to close with WM_CLOSE, the message its close button leads to.

The keyboard focus cannot be read from outside the app. packaged_keys_source_smoke.py checks
the same fixture on the source scene, where it can. The wait before the first key is a fixed
pause after the window and the writer lease appear; nothing here reads the screen. Windows
x64 only. No pointer, screen reader, installer or signature is exercised.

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
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import zlib

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-keys.json").read_text(encoding="utf-8"))
PROFILE = "colony-v1.json"
TITLE = "LIMINAL OS Godot"
SHOTS = os.environ.get("LIMINAL_KEYS_SHOTS", "")
SETTLE = 3.0
# The fixture's key names (xdotool's) as Windows virtual keys.
KEYS = {"F6": 0x75, "Tab": 0x09, "Return": 0x0D, "Escape": 0x1B, "space": 0x20,
        "Left": 0x25, "Up": 0x26, "Right": 0x27, "Down": 0x28, "End": 0x23, "Delete": 0x2E}
HOLDS = {"shift": 0x10}
EXTENDED = frozenset((0x25, 0x26, 0x27, 0x28, 0x23, 0x2E))  # The arrow keys, End and Delete beside the letters, not the number pad's.
MODIFIERS = {"Shift": 0x10, "Control": 0x11, "Alt": 0x12, "left Windows": 0x5B, "right Windows": 0x5C}
COARSE = bytes(value & 0xE0 for value in range(256))


def presses(name):
    """One press of a fixture key: (virtual key, released) in the order sent."""
    *held, key = name.split("+")
    if key not in KEYS or any(word not in HOLDS for word in held):
        raise ValueError(f"The Windows rehearsal has no key for {name!r}.")
    around = [HOLDS[word] for word in held]
    return [(code, False) for code in around] + [(KEYS[key], False), (KEYS[key], True)] + [(code, True) for code in reversed(around)]


def rgb(frame, width, height, every=1, coarse=False):
    """A top-down 32-bit BGRA frame as RGB, keeping every Nth pixel each way."""
    wide, tall = len(range(0, width, every)), len(range(0, height, every))
    out = bytearray(wide * tall * 3)
    for row in range(tall):
        line = frame[row * every * width * 4:(row * every + 1) * width * 4]
        at = row * wide * 3
        for channel, offset in enumerate((2, 1, 0)):
            out[at + channel:at + wide * 3:3] = line[offset::4 * every]
    data = bytes(out)
    return wide, tall, data.translate(COARSE) if coarse else data


def png(width, height, data, packing=9):
    """RGB bytes as a PNG file. Packing 1 is the quickest and makes the largest file."""
    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))
    stride = width * 3
    assert len(data) == stride * height, (width, height, len(data))
    rows = b"".join(b"\x00" + data[at:at + stride] for at in range(0, stride * height, stride))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows, packing)) + chunk(b"IEND", b""))


if os.name == "nt":
    from ctypes import wintypes

    HANDLE = ctypes.c_void_p

    class KEYBDINPUT(ctypes.Structure):
        _fields_ = [("wVk", wintypes.WORD), ("wScan", wintypes.WORD), ("dwFlags", wintypes.DWORD),
                    ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_void_p)]

    class MOUSEINPUT(ctypes.Structure):
        _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("mouseData", wintypes.DWORD),
                    ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_void_p)]

    class INPUT(ctypes.Structure):
        class Payload(ctypes.Union):
            # The unused mouse member gives the union its full Windows size.
            _fields_ = [("ki", KEYBDINPUT), ("mi", MOUSEINPUT)]
        _anonymous_ = ("payload",)
        _fields_ = [("type", wintypes.DWORD), ("payload", Payload)]

    class BITMAPINFOHEADER(ctypes.Structure):
        _fields_ = [("biSize", wintypes.DWORD), ("biWidth", wintypes.LONG), ("biHeight", wintypes.LONG),
                    ("biPlanes", wintypes.WORD), ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
                    ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", wintypes.LONG),
                    ("biYPelsPerMeter", wintypes.LONG), ("biClrUsed", wintypes.DWORD),
                    ("biClrImportant", wintypes.DWORD), ("masks", wintypes.DWORD * 3)]

    def bind(library, name, result, *arguments):
        function = getattr(library, name)
        function.restype, function.argtypes = result, arguments
        return function

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    gdi32 = ctypes.WinDLL("gdi32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    GetCurrentProcess = bind(kernel32, "GetCurrentProcess", HANDLE)
    SetPriorityClass = bind(kernel32, "SetPriorityClass", wintypes.BOOL, HANDLE, wintypes.DWORD)
    CreateFileW = bind(kernel32, "CreateFileW", HANDLE, wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p,
                       wintypes.DWORD, wintypes.DWORD, HANDLE)
    VISITOR = ctypes.WINFUNCTYPE(wintypes.BOOL, HANDLE, wintypes.LPARAM)
    EnumWindows = bind(user32, "EnumWindows", wintypes.BOOL, VISITOR, wintypes.LPARAM)
    IsWindowVisible = bind(user32, "IsWindowVisible", wintypes.BOOL, HANDLE)
    GetWindowThreadProcessId = bind(user32, "GetWindowThreadProcessId", wintypes.DWORD, HANDLE, ctypes.POINTER(wintypes.DWORD))
    GetWindowTextW = bind(user32, "GetWindowTextW", ctypes.c_int, HANDLE, wintypes.LPWSTR, ctypes.c_int)
    GetForegroundWindow = bind(user32, "GetForegroundWindow", HANDLE)
    SetForegroundWindow = bind(user32, "SetForegroundWindow", wintypes.BOOL, HANDLE)
    GetSystemMetrics = bind(user32, "GetSystemMetrics", ctypes.c_int, ctypes.c_int)
    GetAsyncKeyState = bind(user32, "GetAsyncKeyState", ctypes.c_short, ctypes.c_int)
    MapVirtualKeyW = bind(user32, "MapVirtualKeyW", wintypes.UINT, wintypes.UINT, wintypes.UINT)
    SendInput = bind(user32, "SendInput", wintypes.UINT, wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int)
    PostMessageW = bind(user32, "PostMessageW", wintypes.BOOL, HANDLE, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
    GetDC = bind(user32, "GetDC", HANDLE, HANDLE)
    ReleaseDC = bind(user32, "ReleaseDC", ctypes.c_int, HANDLE, HANDLE)
    CreateCompatibleDC = bind(gdi32, "CreateCompatibleDC", HANDLE, HANDLE)
    CreateCompatibleBitmap = bind(gdi32, "CreateCompatibleBitmap", HANDLE, HANDLE, ctypes.c_int, ctypes.c_int)
    SelectObject = bind(gdi32, "SelectObject", HANDLE, HANDLE, HANDLE)
    BitBlt = bind(gdi32, "BitBlt", wintypes.BOOL, HANDLE, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                  HANDLE, ctypes.c_int, ctypes.c_int, wintypes.DWORD)
    GetDIBits = bind(gdi32, "GetDIBits", ctypes.c_int, HANDLE, HANDLE, wintypes.UINT, wintypes.UINT,
                     ctypes.c_void_p, ctypes.c_void_p, wintypes.UINT)
    DeleteObject = bind(gdi32, "DeleteObject", wintypes.BOOL, HANDLE)
    DeleteDC = bind(gdi32, "DeleteDC", wintypes.BOOL, HANDLE)


def read_shared(path):
    """A file's bytes, read through a handle that lets the app write, replace or delete the file
    meanwhile. The app saves by writing a second file and renaming it over the first; an ordinary
    open handle would make that rename fail. None where there is no such file."""
    import msvcrt
    error = 0
    for _ in range(50):
        # GENERIC_READ; shared for reading, writing and deleting; OPEN_EXISTING.
        handle = CreateFileW(str(path), 0x80000000, 7, None, 3, 0, None)
        if handle not in (None, ctypes.c_void_p(-1).value):
            with os.fdopen(msvcrt.open_osfhandle(handle, os.O_RDONLY | os.O_BINARY), "rb") as file:
                return file.read()
        error = ctypes.get_last_error()
        if error in (2, 3):  # No such file, or no such folder.
            return None
        time.sleep(0.1)
    raise OSError(f"{path} could not be opened for reading: Windows error {error}.")


def window_text(window):
    text = ctypes.create_unicode_buffer(256)
    GetWindowTextW(window, text, 256)
    return text.value


def windows_of(pid):
    """The visible top-level windows of one process, or with None of all of them, each with its title."""
    seen = []

    def visit(window, _):
        owner = wintypes.DWORD()
        GetWindowThreadProcessId(window, ctypes.byref(owner))
        if pid in (None, owner.value) and IsWindowVisible(window):
            seen.append((window, window_text(window)))
        return True

    EnumWindows(VISITOR(visit), 0)
    return seen


def send(events):
    batch = (INPUT * len(events))(*[
        INPUT(type=1, ki=KEYBDINPUT(code, MapVirtualKeyW(code, 0), (2 if up else 0) | (1 if code in EXTENDED else 0), 0, None))
        for code, up in events])  # 2 is KEYEVENTF_KEYUP, 1 KEYEVENTF_EXTENDEDKEY
    return SendInput(len(events), batch, ctypes.sizeof(INPUT)) == len(events)


def held_now():
    return [name for name, code in MODIFIERS.items() if GetAsyncKeyState(code) & 0x8000]


def screen():
    """The primary screen as (width, height, top-down BGRA bytes), or None where it cannot be read."""
    width, height = GetSystemMetrics(0), GetSystemMetrics(1)
    if width <= 0 or height <= 0:
        return None
    desktop = GetDC(None)
    memory = CreateCompatibleDC(desktop)
    bitmap = CreateCompatibleBitmap(desktop, width, height)
    previous = SelectObject(memory, bitmap)
    copied = BitBlt(memory, 0, 0, width, height, desktop, 0, 0, 0x00CC0020)  # SRCCOPY
    SelectObject(memory, previous)
    header = BITMAPINFOHEADER(40, width, -height, 1, 32, 0, 0, 0, 0, 0, 0)
    pixels = ctypes.create_string_buffer(width * height * 4)
    rows = GetDIBits(memory, bitmap, 0, height, pixels, ctypes.byref(header), 0)
    DeleteObject(bitmap)
    DeleteDC(memory)
    ReleaseDC(None, desktop)
    return (width, height, pixels.raw) if copied and rows == height else None


def refusal(system, switch, arguments):
    """Why this run may not start, or None. Real keys go to whatever has the keyboard, so the desktop must be named disposable."""
    if system != "nt" or switch != "1" or len(arguments) != 1 or not Path(arguments[0]).is_file():
        return "Run on a disposable Windows desktop: set LIMINAL_DISPOSABLE_DESKTOP=1 and give the packaged app's executable."
    return None


def main():
    stopped = refusal(os.name, os.environ.get("LIMINAL_DISPOSABLE_DESKTOP"), sys.argv[1:])
    if stopped:
        raise SystemExit(stopped)
    for step in FIXTURE["first"] + FIXTURE["restart"]:
        presses(step["key"])  # A key this run cannot press stops it before the app starts.
    user32.SetProcessDPIAware()
    app = str(Path(sys.argv[1]).resolve())
    counts = {"keys": 0, "saves": 0, "shots": 0}
    sent = []
    if SHOTS:
        Path(SHOTS).mkdir(parents=True, exist_ok=True)

    tmp = tempfile.mkdtemp(prefix="liminal-packaged-keys-")
    try:
        home = Path(tmp) / "home"
        home.mkdir()
        # The data folder follows APPDATA on Windows.
        env = dict(os.environ, APPDATA=str(home), LOCALAPPDATA=str(home))
        log = Path(tmp) / "app.log"

        def listing():
            return sorted(str(path.relative_to(home)) for path in home.rglob("*"))

        def logged():
            # A windowed build may keep its output out of the redirected file; its own log then has it.
            text = ""
            for path in [log, *sorted(home.rglob("godot.log"))]:
                try:
                    text += path.read_text(encoding="utf-8", errors="replace")
                except OSError:
                    pass
            return text

        def shot(name):
            if not SHOTS:
                return
            seen = screen()
            if not seen:
                return
            counts["shots"] += 1
            word = "".join(letter if letter.isalnum() else "-" for letter in name.lower())
            (Path(SHOTS) / f"{counts['shots']:02d}-{word}.png").write_bytes(png(*rgb(seen[2], seen[0], seen[1])))

        def picture():
            # The screen now, small and in few colors, as text in the log.
            seen = screen()
            if not seen:
                print("PACKAGED_KEYS_PICTURE failed.png unavailable")
                return
            text = base64.b64encode(png(*rgb(seen[2], seen[0], seen[1], every=max(1, -(-seen[0] // 640)), coarse=True))).decode("ascii")
            for index in range(0, len(text), 3000):
                print(f"PACKAGED_KEYS_PICTURE failed.png {index // 3000:04d} {text[index:index + 3000]}")

        def profile_bytes():
            files = list(home.rglob(PROFILE))
            assert len(files) <= 1, files
            return read_shared(files[0]) if files else None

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
            front = GetForegroundWindow()
            raise AssertionError(f"{message}\nrunning={process.poll() is None}; keyboard is with {window_text(front)!r}; held: {held_now()}\n"
                                 f"{listing()}\n{logged()[-3000:]}")

        def focus(window, process, step):
            for attempt in range(25):
                if GetForegroundWindow() == window:
                    return
                if attempt:
                    # Windows lets a process take the foreground right after its own key press.
                    send([(MODIFIERS["Alt"], False), (MODIFIERS["Alt"], True)])
                SetForegroundWindow(window)
                time.sleep(0.2)
            fail(f"{step}: not sent as named. The app's window did not take the keyboard.", process)

        def start():
            out = log.open("ab")
            process = subprocess.Popen([app, "--audio-driver", "Dummy"], env=env, cwd=str(Path(app).parent), stdout=out, stderr=subprocess.STDOUT)
            out.close()
            window = None
            deadline = time.monotonic() + 60
            while time.monotonic() < deadline and process.poll() is None:
                found = [handle for handle, text in windows_of(process.pid) if TITLE in text]
                # The lease is under the folder made for this run, so the app is keeping its data there.
                if found and leases():
                    window = found[0]
                    break
                time.sleep(0.2)
            if not window:
                fail(f"The packaged app showed no window or took no writer lease in the run's folder. Its windows: {[text for _, text in windows_of(process.pid)]}", process)
            focus(window, process, "start")
            time.sleep(SETTLE)
            shot("started")
            return process, window

        def journey(process, window, steps, before):
            for step in steps:
                events = presses(step["key"])
                for _ in range(step["times"]):
                    if process.poll() is not None:
                        fail(f"The app ended during {step['name']}.", process)
                    focus(window, process, step["name"])
                    if held_now():
                        fail(f"{step['name']}: not sent as named. Held on this desktop before the press: {held_now()}.", process)
                    if not send(events):
                        fail(f"{step['name']}: not sent as named. Windows refused the key.", process)
                    counts["keys"] += 1
                    time.sleep(0.12)
                front = GetForegroundWindow()
                sent.append(f"{step['name']}: {step['times']} x {step['key']}; keyboard then with {window_text(front)!r}")
                if front != window:
                    fail(f"{step['name']}: not sent as named. The keyboard left the app's window.", process)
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
                if "window" in step and window_text(window) != step["window"]:
                    fail(f"{step['name']}: expected window {step['window']!r}, found {window_text(window)!r}.", process)
                shot(step["name"])
            return before

        def close(process, window):
            # Ask the window to close, as its close button would; the app must end by itself.
            if not PostMessageW(window, 0x0010, 0, 0):  # WM_CLOSE
                fail("The close request could not be sent.", process)
            try:
                code = process.wait(timeout=30)
            except subprocess.TimeoutExpired:
                fail("The app did not exit after its window was asked to close.", process)
            assert code == 0 and not leases(), f"exit {code}, leases {leases()}, {listing()}\n{logged()[-3000:]}"

        def stop(process):
            if process.poll() is None:
                process.kill()
            process.wait(timeout=30)

        process, window = start()
        try:
            assert profile_bytes() is None, f"A first start wrote a profile: {listing()}"
            kept = journey(process, window, FIXTURE["first"], None)
            close(process, window)
        finally:
            stop(process)
        assert profile_bytes() == kept and watched(kept) == FIXTURE["first"][-1]["saved"]

        process, window = start()
        try:
            assert profile_bytes() == kept, "A second start changed the saved profile before any key."
            last = journey(process, window, FIXTURE["restart"], kept)
            close(process, window)
        finally:
            stop(process)
        assert profile_bytes() == last and watched(last) == FIXTURE["restart"][-1]["saved"]
        text = logged()
        assert "ERROR:" not in text, text[-3000:]
    finally:
        # The app has ended. Windows may hold a file a moment longer, so the folder gets a few tries.
        for _ in range(75):
            shutil.rmtree(tmp, ignore_errors=True)
            if not Path(tmp).exists():
                break
            time.sleep(0.2)
    assert not Path(tmp).exists(), f"The run's folder could not be removed: {sorted(str(path) for path in Path(tmp).rglob('*'))[:20]}"
    print("GODOT_PACKAGED_KEYS_WINDOWS_OK " + json.dumps({"keys": counts["keys"], "saves": counts["saves"], "starts": 2, **FIXTURE["restart"][-1]["saved"]}))


if __name__ == "__main__":
    main()
