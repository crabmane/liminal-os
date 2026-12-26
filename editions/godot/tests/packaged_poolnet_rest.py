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
each state and count the frames drawn. Nothing can ask the packaged app how many frames it
made. What it put on its window can be counted from outside: during each reading a second X
client (x11_drawn.py) has the display server report every rectangle drawn in the app's
window, and the rectangles of a reading add up to a number of whole windows drawn a second.
The app draws by putting one finished picture on its whole window, so that number is the
pictures it showed. It cannot tell a new picture from the same one shown again. Before the
app starts, the counter must count a drawing of this run's own exactly, on this display.

Reported, never judged, because they belong to the machine: every number. On a computer
with a graphics card the drawing threads would not exist, so their share says nothing about
one, and a graphics card may put pictures on a window in a way this display server never
sees.

Judged, because each compares two readings of one process on one machine: each of the three
POOLNET states at rest must use less than half the processor time the mall used, and must
have its window drawn less than half as often as the mall's. A room at rest that is drawn as
often as the mall, which is what the source measurement found before the application was
changed to draw POOLNET only when something on it changes, costs about as much as the mall
and fails both. So does a mall that used no processor time at all, or whose window was not
drawn at all, because then nothing was compared.

The run also fails if a key is not delivered as named, if a step that should save does not,
if any other step writes the profile, if the app ends by itself, does not close when its
window is asked to, leaves its writer lease, or prints an error, if the counter miscounts
its own drawing, or if the app's window is not wholly in view when the counting begins. Before
measurement, the drawing observer requires bounded stable whole-visible
geometry and the running app's PID. Its registration briefly isolates the
initial DAMAGE report from live app paints. No grab or retry occurs during
a measured interval, and geometry changes during the readings fail.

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
# Read beside them where a display server can be asked: whole windows drawn a second, and the rectangles they came in.
SHOWN = ("shown", "pieces")
# The drawing the counter must count exactly before the app is read: a window's width and height, whole windows, left halves.
KNOWN = (400, 300, 30, 10)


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
    counted = {what in row for rows in readings.values() for row in rows for what in SHOWN}
    assert len(counted) <= 1, "Some readings counted what was drawn and some did not."
    if counted == {True}:
        for state, rows in readings.items():
            result[state].update({what: [round(float(pick([row[what] for row in rows])), 1) for pick in (statistics.median, min, max)] for what in SHOWN})
    return result


def problems(found):
    """What the judged rule has against a table; empty when it has nothing."""
    mall = found["mall"]["all"][0]
    if mall <= 0:
        return ["the mall used no processor time, so nothing was compared with it"]
    return [f"{state} at rest used {found[state]['all'][0]} percent of one core, which is not under half of the mall's {mall}"
            for state in AT_REST if found[state]["all"][0] >= SHARE * mall]


def shown_problems(found):
    """What the judged rule on drawing has against a table that counted it; empty when it has nothing."""
    mall = found["mall"]["shown"][0]
    if mall <= 0:
        return [f"the mall's window was drawn {mall} times a second, so nothing was compared with it"]
    return [f"{state} at rest had its window drawn {found[state]['shown'][0]} times a second, which is not under half of the mall's {mall}"
            for state in AT_REST if found[state]["shown"][0] >= SHARE * mall]


def counter_problem(known):
    """What is wrong with the counter's count of its own drawing, KNOWN; empty when it counted it exactly."""
    want = {"whole": True, "after": {"rectangles": KNOWN[2] + KNOWN[3], "windows": KNOWN[2] + KNOWN[3] / 2}, "still": {"rectangles": 0, "windows": 0.0}}
    return "" if known == want else f"The counter drew {want} and counted {known}."


