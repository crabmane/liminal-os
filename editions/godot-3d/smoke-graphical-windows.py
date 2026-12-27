"""Rehearse the packaged Windows preview with real keyboard input and screen pixels.

Run only on a disposable Windows desktop with an isolated profile: the keys are
sent to whichever window has the keyboard, after checking it is the preview.
"""
from collections import Counter
import ctypes
from ctypes import wintypes
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

TITLE = "LIMINAL OS 3D Archive Preview"
WIDTH, HEIGHT = 960, 600
NOTE = "Archived using packaged Windows input."
DRAFT = " Draft survived closing."
REOPENED = " Reopened after restart."
SHIFT, CONTROL, ALT, TAB, ENTER, ESCAPE, END = 0x10, 0x11, 0x12, 0x09, 0x0D, 0x1B, 0x23


class Failure(Exception):
    pass


def colors(frame, left, top, width, height):
    """Count each color in a crop of a top-down 32-bit BGRA frame."""
    tally = Counter()
    for row in range(top, top + height):
        start = (row * WIDTH + left) * 4
        tally.update(value & 0xFFFFFF for value in memoryview(frame[start:start + width * 4]).cast("I"))
    return tally


def room_regions(frame):
    """Count flat areas of at least 1000 pixels in a crop below all HUD controls.

    The ambient-lit room shows five. The engine boot splash shows two and a
    blank frame one, although the splash logo has far more distinct colors.
    """
    tally = colors(frame, 40, 300, 880, 270)
    return sum(1 for pixels in tally.values() if pixels >= 1000), len(tally)


def changed_pixels(first, second):
    """Count pixels of the notebook's region that differ by more than 7% in luma."""
    count = 0
    for row in range(90, 270):
        start = (row * WIDTH + 25) * 4
        a, b = first[start:start + 1680], second[start:start + 1680]
        if a == b:
            continue
        for at in range(0, 1680, 4):
            if 0.0722 * abs(a[at] - b[at]) + 0.7152 * abs(a[at + 1] - b[at + 1]) + 0.2126 * abs(a[at + 2] - b[at + 2]) > 17.85:
                count += 1
    return count


def notebook_pixels(frame):
    """Count the notebook-only mint boundary (#31f5bd), independent of the scene."""
    def mint(value):
        return ((value >> 16 & 255) - 0x31) ** 2 + ((value >> 8 & 255) - 0xF5) ** 2 + ((value & 255) - 0xBD) ** 2 <= 58
    return sum(pixels for value, pixels in colors(frame, 20, 60, 440, 240).items() if mint(value))


if os.name == "nt":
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
    VISITOR = ctypes.WINFUNCTYPE(wintypes.BOOL, HANDLE, wintypes.LPARAM)
    EnumWindows = bind(user32, "EnumWindows", wintypes.BOOL, VISITOR, wintypes.LPARAM)
    IsWindowVisible = bind(user32, "IsWindowVisible", wintypes.BOOL, HANDLE)
    GetWindowThreadProcessId = bind(user32, "GetWindowThreadProcessId", wintypes.DWORD, HANDLE, ctypes.POINTER(wintypes.DWORD))
    GetWindowTextW = bind(user32, "GetWindowTextW", ctypes.c_int, HANDLE, wintypes.LPWSTR, ctypes.c_int)
    GetForegroundWindow = bind(user32, "GetForegroundWindow", HANDLE)
    SetForegroundWindow = bind(user32, "SetForegroundWindow", wintypes.BOOL, HANDLE)
    GetClientRect = bind(user32, "GetClientRect", wintypes.BOOL, HANDLE, ctypes.POINTER(wintypes.RECT))
    ClientToScreen = bind(user32, "ClientToScreen", wintypes.BOOL, HANDLE, ctypes.POINTER(wintypes.POINT))
    GetSystemMetrics = bind(user32, "GetSystemMetrics", ctypes.c_int, ctypes.c_int)
    MapVirtualKeyW = bind(user32, "MapVirtualKeyW", wintypes.UINT, wintypes.UINT, wintypes.UINT)
    VkKeyScanW = bind(user32, "VkKeyScanW", ctypes.c_short, wintypes.WCHAR)
    SendInput = bind(user32, "SendInput", wintypes.UINT, wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int)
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


