"""Another program beside the packaged app: what the app copied is pasted into it, or it copies what the app is to paste.

Used by packaged_clipboard.py, and the other way round by packaged_pasted_linux.py and
packaged_pasted_windows.py. All of it goes by that program's own keys. The other program is one a person has or can have: l3afpad, a small
GTK text editor, on Linux; Notepad on Windows; TextEdit on macOS. It opens an empty text file made
for the run, is given its own Paste and its own Save by real keys, and what counts is the file it
wrote. Nothing is asked of its window but its title, so nothing here says how the text looked.

On Windows and macOS the system keeps copied text, so there the paste comes after the app has
exited. On a bare X server the text goes with the app, so on Linux it is pasted while the app runs.
The other way round it is the same: the program is closed again before the app starts, but on Linux
it stays open.
"""
import contextlib
import os
from pathlib import Path
import shutil
import subprocess
import time

NAME = "liminal-paste.txt"
OPENING = 60
SAVING = 20


class NotPasted(Exception):
    """The other program could not be worked as named. A fault of the rehearsal or its desktop, not a finding about the app."""


def plain(raw):
    """The text of a saved file. A mark at its start and the system's own line ends are not part of what was copied. Bytes that are not UTF-8 raise."""
    return ended(raw.decode("utf-8-sig"))


def ended(text):
    """A text with one kind of line end."""
    return text.replace("\r\n", "\n").replace("\r", "\n")


def same(pasted, copied):
    """Whether the file holds what was copied. An editor may end a file with one line end of its own."""
    copied = ended(copied)
    return pasted in (copied, copied + "\n")


def until(look, seconds, pause=0.2):
    """What `look` gives once it gives something; None after so many seconds."""
    deadline = time.monotonic() + seconds
    while True:
        found = look()
        if found or time.monotonic() >= deadline:
            return found or None
        time.sleep(pause)


class Editor:
    """One other program, working on one file. A desk of packaged_clipboard.py sends its keys."""
    name = ""
    blank = b""

    def __init__(self, desk):
        self.desk, self.process = desk, None

    def make(self, path, text=""):
        path.write_bytes(self.blank + text.encode("utf-8"))

    def shown(self, path):
        """The program's window, once it shows this file."""
        self.open(path)
        window = until(lambda: self.window(path), OPENING)
        if not window:
            raise NotPasted(f"{self.name} showed no window for {NAME} in {OPENING} seconds.")
        time.sleep(1.5)
        return window

    def copy(self, folder, text):
        """Open a file that holds `text`, Select All and Copy. The program stays open; returns its window."""
        path = Path(folder) / NAME
        self.make(path, text)
        made = path.read_bytes()
        window = self.shown(path)
        self.keys(window, "all")
        time.sleep(0.5)
        self.keys(window, "copy")
        time.sleep(0.5)
        if path.read_bytes() != made:
            raise NotPasted(f"{self.name} wrote the file it was only to copy from.")
        return window

    def paste(self, folder):
        """Open an empty file, Paste, Save, and close. Returns the text in the file."""
        path = Path(folder) / NAME
        self.make(path)
        try:
            window = self.shown(path)
            if path.read_bytes() != self.blank:
                raise NotPasted(f"{self.name} wrote the file before anything was pasted.")
            self.keys(window, "paste")
            time.sleep(1.0)
            self.keys(window, "save")
            raw = until(lambda: self.saved(path), SAVING)
            if raw is None:
                raise NotPasted(f"{self.name} saved nothing in {SAVING} seconds after its Paste and its Save.")
            self.close(window)
            return plain(raw)
        finally:
            self.end()

    def saved(self, path):
        """The file's bytes once there is more in it than was made, and the same twice in a row."""
        try:
            raw = path.read_bytes()
            time.sleep(0.3)
            return raw if len(raw) > len(self.blank) and raw == path.read_bytes() else None
        except OSError:  # An editor may put a new file in the old one's place.
            return None

    def end(self):
        """Stop the program if this run started it and it is still there."""
        if self.process is not None and self.process.poll() is None:
            self.process.kill()
            self.process.wait(timeout=30)


