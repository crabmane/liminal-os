"""Measure what POOLNET costs at rest in the packaged Windows app, beside the mall in the same run.

The argument is the packaged app's own executable. Run only on a disposable Windows desktop,
with LIMINAL_DISPOSABLE_DESKTOP=1: the keys are real, and Windows gives them to whichever
window has the keyboard. The app is started as shipped, in a window, on folders made for the
run; nothing names a script, and nothing caps its frames.

This is packaged_poolnet_rest.py's measurement, and its route, its five states, its three
readings a state and its one judged rule are that file's own: the mall as it starts, the
World Directory, the sanctuary at rest, a focus session counting on screen, and the writing
room at rest with that session still running, reached with the first keys of
fixtures/packaged-poolnet.json. Each of the three POOLNET states at rest must use less than
half the processor time the mall used in the same process, and a mall that used none fails,
because then nothing was compared. Every number is printed before that is judged, and none
is judged by its size.

What differs is where the numbers come from. Linux reads /proc. Here Windows is asked, on a
handle opened on the app's process for reading only: GetProcessTimes for the processor time
the process has used so far, in the kernel and outside it, on all its threads together, and
K32GetProcessMemoryInfo for its working set and its private bytes. The threads are not
read one by one, so the time is not split into drawing and everything else as it is on
Linux. A reading covers two seconds; Windows counts processor time in steps of about a
sixtieth of a second.

Frames are counted too. Linux asks the display server what was drawn in the window. Here
dxgi_presents.py has Windows write down each picture a process hands over to be shown, from
before the app starts until it has ended, and the pictures between the two ends of a reading
are the reading's. Each state at rest must hand over less than half as many as the mall. A mall
that handed over none fails, and so does a focus session counting on screen, whose clock
changes every second: then the count saw nothing.

The app, its two folders, its start, its keys and its closing are packaged_work_windows.py's,
and each step is held to packaged_clock_windows.py's rules for POOLNET: a step the fixture
gives no "saves" must leave the profile byte for byte, and a step that saves must save
exactly what the fixture says. A state held still must not write the profile either. The
close must end the app by itself with its writer lease released and the profile as it was,
and the app's log must hold no error.

Windows x64 only, on a hosted runner's desktop, with whatever draws for the app there. No
graphics card, battery or macOS is measured, a picture handed over is not known to have been
seen, and nobody hears a sound: the Play button is never pressed.
"""
import ctypes
import json
import os
from pathlib import Path
import shutil
import statistics
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dxgi_presents as presents
import packaged_clock_windows as clock
import packaged_keys_windows as base
import packaged_poolnet_expect as expect
import packaged_poolnet_rest as rest
import packaged_work_windows as journeys

WORD = "poolnet-rest"
WINDOW = 2.0  # Seconds one reading covers, as on Linux.
WHAT = ("all", "rss", "own")
MIB = 1024 * 1024
TICKS = 10_000_000  # Windows counts a process's time in tenths of a microsecond.
READ_ONLY = 0x0400 | 0x0010  # PROCESS_QUERY_INFORMATION and PROCESS_VM_READ.


class FILETIME(ctypes.Structure):
    _fields_ = [("dwLowDateTime", ctypes.c_uint32), ("dwHighDateTime", ctypes.c_uint32)]


class COUNTERS(ctypes.Structure):
    # PROCESS_MEMORY_COUNTERS_EX: two DWORDs, then nine SIZE_Ts.
    _fields_ = [("cb", ctypes.c_uint32), ("PageFaultCount", ctypes.c_uint32),
                *[(name, ctypes.c_size_t) for name in (
                    "PeakWorkingSetSize", "WorkingSetSize", "QuotaPeakPagedPoolUsage", "QuotaPagedPoolUsage",
                    "QuotaPeakNonPagedPoolUsage", "QuotaNonPagedPoolUsage", "PagefileUsage", "PeakPagefileUsage",
                    "PrivateUsage")]]