def sized(path, size):
    """Read a file only once it has its expected size, so the app's own write never meets an open handle."""
    try:
        return path.read_bytes() if path.stat().st_size == size else None
    except OSError:
        return None


def window_text(window):
    text = ctypes.create_unicode_buffer(256)
    GetWindowTextW(window, text, 256)
    return text.value


def key(code, up=False):
    flags = (2 if up else 0) | (1 if code == END else 0)  # KEYEVENTF_KEYUP, KEYEVENTF_EXTENDEDKEY
    return INPUT(type=1, ki=KEYBDINPUT(code, MapVirtualKeyW(code, 0), flags, 0, None))


def send(*events):
    batch = (INPUT * len(events))(*events)
    if SendInput(len(events), batch, ctypes.sizeof(INPUT)) != len(events):
        raise Failure("Windows rejected the synthetic input.")


class Rehearsal:
    def __init__(self, app, folder):
        self.app, self.folder = app, folder
        self.data = folder / "appdata" / "liminal-os-3d-preview"
        self.state = self.data / "archive-rehearsal.state"
        self.saved = self.data / "archive-preview-v1.txt"
        self.env = dict(os.environ, APPDATA=str(folder / "appdata"), LOCALAPPDATA=str(folder / "local"))
        self.stage, self.process, self.window, self.log, self.runs = "setup", None, None, None, 0
        self.regions = self.distinct = self.delta = "unset"
        self.frame = self.world = None
        self.output = b""

    def alive(self):
        if self.process.poll() is not None:
            raise Failure(f"The preview exited with code {self.process.returncode}.")

    def launch(self):
        self.state.unlink(missing_ok=True)
        self.runs += 1
        self.log = (self.folder / f"app-{self.runs}.log").open("wb")
        # Hosted desktops have no sound device; this rehearsal checks graphics and input only.
        self.process = subprocess.Popen(
            [str(self.app), "--audio-driver", "Dummy", "--resolution", f"{WIDTH}x{HEIGHT}", "--", "--archive-rehearsal"],
            env=self.env, cwd=self.app.parent, stdout=self.log, stderr=subprocess.STDOUT)
        seen = []

        def visit(window, _):
            owner = wintypes.DWORD()
            GetWindowThreadProcessId(window, ctypes.byref(owner))
            if owner.value == self.process.pid and IsWindowVisible(window):
                seen.append((window, window_text(window)))
            return True

        visitor = VISITOR(visit)
        for _ in range(200):
            self.alive()
            seen.clear()
            EnumWindows(visitor, 0)
            matches = [window for window, text in seen if TITLE in text]
            if matches:
                self.window = matches[0]
                self.focus()
                self.await_state("city_registry true true")
                return
            time.sleep(0.2)
        raise Failure(f"The preview window did not appear; its windows: {[text for _, text in seen]}")

    def focus(self):
        for attempt in range(25):
            if GetForegroundWindow() == self.window:
                return
            if attempt:
                # Windows lets a process take the foreground right after its own key press.
                send(key(ALT), key(ALT, True))
            SetForegroundWindow(self.window)
            time.sleep(0.2)
        raise Failure("The preview window did not take the keyboard.")

    def press(self, code, *held):
        # Every real key is sent only while the preview itself has the keyboard.
        self.alive()
        self.focus()
        send(*[key(modifier) for modifier in held], key(code), key(code, True),
             *[key(modifier, True) for modifier in reversed(held)])
        time.sleep(0.02)

    def type(self, text):
        for character in text:
            mapped = VkKeyScanW(character)
            if mapped == -1 or mapped >> 8 not in (0, 1):
                raise Failure(f"This keyboard layout cannot type {character!r} with Shift alone.")
            self.press(mapped & 0xFF, *([SHIFT] if mapped >> 8 else []))

    def capture(self):
        size, origin = wintypes.RECT(), wintypes.POINT(0, 0)
        GetClientRect(self.window, ctypes.byref(size))
        ClientToScreen(self.window, ctypes.byref(origin))
        desktop = GetSystemMetrics(0), GetSystemMetrics(1)
        if (size.right, size.bottom) != (WIDTH, HEIGHT) or origin.x < 0 or origin.y < 0 \
                or origin.x + WIDTH > desktop[0] or origin.y + HEIGHT > desktop[1]:
            raise Failure(f"The preview shows {size.right}x{size.bottom} at {origin.x},{origin.y} on a "
                          f"{desktop[0]}x{desktop[1]} desktop; it needs all of {WIDTH}x{HEIGHT} on screen.")
        self.focus()  # A covered window would be read as whatever covers it.
        screen = GetDC(None)
        memory = CreateCompatibleDC(screen)
        bitmap = CreateCompatibleBitmap(screen, WIDTH, HEIGHT)
        previous = SelectObject(memory, bitmap)
        copied = BitBlt(memory, 0, 0, WIDTH, HEIGHT, screen, origin.x, origin.y, 0x00CC0020)  # SRCCOPY
        SelectObject(memory, previous)
        header = BITMAPINFOHEADER(40, WIDTH, -HEIGHT, 1, 32, 0, 0, 0, 0, 0, 0)
        pixels = ctypes.create_string_buffer(WIDTH * HEIGHT * 4)
        rows = GetDIBits(memory, bitmap, 0, HEIGHT, pixels, ctypes.byref(header), 0)
        DeleteObject(bitmap)
        DeleteDC(memory)
        ReleaseDC(None, screen)
        if not copied or rows != HEIGHT:
            raise Failure("The screen could not be read.")
        self.frame = pixels.raw
        return self.frame

    def await_state(self, expected):
        wanted = f"{expected}\n".encode()
        for _ in range(30):
            self.alive()
            if sized(self.state, len(wanted)) == wanted:
                return
            time.sleep(0.2)
        try:
            observed = self.state.read_text(encoding="utf-8").strip()
        except OSError:
            observed = "missing"
        raise Failure(f"Expected UI state: {expected}; observed: {observed}")

    def prepare_room_frame(self):
        # Wait for the rendered room. The boot splash is on screen first, so a plain
        # color count would accept the splash and never the flat-shaded room.
        for _ in range(75):
            self.world = self.capture()
            self.regions, self.distinct = room_regions(self.world)
            if self.regions >= 5:
                break
            time.sleep(0.2)
        if self.regions < 5:
            raise Failure("The rendered room did not appear.")
        # Capture two settled frames before trying to detect the notebook.
        for _ in range(20):
            stable = self.capture()
            settled = changed_pixels(self.world, stable) < 1000
            self.world = stable
            if settled:
                return
            time.sleep(0.2)
        raise Failure("The room frame did not settle.")

    def open_notebook(self, after_close=None):
        if after_close:
            # The previous step verified this actual closed frame and launcher focus.
            self.world = after_close
        else:
            self.prepare_room_frame()
        if notebook_pixels(self.world):
            raise Failure("The notebook boundary is on screen before opening.")
        self.press(ENTER)
        self.await_state("open true true")
        # The notebook changes the upper-left region; ignore the flashing text cursor.
        for _ in range(20):
            frame = self.capture()
            self.delta = changed_pixels(self.world, frame)
            if self.delta >= 1000 and notebook_pixels(frame) >= 100:
                return
            time.sleep(0.2)
        raise Failure("The notebook did not appear on screen.")

    def save_with_keyboard(self, suffix, expected, *, shortcut=False):
        self.press(END, CONTROL)
        self.type(suffix)
        if shortcut:
            self.press(ord("S"), CONTROL)
        else:
            self.press(TAB)
            time.sleep(0.15)
            self.press(ENTER)
        wanted = expected.encode("utf-8")
        for _ in range(30):
            self.alive()
            if sized(self.saved, len(wanted)) == wanted:
                break
            time.sleep(0.2)
        else:
            raise Failure("Archive save did not match the expected bytes.")
        self.alive()
        self.stop()

    def stop(self):
        """End the preview this rehearsal started, and show what it logged."""
        if not self.process:
            return
        if self.process.poll() is None:
            self.process.terminate()
            self.process.wait(timeout=15)
        self.process = None
        self.log.close()
        # A windowed Godot build may keep its output out of the pipe; its own log file then has it.
        logged = b""
        for path in [self.folder / f"app-{self.runs}.log", *self.data.glob("logs/*.log")]:
            if path.is_file():
                logged = logged if logged.strip() else path.read_bytes()
                path.unlink()
        self.output += logged
        sys.stdout.flush()
        sys.stdout.buffer.write(logged + b"\n")  # As bytes: the console's code page may lack a character.
        sys.stdout.buffer.flush()

    def run(self):
        self.stage = "first open"
        self.launch()
        self.open_notebook()
        self.type(NOTE)
        # Close with keyboard without saving; reopening must retain the session draft.
        self.stage = "close unsaved draft"
        typed = self.capture()
        if notebook_pixels(typed) < 100:
            raise Failure("The notebook left the screen while typing.")
        # Escape closes from the text editor itself; Tab and Enter still drive Save.
        self.press(ESCAPE)
        if self.saved.exists():
            raise Failure("Closing wrote a notebook.")
        # Capture the closed panel before reopening. A queued Close event is not proof.
        self.stage = "confirm notebook closed"
        self.await_state("closed true true")
        for _ in range(20):
            closed = self.capture()
            self.delta = changed_pixels(self.world, closed)
            closed_vs_open = changed_pixels(typed, closed)
            if notebook_pixels(closed) == 0 and closed_vs_open >= 1000:
                break
            time.sleep(0.2)
        print(f"Archive close pixels: closed-vs-world={self.delta} closed-vs-open={closed_vs_open} "
              f"same-frame-control={changed_pixels(closed, closed)}.")
        if notebook_pixels(closed) or closed_vs_open < 1000:
            raise Failure("The notebook is still on screen after Escape.")
        if self.saved.exists():
            raise Failure("Closing wrote a notebook.")
        print("Archive close verified: notebook boundary removed and launcher focus restored.")
        self.stage = "reopen unsaved draft"
        self.open_notebook(after_close=closed)
        self.stage = "append and save draft"
        self.save_with_keyboard(DRAFT, NOTE + DRAFT)
        print(f"Packaged Windows frame: {self.regions} room regions ({self.distinct} colors), {self.delta} changed "
              "notebook pixels; keyboard save matched exact bytes.")
        # A fresh app process on precisely the same disposable profile.
        self.stage = "relaunch and reopen saved draft"
        self.launch()
        self.open_notebook()
        self.save_with_keyboard(REOPENED, NOTE + DRAFT + REOPENED, shortcut=True)
        print("Packaged Windows Archive restart: prior text loaded, and Ctrl+S saved the appended text exactly.")