class Leaf(Editor):
    name = "l3afpad"
    KEYS = {"all": "ctrl+a", "copy": "ctrl+c", "paste": "ctrl+v", "save": "ctrl+s", "close": "ctrl+q"}

    def open(self, path):
        if not shutil.which(self.name):
            raise NotPasted(f"{self.name} is not on the path.")
        env = dict(os.environ, HOME=str(path.parent), LC_ALL="C.UTF-8", NO_AT_BRIDGE="1", GTK_IM_MODULE="gtk-im-context-simple",
                   **{key: str(path.parent) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        self.process = subprocess.Popen([self.name, str(path)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def window(self, _path):
        if self.process.poll() is not None:
            raise NotPasted(f"{self.name} ended by itself with {self.process.returncode}.")
        found = subprocess.run(["xdotool", "search", "--onlyvisible", "--pid", str(self.process.pid), "--name", NAME],
                               capture_output=True, text=True, timeout=30, check=False).stdout.split()
        return found[0] if found else None

    def keys(self, window, what):
        # Nothing on a bare X server gives a window the keyboard; a window manager would.
        self.desk.tool("windowfocus", "--sync", window)
        time.sleep(0.3)
        self.desk.tool("key", "--clearmodifiers", self.KEYS[what])

    def close(self, window):
        self.keys(window, "close")
        until(lambda: self.process.poll() is not None, 10)


class Notepad(Editor):
    name = "Notepad"
    # With this mark Notepad opens and saves the file as UTF-8, whatever the desktop's own code page is.
    blank = b"\xef\xbb\xbf"
    KEYS = {"all": 0x41, "copy": 0x43, "paste": 0x56, "save": 0x53}  # Each with Control: A, C, V and S.

    def open(self, path):
        self.process = subprocess.Popen(["notepad.exe", str(path)])

    def window(self, _path):
        # The program named notepad.exe may hand the file to another process, so its window is known by the file's name.
        found = [handle for handle, title in self.desk.keys.windows_of(None) if Path(NAME).stem in title]
        return found[0] if found else None

    def keys(self, window, what):
        self.desk.attend(None, window)
        keys, control = self.desk.keys, self.desk.keys.MODIFIERS["Control"]
        if keys.held_now():
            raise NotPasted(f"Held on this desktop before the press: {keys.held_now()}.")
        code = self.KEYS[what]
        if not keys.send([(control, False), (code, False), (code, True), (control, True)]):
            raise NotPasted("Windows refused the key.")

    def close(self, window):
        self.desk.keys.PostMessageW(window, 0x0010, 0, 0)  # WM_CLOSE; the file is saved, so nothing is asked.
        if not until(lambda: not self.window(None), 15):
            raise NotPasted(f"{self.name} did not close.")


class Other:
    """A process known by its number alone, as MacDesk's `attend` takes one."""

    def __init__(self, pid):
        self.pid = pid


class TextEdit(Editor):
    name = "TextEdit"
    KEYS = {what: f"key code {place} using {{command down}}" for what, place in (("all", 0), ("copy", 8), ("paste", 9), ("save", 1), ("close", 12))}
    pid = None

    def make(self, path, text=""):
        super().make(path, text)
        # TextEdit keeps a plain file's encoding beside it, and an empty file has no letters to tell it by.
        self.run("/usr/bin/xattr", "-w", "com.apple.TextEncoding", "utf-8;134217984", str(path))

    def run(self, *command):
        done = subprocess.run(command, capture_output=True, text=True, timeout=60, check=False)
        if done.returncode != 0:
            raise NotPasted(f"{command[0]} failed: {done.stderr.strip()}")

    def number(self):
        code, out, _ = self.desk.keys.osascript('tell application "System Events" to get unix id of (first process whose name is "TextEdit")')
        return int(out) if code == 0 and out.isdigit() else None

    def open(self, path):
        if self.number():
            raise NotPasted("TextEdit was already open on this desktop; its documents are not this run's.")
        # Opened the way a double click opens it, because TextEdit may only write files the system hands it.
        self.run("/usr/bin/open", "-F", "-a", "TextEdit", str(path))

    def window(self, _path):
        self.pid = self.pid or self.number()
        names = self.desk.keys.windows_of(self.pid)[0] if self.pid else None
        return self.pid if names and Path(NAME).stem in names else None

    def keys(self, window, what):
        self.desk.attend(Other(window), None)
        self.desk.send(Other(window), self.KEYS[what])

    def close(self, window):
        self.keys(window, "close")
        if not until(lambda: not self.number(), 15):
            raise NotPasted("TextEdit did not close.")
        self.pid = None

    def end(self):
        if self.pid:  # Nothing but this run opened it.
            subprocess.run(["/bin/kill", str(self.pid)], check=False)


EDITORS = {"linux": Leaf, "windows": Notepad, "macos": TextEdit}


@contextlib.contextmanager
def copied(desk, folder, text):
    """`text` on the clipboard while this lasts, put there by the system's other program. Gives that program's name."""
    editor = EDITORS[desk.name](desk)
    desk.empty()
    before = desk.text()
    if before is not None:
        raise NotPasted(f"The clipboard held text before {editor.name} was opened: {before[:200]!r}")

    def holds(when):
        if not until(lambda: ended(desk.text() or "") == text, SAVING):
            raise NotPasted(f"{when} the clipboard does not hold the text: {(desk.text() or '')[:2000]!r}")

    try:
        window = editor.copy(folder, text)
        holds(f"After {editor.name}'s Copy")
        if desk.keeps:
            editor.close(window)
            holds(f"With {editor.name} closed")
        yield editor.name
    finally:
        editor.end()