if os.name == "nt":
    OpenProcess = base.bind(base.kernel32, "OpenProcess", base.HANDLE, base.wintypes.DWORD, base.wintypes.BOOL, base.wintypes.DWORD)
    CloseHandle = base.bind(base.kernel32, "CloseHandle", base.wintypes.BOOL, base.HANDLE)
    GetProcessTimes = base.bind(base.kernel32, "GetProcessTimes", base.wintypes.BOOL, base.HANDLE, *[ctypes.POINTER(FILETIME)] * 4)
    GetProcessMemoryInfo = base.bind(base.kernel32, "K32GetProcessMemoryInfo", base.wintypes.BOOL, base.HANDLE,
                                     ctypes.POINTER(COUNTERS), base.wintypes.DWORD)


def count(part):
    """A FILETIME's two halves as one number."""
    return part.dwHighDateTime << 32 | part.dwLowDateTime


def refused(what):
    return OSError(ctypes.get_last_error(), f"Windows would not {what}.")


def opened(pid):
    handle = OpenProcess(READ_ONLY, False, pid)
    if not handle:
        raise refused("open the app's process for reading")
    return handle


def spent(handle):
    """Seconds of processor time the process has used so far, in the kernel and outside it, on all its threads."""
    made, ended, kernel, user = FILETIME(), FILETIME(), FILETIME(), FILETIME()
    if not GetProcessTimes(handle, *[ctypes.byref(part) for part in (made, ended, kernel, user)]):
        raise refused("say how much processor time the app has used")
    return (count(kernel) + count(user)) / TICKS


def memory(handle):
    """Memory in MiB: the working set, and the private bytes that belong to this process alone."""
    counters = COUNTERS()
    counters.cb = ctypes.sizeof(COUNTERS)
    if not GetProcessMemoryInfo(handle, ctypes.byref(counters), counters.cb):
        raise refused("say how much memory the app holds")
    return counters.WorkingSetSize / MIB, counters.PrivateUsage / MIB


def read(handle):
    """One reading: percent of one core over the window, memory at its end, and when it began and ended by the clock Windows writes events with."""
    since = time.time()
    began, first = time.monotonic(), spent(handle)
    time.sleep(WINDOW)
    last, elapsed = spent(handle), time.monotonic() - began
    until = time.time()
    whole, own = memory(handle)
    return {"all": 100 * (last - first) / elapsed, "rss": whole, "own": own, "between": (since, until)}


class Meter:
    """One handle on the app's process, read until it is closed."""

    def __init__(self, pid):
        self.handle = opened(pid)

    def read(self):
        return read(self.handle)

    def close(self):
        CloseHandle(self.handle)


def measure(desk, steps, meter=Meter):
    """Start the app, read the mall, take the steps, read each state they lead to, and close the app:
    {state: [reading, ...]}."""
    readings = {}
    try:
        desk.start()
        gauge = desk.checked(meter, desk.process.pid)
        try:
            def hold(state):
                desk.at = f"reading {state}"
                time.sleep(rest.STILL)
                rows = []
                for _ in range(rest.READINGS):
                    desk.alive()
                    rows.append(desk.checked(gauge.read))
                desk.alive()
                desk.need(desk.settled() == desk.kept, "The saved profile changed while the state was held still.")
                readings[state] = rows
                desk.shot("rest " + state)

            hold("mall")
            for number, step in enumerate(steps, 1):
                desk.take(number, step)
                if step["name"] in rest.AFTER:
                    hold(rest.AFTER[step["name"]])
        finally:
            gauge.close()
        desk.close()
    finally:
        if desk.process and desk.process.poll() is None:
            desk.process.kill()
            desk.process.wait(timeout=30)
    return readings


def with_frames(readings, found):
    """The readings with the pictures handed over a second during each, in place of when it was."""
    return {state: [{**{what: row[what] for what in WHAT}, "shown": presents.shown(found, *row["between"])} for row in rows]
            for state, rows in readings.items()}


