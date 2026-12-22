"""Measure what POOLNET costs at rest in the packaged Linux app, beside the mall in the same run.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, on a data
folder made for the run; nothing names a script, and nothing caps its frames. One process is
taken through five states with the first keys of fixtures/packaged-poolnet.json, the ones
packaged_poolnet_linux.py sends: the mall as it starts, the World Directory, the sanctuary at
rest, a focus session counting on screen, and the writing room at rest with that session
still running. Each state is held still while it is read from /proc three times, two seconds
a time: processor time, split into the software drawing threads and everything else, and
resident memory. The middle reading is reported with the lowest and the highest.

poolnet_load_sample.py makes the same reading on the source scene, where a script can hold
each state and count the frames drawn. Nothing can count frames from outside the packaged
app, so this reads only what the system says the process used.

Reported, never judged, because they belong to the machine: every number. On a computer
with a graphics card the drawing threads would not exist, so their share says nothing about
one.

Judged, because it compares two readings of one process on one machine: each of the three
POOLNET states at rest must use less than half the processor time the mall used. A room at
rest that is drawn as often as the mall, which is what the source measurement found before
the application was changed to draw POOLNET only when something on it changes, costs about
as much as the mall and fails this. So does a mall that used no processor time at all,
because then nothing was compared.

The run also fails if a key is not delivered as named, if a step that should save does not,
if any other step writes the profile, if the app ends by itself, does not close when its
window is asked to, leaves its writer lease, or prints an error.

Linux only, software drawing on a hosted runner's virtual display. No graphics card,
battery, Raspberry Pi, Windows or macOS is measured, and nobody hears a sound: the Play
button is never pressed.
"""
import json
import os
from pathlib import Path
import shutil
import statistics
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_poolnet_expect as expect

READINGS = 3
SHARE = 0.5  # A POOLNET state at rest must use less than this share of what the mall used.
STILL = 1.0  # Seconds a state is left alone before its first reading.
# The state that follows each of these steps of the fixture's first run; the mall comes before any key.
AFTER = {"open the World Directory": "directory", "open the sanctuary": "sanctuary",
         "start a focus session": "counting", "open the writing room": "writing"}
STATES = ("mall", *AFTER.values())
AT_REST = ("sanctuary", "counting", "writing")
WHAT = ("all", "app", "drawing", "rss", "own")


def route():
    """The fixture's first steps, up to the last state read."""
    steps = expect.FIXTURE["first"]
    names = [step["name"] for step in steps]
    assert all(name in names for name in AFTER), [name for name in AFTER if name not in names]
    steps = steps[:max(names.index(name) for name in AFTER) + 1]
    assert all("key" in step and "times" in step for step in steps), "Only pressed keys lead to the states read here."
    return steps


def table(readings):
    """{state: {what: [middle, lowest, highest]}} from {state: [reading, ...]}."""
    result = {}
    for state, rows in readings.items():
        rows = [dict(row, all=row["app"] + row["drawing"]) for row in rows]
        result[state] = {what: [round(float(pick([row[what] for row in rows])), 1) for pick in (statistics.median, min, max)] for what in WHAT}
    return result


def problems(found):
    """What the judged rule has against a table; empty when it has nothing."""
    mall = found["mall"]["all"][0]
    if mall <= 0:
        return ["the mall used no processor time, so nothing was compared with it"]
    return [f"{state} at rest used {found[state]['all'][0]} percent of one core, which is not under half of the mall's {mall}"
            for state in AT_REST if found[state]["all"][0] >= SHARE * mall]


def lines(found):
    yield "PACKAGED_POOLNET_REST, one process, three readings a state, middle (lowest to highest). Processor: percent of one core."
    yield f"{'state':<10} {'all':>22} {'application':>22} {'software drawing':>22} {'resident MiB':>24} {'its own MiB':>24}"
    for state, row in found.items():
        cells = [f"{mid} ({low} to {high})" for mid, low, high in row.values()]
        yield f"{state:<10} {cells[0]:>22} {cells[1]:>22} {cells[2]:>22} {cells[3]:>24} {cells[4]:>24}"


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    from packaged_keys_linux import Listener
    from packaged_work_linux import PATIENCE, QUIET, Packaged
    from poolnet_load_sample import read
    steps = route()
    readings = {}
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-poolnet-rest-") as tmp:
        desk = Packaged(str(Path(sys.argv[1]).resolve()), Path(tmp))

        def hold(state):
            desk.at = f"reading {state}"
            time.sleep(STILL)
            rows = []
            for _ in range(READINGS):
                desk.alive()
                rows.append(read(desk.process.pid))
            desk.alive()
            desk.need(desk.saved() == desk.kept, "The saved profile changed while the state was held still.")
            readings[state] = rows
            desk.shot("rest " + state)

        # A bare X server has no window manager to name the close request before the app
        # starts, so this client names it first and stays connected until the run ends.
        first = Listener(None)
        try:
            desk.start()
            hold("mall")
            for number, step in enumerate(steps, 1):
                desk.at = f"step {number}, {step['name']}"
                desk.send(step)
                if "saves" in step:
                    deadline = time.monotonic() + PATIENCE
                    while desk.saved() == desk.kept and desk.process.poll() is None and time.monotonic() < deadline:
                        time.sleep(0.1)
                    time.sleep(QUIET)
                    desk.need(desk.saved() != desk.kept, "Nothing was saved.")
                    desk.kept = desk.saved()
                else:
                    time.sleep(QUIET)
                    desk.need(desk.saved() == desk.kept, "The saved profile changed.")
                desk.alive()
                if step["name"] in AFTER:
                    hold(AFTER[step["name"]])
            desk.close()
        finally:
            if desk.process is not None and desk.process.poll() is None:
                desk.process.kill()
                desk.process.wait(timeout=30)
            first.close()
        text = desk.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, text[-3000:]
        keys = desk.keys
    found = table(readings)
    assert tuple(found) == STATES, list(found)
    for line in lines(found):
        print(line)
    wrong = problems(found)
    assert not wrong, "; ".join(wrong)
    print("GODOT_PACKAGED_POOLNET_REST_OK " + json.dumps({
        "keys": keys, "states": len(found), "readings": READINGS,
        "processor": {state: row["all"][0] for state, row in found.items()},
        "resident_mib": {state: row["rss"][0] for state, row in found.items()}}))


if __name__ == "__main__":
    main()
