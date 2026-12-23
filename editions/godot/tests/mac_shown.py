"""Count the pictures one macOS process hands over to be shown, for packaged_poolnet_rest_macos.py.

macOS keeps no list of them that a test may read without being allowed to record the screen. So a
small library, mac_shown.c, is built on the runner with Apple's own compiler and loaded beside the
app by DYLD_INSERT_LIBRARIES. It wraps the two calls that end a picture and adds one to a number in
a file of this run's own folder. The app's files are not touched, its signature allows this (it has
none that names a maker), and only this one measurement starts the app that way: every key journey
runs it as shipped.

Before the app starts, a second program hands over a number of pictures it states itself, and the
count must be exactly that.
"""
from pathlib import Path
import struct
import subprocess

HERE = Path(__file__).resolve().parent
WAYS = ("gl", "metal")  # In the order of the two numbers in the file.
NUMBERS = struct.Struct("=2Q")


class Shown:
    """The library, built in `folder`, and the file it counts in."""

    def __init__(self, folder):
        self.folder = folder
        self.library, self.program = folder / "mac_shown.dylib", folder / "mac_shown_known"

    def build(self):
        self.compile("-dynamiclib", "-o", str(self.library), str(HERE / "mac_shown.c"), "-lobjc", "-framework", "AppKit", "-framework", "QuartzCore")
        self.compile("-fobjc-arc", "-Wno-deprecated-declarations", "-o", str(self.program), str(HERE / "mac_shown_known.m"),
                     "-framework", "AppKit", "-framework", "Metal", "-framework", "QuartzCore")

    def compile(self, *arguments):
        done = subprocess.run(["clang", "-O1", *arguments], capture_output=True, text=True, timeout=120)
        assert done.returncode == 0, f"clang could not build the count of pictures: {done.stderr[-2000:]}"

    def file(self, name):
        """A new file of two zeros, and what a program needs in its environment to count in it."""
        path = self.folder / name
        path.write_bytes(NUMBERS.pack(0, 0))
        return path, {"DYLD_INSERT_LIBRARIES": str(self.library), "LIMINAL_SHOWN": str(path)}

    def problem(self, env):
        """What is wrong with the count of the known pictures, or empty; and what was handed over and counted."""
        path, more = self.file("known")
        done = subprocess.run([str(self.program)], env={**env, **more}, capture_output=True, text=True, timeout=60)
        said = done.stdout.split()
        if done.returncode or len(said) != 2:
            return f"The program with the known pictures stopped: {done.returncode}, {done.stderr[-2000:]!r}.", {}
        gave, counted = dict(zip(WAYS, map(int, said))), counts(path)
        told = {"handed over": gave, "counted": counted}
        if not any(gave.values()):
            return "This Mac let the known pictures be handed over in neither way.", told
        return ("" if gave == counted else f"{gave} pictures were handed over and {counted} were counted."), told


def counts(path):
    """How many pictures so far, each way."""
    return dict(zip(WAYS, NUMBERS.unpack(path.read_bytes())))


def one_way(readings):
    """The readings with the pictures of the one way the app hands them over, as `shown`, and which way that is.
    OpenGL is Godot's own on a Mac; where it is drawn through Metal, only the other number moves."""
    way = "gl" if any(row["gl"] for rows in readings.values() for row in rows) else "metal"
    return {state: [{**{what: value for what, value in row.items() if what not in WAYS}, "shown": row[way]} for row in rows]
            for state, rows in readings.items()}, way