def lines(found):
    counted = all("shown" in row for row in found.values())
    yield ("PACKAGED_POOLNET_REST, one process, three readings a state, middle (lowest to highest). Processor: percent of one core."
           + (" Window drawn: whole windows a second as the display server saw them, and the rectangles they came in." if counted else ""))
    yield (f"{'state':<10} {'all':>22} {'application':>22} {'software drawing':>22} {'resident MiB':>24} {'its own MiB':>24}"
           + (f" {'window drawn a second':>24} {'in rectangles a second':>24}" if counted else ""))
    for state, row in found.items():
        cells = [f"{mid} ({low} to {high})" for mid, low, high in row.values()]
        yield (f"{state:<10} {cells[0]:>22} {cells[1]:>22} {cells[2]:>22} {cells[3]:>24} {cells[4]:>24}"
               + (f" {cells[5]:>24} {cells[6]:>24}" if counted else ""))


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    from packaged_keys_linux import Listener
    from packaged_work_linux import PATIENCE, QUIET, Packaged
    from poolnet_load_sample import read
    from x11_drawn import geometry_whole, paint, ready_drawn
    steps = route()
    known = paint(*KNOWN)
    print("PACKAGED_POOLNET_REST_COUNTER " + json.dumps({"drew": {"whole": KNOWN[2], "halves": KNOWN[3]}, "counted": known}, sort_keys=True))
    sys.stdout.flush()
    assert not counter_problem(known), counter_problem(known)
    readings = {}
    eyes = {}
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-poolnet-rest-") as tmp:
        desk = Packaged(str(Path(sys.argv[1]).resolve()), Path(tmp))

        def hold(state):
            desk.at = f"reading {state}"
            time.sleep(STILL)
            rows = []
            for number in range(READINGS):
                desk.alive()
                counter = eyes["drawn"]
                before = counter.geometry()
                desk.need(before == counter.initial_geometry and geometry_whole(before, desk.ear.window, desk.process.pid),
                          "Window geometry changed before a reading: " + json.dumps({"initial": counter.initial_geometry, "before": before}))
                counter.read()  # What was drawn before this reading is not counted in it.
                began = time.monotonic()
                row = read(desk.process.pid)
                seen = counter.read()
                elapsed = time.monotonic() - began
                after = counter.geometry()
                print("PACKAGED_POOLNET_REST_GEOMETRY " + json.dumps({"state": state, "reading": number + 1,
                      "before": before, "after": after}, sort_keys=True), flush=True)
                desk.alive()
                desk.need(after == before and geometry_whole(after, desk.ear.window, desk.process.pid),
                          "Window geometry changed during a reading; no measurement retry.")
                rows.append(dict(row, shown=seen["windows"] / elapsed, pieces=seen["rectangles"] / elapsed))
            desk.alive()
            desk.need(desk.saved() == desk.kept, "The saved profile changed while the state was held still.")
            readings[state] = rows
            desk.shot("rest " + state)

        # A bare X server has no window manager to name the close request before the app
        # starts, so this client names it first and stays connected until the run ends.
        first = Listener(None)
        try:
            desk.start()
            try:
                eyes["drawn"], geometry = ready_drawn(desk.ear.window, desk.process.pid, desk.alive)
            except AssertionError as wrong:
                desk.need(False, str(wrong))
            print("PACKAGED_POOLNET_REST_READY " + json.dumps(geometry, sort_keys=True), flush=True)
            desk.need(eyes["drawn"].whole, "The app's window was not wholly in view when the counting began.")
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
            if "drawn" in eyes:
                eyes["drawn"].close()
        text = desk.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, text[-3000:]
        keys = desk.keys
    found = table(readings)
    assert tuple(found) == STATES, list(found)
    for line in lines(found):
        print(line)
    wrong = problems(found) + shown_problems(found)
    assert not wrong, "; ".join(wrong)
    print("GODOT_PACKAGED_POOLNET_REST_OK " + json.dumps({
        "keys": keys, "states": len(found), "readings": READINGS,
        "processor": {state: row["all"][0] for state, row in found.items()},
        "resident_mib": {state: row["rss"][0] for state, row in found.items()},
        "window_drawn_a_second": {state: row["shown"][0] for state, row in found.items()}}))


if __name__ == "__main__":
    main()
