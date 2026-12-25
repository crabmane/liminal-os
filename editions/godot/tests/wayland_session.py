"""A Wayland desktop made for one run, with no screen: sway, a keyboard of its own, and what its windows are.

sway is started without a monitor or an input device, in a folder made for the run, and stopped
with it. With Xwayland, a program that speaks X11 runs in it as it does on a person's Wayland
desktop; without Xwayland there is no X server at all, and DISPLAY is not set.

`Keyboard` is one more keyboard on that desktop. It speaks the Wayland protocol itself, with the US
layout, and stays plugged in for the whole session. Its presses go where sway sends any
keyboard's: to the window that has the focus. A tool that plugs in a new keyboard with a made-up
layout for each press would test how programs take a change of keyboards.
"""
import contextlib
import ctypes
import ctypes.util
import json
import os
from pathlib import Path
import shutil
import socket
import struct
import subprocess
import tempfile
import time

TOOLS = ("sway", "swaymsg", "wl-paste", "wl-copy")
CODES = {"Escape": 1, "Tab": 15, "Return": 28, "F6": 64, "a": 30, "c": 46, "s": 31, "v": 47, "q": 16}  # As a real keyboard numbers them.
HELD = {"shift": (42, 1), "ctrl": (29, 4)}  # The key, and its bit among the modifiers.
WANTED = ("wl_seat", "zwp_virtual_keyboard_manager_v1")
CONFIG = """xwayland {x}
output * resolution 1280x800
default_border none
focus_on_window_activation focus
"""


class Refused(Exception):
    """The desktop did not do as asked. A fault of the rehearsal, not a finding about the app."""


def split(key):
    """A key name as (held key names, code). ValueError where this keyboard has no such key."""
    *held, name = key.split("+")
    if name not in CODES or any(one not in HELD for one in held):
        raise ValueError(f"The Wayland keyboard has no key for {key!r}.")
    return held, CODES[name]


def message(thing, opcode, body=b""):
    """One Wayland request: which object, which request, and how long, then its arguments."""
    return struct.pack("=IHH", thing, opcode, 8 + len(body)) + body


def text(words):
    """A Wayland string: its length with the closing zero, then the bytes, filled up to four."""
    raw = words.encode() + b"\0"
    return struct.pack("=I", len(raw)) + raw + b"\0" * (-len(raw) % 4)


def layout():
    """The US layout as xkbcommon writes it out."""
    class Names(ctypes.Structure):
        _fields_ = [(name, ctypes.c_char_p) for name in ("rules", "model", "layout", "variant", "options")]
    xkb = ctypes.CDLL(ctypes.util.find_library("xkbcommon") or "libxkbcommon.so.0")
    for name, arguments in (("xkb_context_new", [ctypes.c_int]), ("xkb_keymap_new_from_names", [ctypes.c_void_p, ctypes.POINTER(Names), ctypes.c_int]),
                            ("xkb_keymap_get_as_string", [ctypes.c_void_p, ctypes.c_int])):
        getattr(xkb, name).restype, getattr(xkb, name).argtypes = ctypes.c_void_p, arguments
    context = xkb.xkb_context_new(0)
    made = context and xkb.xkb_keymap_new_from_names(context, ctypes.byref(Names(b"evdev", b"pc105", b"us", None, None)), 0)
    written = made and xkb.xkb_keymap_get_as_string(made, 1)
    if not written:
        raise Refused("xkbcommon gave no US layout.")
    return ctypes.string_at(written) + b"\0"  # A few kilobytes for one run, not given back.


class Keyboard:
    """A keyboard plugged into the session at `path`."""

    def __init__(self, path):
        self.line = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.last, self.waiting, self.began = 1, b"", time.monotonic()
        try:
            self.line.settimeout(10)
            self.line.connect(str(path))
            self.plug()
        except BaseException:
            self.line.close()
            raise

    def plug(self):
        """Find the seat, make a keyboard on it and give it its layout."""
        registry = self.new()
        self.line.sendall(message(1, 1, struct.pack("=I", registry)))  # wl_display.get_registry
        offered = {}
        for thing, opcode, body in self.answers():
            if thing == registry and opcode == 0:
                name, length = struct.unpack_from("=II", body)
                offered[body[8:8 + length - 1].decode()] = name
        missing = [one for one in WANTED if one not in offered]
        if missing:
            raise Refused(f"The session offers no {' and no '.join(missing)}.")
        seat, maker, self.keys = self.new(), self.new(), self.new()
        for interface, thing in zip(WANTED, (seat, maker)):
            self.line.sendall(message(registry, 0, struct.pack("=I", offered[interface]) + text(interface) + struct.pack("=II", 1, thing)))
        self.line.sendall(message(maker, 0, struct.pack("=II", seat, self.keys)))
        keymap = layout()
        with tempfile.TemporaryFile() as file:
            file.write(keymap)
            file.flush()
            # The file itself goes beside the message, as Wayland passes one.
            socket.send_fds(self.line, [message(self.keys, 0, struct.pack("=II", 1, len(keymap)))], [file.fileno()])
            self.answers()  # It has been read before it goes.

    def new(self):
        self.last += 1
        return self.last

    def answers(self):
        """Every event up to the answer to one more question, so all that was sent before has been taken. An error raises."""
        asked = self.new()
        self.line.sendall(message(1, 0, struct.pack("=I", asked)))  # wl_display.sync
        got = []
        while True:
            while len(self.waiting) >= 8:
                thing, opcode, size = struct.unpack_from("=IHH", self.waiting)
                if len(self.waiting) < size:
                    break
                body, self.waiting = self.waiting[8:size], self.waiting[size:]
                if (thing, opcode) == (1, 0):
                    raise Refused(f"The session refused a request: {body[12:].rstrip(bytes(1)).decode(errors='replace')}")
                if thing == asked:
                    return got
                got.append((thing, opcode, body))
            more = self.line.recv(65536)
            if not more:
                raise Refused("The session closed the keyboard's line.")
            self.waiting += more

    def stroke(self, code, down):
        now = int((time.monotonic() - self.began) * 1000) & 0xFFFFFFFF
        self.line.sendall(message(self.keys, 1, struct.pack("=III", now, code, int(down))))

    def press(self, key):
        """One press and release, with what the name holds held around it."""
        held, code = split(key)
        bits = 0
        for one in held:
            self.stroke(HELD[one][0], True)
            bits |= HELD[one][1]
        if held:
            self.line.sendall(message(self.keys, 2, struct.pack("=IIII", bits, 0, 0, 0)))
        self.stroke(code, True)
        self.answers()
        time.sleep(0.04)
        self.stroke(code, False)
        for one in reversed(held):
            self.stroke(HELD[one][0], False)
        if held:
            self.line.sendall(message(self.keys, 2, struct.pack("=IIII", 0, 0, 0, 0)))
        self.answers()

    def close(self):
        self.line.close()