def problems(found):
    """What the judged rules have against a table: the two on use and on drawing, and a count that saw nothing."""
    blind = [] if found["counting"]["shown"][0] > 0 else ["no picture was counted while a clock ran on screen, so the count saw nothing"]
    return rest.problems(found) + rest.shown_problems(found) + blind


def table(readings):
    """{state: {what: [middle, lowest, highest]}} from {state: [reading, ...]}."""
    return {state: {what: [round(float(pick([row[what] for row in rows])), 1) for pick in (statistics.median, min, max)] for what in rows[0]}
            for state, rows in readings.items()}


def lines(found):
    yield "PACKAGED_POOLNET_REST_WINDOWS, one process, three readings a state, middle (lowest to highest). Processor: percent of one core. Pictures: handed over to be shown, a second."
    yield f"{'state':<10} {'processor':>24} {'working set MiB':>24} {'private MiB':>24} {'pictures a second':>24}"
    for state, row in found.items():
        cells = [f"{mid} ({low} to {high})" for mid, low, high in row.values()]
        yield f"{state:<10} {cells[0]:>24} {cells[1]:>24} {cells[2]:>24} {cells[3]:>24}"


def refusal(system, switch, arguments):
    """Why this run may not start, or None. Real keys go to whatever has the keyboard, so the desktop must be named disposable."""
    if system != "nt" or switch != "1" or len(arguments) != 1 or not Path(arguments[0]).is_file():
        return "Run on a disposable Windows desktop: set LIMINAL_DISPOSABLE_DESKTOP=1 and give the packaged app's executable."
    return None


def main():
    stopped = refusal(os.name, os.environ.get("LIMINAL_DISPOSABLE_DESKTOP"), sys.argv[1:])
    if stopped:
        raise SystemExit(stopped)
    # Step names and window titles are not all ASCII, and a Windows console may not be able to say them.
    sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
    steps = rest.route()
    for step in steps:
        clock.Sanctuary.presses(expect, step)  # A key this run cannot press stops it before the app starts.
    desktop = journeys.Windows()
    desktop.prepare()
    if journeys.SHOTS:
        Path(journeys.SHOTS).mkdir(parents=True, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="liminal-packaged-poolnet-rest-")
    try:
        (Path(tmp) / "app").mkdir()
        (Path(tmp) / "trace").mkdir()
        desk = clock.Sanctuary(str(Path(sys.argv[1]).resolve()), Path(tmp) / "app", WORD, expect, desktop)
        trace = presents.Trace(Path(tmp) / "trace")
        trace.start()
        try:
            readings = measure(desk, steps)
        finally:
            trace.stop()
        handed = trace.calls(desk.process.pid)
        text = desk.logged()
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        keys, saves = desk.keys, desk.saves
    finally:
        # The app has ended. Windows may hold a file a moment longer, so the folder gets a few tries.
        for _ in range(75):
            shutil.rmtree(tmp, ignore_errors=True)
            if not Path(tmp).exists():
                break
            time.sleep(0.2)
    assert not Path(tmp).exists(), f"The run's folder could not be removed: {sorted(str(path) for path in Path(tmp).rglob('*'))[:20]}"
    print("PACKAGED_POOLNET_REST_WINDOWS_EVENTS " + json.dumps(presents.kinds(handed)))
    found = table(with_frames(readings, handed))
    assert tuple(found) == rest.STATES, list(found)
    for line in lines(found):
        print(line)
    sys.stdout.flush()
    wrong = problems(found)
    assert not wrong, "; ".join(wrong)
    print("GODOT_PACKAGED_POOLNET_REST_WINDOWS_OK " + json.dumps({
        "keys": keys, "saves": saves, "states": len(found), "readings": rest.READINGS,
        "processor": {state: row["all"][0] for state, row in found.items()},
        "working_set_mib": {state: row["rss"][0] for state, row in found.items()},
        "pictures_a_second": {state: row["shown"][0] for state, row in found.items()}}))


if __name__ == "__main__":
    main()
