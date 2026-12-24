"""Count the pictures one Windows process hands over to be shown, from outside it.

An app that draws through Direct3D, as Godot's does where there is no OpenGL driver, gives each
finished picture to DXGI with one call, Present. Windows can write such calls down: DXGI is an
event provider of its own, and every line names the process and the time. The two programs used
here come with Windows, `logman` to start and stop the writing and `tracerpt` to turn the file
into a table. Nothing is put into the app, asked of it or sent to it.

A line is a picture handed over, not one seen: Windows may show the same picture again or skip
one. Pictures drawn through OpenGL itself never pass DXGI, and count as none. Starting a trace
needs an administrator, which a hosted runner is.
"""
import collections
import csv
import json
import os
from pathlib import Path
import subprocess

PROVIDER = "Microsoft-Windows-DXGI"
# The start of Present, and of the call that shows a picture on several planes at once.
SHOWS = (42, 55)
# The provider's word for its plain events, those two among them; the rest of what it can tell is not asked for.
EVENTS = "0x2"
# Windows counts tenths of a microsecond since 1601; Python counts seconds since 1970.
TICKS, SINCE_1601 = 10_000_000, 11_644_473_600


def command(name):
    """One of Windows' own programs, by its full path: never one of that name from another folder."""
    return str(Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / name)


def run(*words):
    done = subprocess.run(words, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
    if done.returncode:
        raise OSError(done.returncode, f"{Path(words[0]).name} did not do its work: {(done.stdout + done.stderr).strip()[-600:]}")


class Trace:
    """What every process hands to DXGI, from `start` to `stop`. Only `calls` reads it, for one process."""

    def __init__(self, folder, name="liminal-frames"):
        self.name, self.raw, self.told, self.on = name, Path(folder) / (name + ".etl"), Path(folder) / (name + ".csv"), False

    def start(self):
        run(command("logman.exe"), "start", self.name, "-p", PROVIDER, EVENTS, "0x5", "-o", str(self.raw), "-ets")
        self.on = True

    def stop(self):
        if self.on:
            self.on = False
            run(command("logman.exe"), "stop", self.name, "-ets")

    def calls(self, pid):
        assert not self.on, "The trace is read once it has ended."
        run(command("tracerpt.exe"), str(self.raw), "-o", str(self.told), "-of", "CSV", "-y")
        found = calls(self.told.read_bytes(), pid)
        if not found:
            # The run fails on this later, and nobody can ask that machine again: say what the table held.
            print(f"No line of process {pid} in the table, which begins: " + json.dumps([line[:300] for line in lines(self.told.read_bytes())[:6]]))
        return found


def lines(told):
    text = told.decode("utf-16") if told[:2] in (b"\xff\xfe", b"\xfe\xff") else told.decode("utf-8-sig", errors="replace")
    return text.splitlines()


def calls(told, pid):
    """[(seconds since 1970, event number), ...] of one process, from the table tracerpt writes."""
    rows = csv.reader(lines(told), skipinitialspace=True)
    names = [name.strip() for name in next(rows, [])]
    places = {name: names.index(name) for name in ("Event Name", "Event ID", "PID", "Clock-Time") if name in names}
    if len(places) != 4:
        raise ValueError(f"The table has no column for one of the four things read from it: {names}")
    found = []
    for row in rows:
        if len(row) > max(places.values()) and row[places["Event Name"]].strip().startswith(PROVIDER) and int(row[places["PID"]].strip(), 0) == pid:
            found.append((int(row[places["Clock-Time"]]) / TICKS - SINCE_1601, int(row[places["Event ID"]])))
    return found


def shown(found, began, ended):
    """Pictures handed over a second, between two moments."""
    assert ended > began, (began, ended)
    return sum(number in SHOWS and began <= at < ended for at, number in found) / (ended - began)


def kinds(found):
    """How often each event of the process was written down, for whoever reads the run."""
    return {str(number): times for number, times in sorted(collections.Counter(number for _at, number in found).items())}