def leaves(tree):
    """Every window in what sway tells of its tree."""
    if tree.get("pid") and not tree.get("nodes") and tree.get("type") in ("con", "floating_con"):
        yield tree
    for inside in (*tree.get("nodes", ()), *tree.get("floating_nodes", ())):
        yield from leaves(inside)


class Session:
    """What the running desktop tells and does."""

    def __init__(self, room, xwayland):
        self.room, self.xwayland, self.keyboard = room, xwayland, None

    def tell(self, *words):
        """One swaymsg command. Returns what sway answers; its refusal raises."""
        done = subprocess.run(["swaymsg", "--raw", *words], capture_output=True, text=True, timeout=30, check=False)
        if done.returncode != 0:
            raise Refused(f"sway refused {' '.join(words)!r}: {done.stdout.strip()} {done.stderr.strip()}")
        return json.loads(done.stdout) if done.stdout.strip() else None

    def windows(self):
        return list(leaves(self.tell("--type", "get_tree")))

    def window(self, pid, title):
        """The window of this process whose title holds `title`, or None."""
        return next((one for one in self.windows() if one["pid"] == pid and title in (one.get("name") or "")), None)

    def focused(self):
        return next((one for one in self.windows() if one.get("focused")), None)

    def attend(self, number):
        """Give this window the keyboard, and see that it has it."""
        for _ in range(25):
            front = self.focused()
            if front and front["id"] == number:
                return
            self.tell(f"[con_id={number}] focus")
            time.sleep(0.2)
        raise Refused(f"The window did not take the keyboard; it is with {front and (front['pid'], front['name'])}.")


def refusal(system, which):
    """Why no session can be started here, or None."""
    if system != "linux":
        return "A Wayland session is made on Linux only."
    missing = [tool for tool in TOOLS if not which(tool)]
    return f"Not on the path: {', '.join(missing)}." if missing else None


@contextlib.contextmanager
def session(xwayland):
    """A desktop of its own. While it is open, this process's environment names it and no other."""
    room = Path(tempfile.mkdtemp(prefix="liminal-wayland-"))
    room.chmod(0o700)
    before = dict(os.environ)
    process = keyboard = None
    try:
        config, log = room / "config", room / "sway.log"
        config.write_text(CONFIG.format(x="enable" if xwayland else "disable"), encoding="utf-8")
        for name in ("DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "SWAYSOCK", "I3SOCK"):
            os.environ.pop(name, None)
        os.environ.update(XDG_RUNTIME_DIR=str(room), WLR_BACKENDS="headless", WLR_LIBINPUT_NO_DEVICES="1", WLR_RENDERER="pixman", XDG_SESSION_TYPE="wayland")
        with log.open("wb") as out:
            process = subprocess.Popen(["sway", "--config", str(config)], stdout=out, stderr=subprocess.STDOUT)

        def found(pattern):
            deadline = time.monotonic() + 30
            while time.monotonic() < deadline and process.poll() is None:
                paths = [path for path in sorted(room.glob(pattern)) if not path.name.endswith(".lock")]
                if paths:
                    return paths[0]
                time.sleep(0.1)
            raise Refused(f"sway did not start (it ended with {process.poll()}): {log.read_text(errors='replace')[-2000:]}")

        os.environ["SWAYSOCK"] = str(found("sway-ipc.*.sock"))
        wayland = found("wayland-*")
        os.environ["WAYLAND_DISPLAY"] = wayland.name
        desktop = Session(room, xwayland)
        if xwayland:
            # sway knows the X display's number, and tells it to what it starts itself.
            told = room / "display"
            desktop.tell(f"exec printf %s \"$DISPLAY\" > {told}.new && mv {told}.new {told}")
            os.environ["DISPLAY"] = found("display").read_text(encoding="utf-8")
            if not os.environ["DISPLAY"]:
                raise Refused("sway started no Xwayland.")
        desktop.keyboard = keyboard = Keyboard(wayland)
        yield desktop
    finally:
        if keyboard:
            keyboard.close()
        if process:
            process.terminate()
            try:
                process.wait(timeout=15)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=15)
        os.environ.clear()
        os.environ.update(before)
        shutil.rmtree(room, ignore_errors=True)
