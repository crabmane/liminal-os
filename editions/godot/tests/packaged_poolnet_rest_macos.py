"""Measure what POOLNET costs at rest in the packaged macOS app, beside the mall in the same run.

The argument is the packaged app's own executable, inside its .app folder. Run only on a
disposable macOS desktop with the US keyboard layout, with LIMINAL_DISPOSABLE_DESKTOP=1: the
keys are real, and macOS gives them to whichever app is in front.

This is packaged_poolnet_rest_windows.py's measurement: its route, its five states, its three
readings of two seconds each, its table and its one judged rule, taken by the same code. Each of
the three POOLNET states at rest must use less than half the processor time the mall used in the
same process, and a mall that used none fails, because then nothing was compared. Every number is
printed before that is judged, and none is judged by its size.

The pictures the app hands over to be shown are counted beside that by mac_shown.py, which says how.
Each POOLNET state at rest must hand over less than half as many a second as the mall, and a count
that saw nothing while a clock ran on screen fails.

The numbers come from macOS: proc_pid_rusage gives the processor time the app's process has used
so far, in the kernel and outside it, on all its threads, its resident memory, and the footprint
macOS itself charges it with. The time is counted in the machine's own ticks, which are not
nanoseconds on Apple silicon, so before the app starts this run reads itself while it keeps one
core busy, and what macOS says of it must agree with what Python says of it.

The app, its home folder, its keys and its closing are packaged_journeys_macos.py's, and each
step is held to packaged_clock_windows.py's rules for POOLNET.

What draws for the app on a hosted runner is a virtual machine's display, not a Mac's own screen.
No battery is measured, whether macOS showed a picture it was handed is not known, work the system does for the app in
processes of its own is not seen, and nobody hears a sound: the Play button is never pressed.
"""
import ctypes
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mac_shown
import packaged_journeys_macos as mac
import packaged_poolnet_expect as expect
import packaged_poolnet_rest as rest
import packaged_poolnet_rest_windows as same

WORD = "poolnet-rest"
BUSY = 0.5  # Seconds of one core this run spends to check how macOS counts them.
APART = 0.1  # The part of them by which the two counts may differ.


class USAGE(ctypes.Structure):
    # rusage_info_v0: an identifier of sixteen bytes, then ten 64-bit numbers.
    _fields_ = [("ri_uuid", ctypes.c_uint8 * 16), *[(name, ctypes.c_uint64) for name in (
        "ri_user_time", "ri_system_time", "ri_pkg_idle_wkups", "ri_interrupt_wkups", "ri_pageins", "ri_wired_size",
        "ri_resident_size", "ri_phys_footprint", "ri_proc_start_abstime", "ri_proc_exit_abstime")]]


class TIMEBASE(ctypes.Structure):
    _fields_ = [("numer", ctypes.c_uint32), ("denom", ctypes.c_uint32)]


def system():
    library = ctypes.CDLL("/usr/lib/libSystem.B.dylib", use_errno=True)
    library.proc_pid_rusage.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.POINTER(USAGE)]
    library.mach_timebase_info.argtypes = [ctypes.POINTER(TIMEBASE)]
    return library


class Meter:
    """What macOS says one process has used, read until it is closed; with `pictures`, a file mac_shown.py's library counts in, those too."""

    def __init__(self, pid, library=None, pictures=None):
        self.pid, self.library, self.pictures = pid, library or system(), pictures
        base = TIMEBASE()
        if self.library.mach_timebase_info(ctypes.byref(base)) or not base.denom:
            raise OSError(ctypes.get_errno(), "macOS would not say how long its ticks are.")
        self.tick = base.numer / base.denom / 1e9  # Seconds.
        self.asked()

    def asked(self):
        found = USAGE()
        if self.library.proc_pid_rusage(self.pid, 0, ctypes.byref(found)):
            raise OSError(ctypes.get_errno(), "macOS would not say what the app has used.")
        return found

    def spent(self):
        """Seconds of processor time so far."""
        found = self.asked()
        return (found.ri_user_time + found.ri_system_time) * self.tick

    def read(self):
        """One reading: percent of one core over the window, and memory in MiB at its end."""
        before = self.handed()
        began, first = time.monotonic(), self.spent()
        time.sleep(same.WINDOW)
        last, elapsed = self.spent(), time.monotonic() - began
        after = self.handed()
        found = self.asked()
        return {"all": 100 * (last - first) / elapsed, "rss": found.ri_resident_size / same.MIB, "own": found.ri_phys_footprint / same.MIB,
                **{way: (after[way] - before[way]) / elapsed for way in after}}

    def handed(self):
        """Pictures handed over so far, each way; nothing where they are not counted."""
        return mac_shown.counts(self.pictures) if self.pictures else {}

    def close(self):
        pass