def main():
    if os.name != "nt" or os.environ.get("LIMINAL_DISPOSABLE_DESKTOP") != "1" or len(sys.argv) != 2:
        sys.exit("Run on a disposable Windows desktop: set LIMINAL_DISPOSABLE_DESKTOP=1 and pass the packaged preview.")
    user32.SetProcessDPIAware()
    with tempfile.TemporaryDirectory(prefix="liminal-3d-graphical-") as folder:
        rehearsal = Rehearsal(Path(sys.argv[1]).resolve(), Path(folder))
        try:
            try:
                rehearsal.run()
            finally:
                rehearsal.stop()
        except (Failure, OSError, subprocess.SubprocessError) as problem:
            common = Counter()
            if rehearsal.frame:
                common = colors(rehearsal.frame, 0, 0, WIDTH, HEIGHT)
            sys.exit(f"Graphical Archive failed at {rehearsal.stage}: {problem} (regions={rehearsal.regions}, "
                     f"colors={rehearsal.distinct}, delta={rehearsal.delta}; keyboard is with "
                     f"{window_text(GetForegroundWindow())!r}; last frame's main colors: "
                     f"{[(f'#{value:06x}', pixels) for value, pixels in common.most_common(6)]})")
        if b"ERROR:" in rehearsal.output:
            sys.exit("The preview logged an error.")


if __name__ == "__main__":
    main()