def miscounted(meter, clock=time.process_time):
    """What is wrong with the meter's count of this run's own processor time; empty when it agrees with Python's."""
    first, began = meter.spent(), clock()
    while clock() - began < BUSY:
        pass
    mine, told = clock() - began, meter.spent() - first
    return "" if abs(told - mine) <= APART * mine else f"This run used {mine:.3f} s of processor time and macOS counted {told:.3f} s."


def lines(found):
    yield "PACKAGED_POOLNET_REST_MACOS, one process, three readings a state, middle (lowest to highest). Processor: percent of one core. Pictures: handed over to be shown, a second."
    yield f"{'state':<10} {'processor':>24} {'resident MiB':>24} {'footprint MiB':>24} {'pictures a second':>24}"
    for state, row in found.items():
        yield f"{state:<10} " + " ".join(f"{f'{mid} ({low} to {high})':>24}" for mid, low, high in row.values())


def main():
    stopped = mac.base.refusal(sys.platform, os.environ.get("LIMINAL_DISPOSABLE_DESKTOP"), sys.argv[1:])
    if stopped:
        raise SystemExit(stopped)
    kind = mac.on_mac(same.clock.Sanctuary)
    steps = rest.route()
    for step in steps:
        for events in kind.presses(expect, step):
            mac.command(events)  # A key this run cannot press stops it before the app starts.
    wrong = miscounted(Meter(os.getpid()))
    assert not wrong, wrong
    if mac.journeys.SHOTS:
        Path(mac.journeys.SHOTS).mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="liminal-packaged-poolnet-rest-"))
    try:
        (tmp / "count").mkdir()
        shown = mac_shown.Shown(tmp / "count")
        shown.build()
        wrong, known = shown.problem(os.environ)
        print("PACKAGED_POOLNET_REST_MACOS_COUNTER " + json.dumps(known, sort_keys=True))
        assert not wrong, wrong
        desk = kind(str(Path(sys.argv[1]).resolve()), tmp, WORD, expect, mac.Mac())
        pictures, more = shown.file("app")
        desk.env.update(more)
        readings = same.measure(desk, steps, lambda pid: Meter(pid, pictures=pictures))
        print("PACKAGED_POOLNET_REST_MACOS_PICTURES " + json.dumps(mac_shown.counts(pictures)))
        readings, way = mac_shown.one_way(readings)
        found = same.table(readings)
        text = desk.logged()
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
    finally:
        shutil.rmtree(tmp)
    assert tuple(found) == rest.STATES, list(found)
    for line in lines(found):
        print(line)
    sys.stdout.flush()
    wrong = same.problems(found)
    assert not wrong, "; ".join(wrong)
    print("GODOT_PACKAGED_POOLNET_REST_MACOS_OK " + json.dumps({
        "keys": desk.keys, "saves": desk.saves, "states": len(found), "readings": rest.READINGS,
        "processor": {state: row["all"][0] for state, row in found.items()},
        "handed_over_by": way, "pictures_a_second": {state: row["shown"][0] for state, row in found.items()},
        "footprint_mib": {state: row["own"][0] for state, row in found.items()}}))


if __name__ == "__main__":
    main()
