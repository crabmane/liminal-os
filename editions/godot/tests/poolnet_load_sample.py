"""Measure what POOLNET costs while it is really drawn, next to the mall around it.

poolnet_idle_sample.py samples three states of the headless desktop, which draws nothing.
This starts a private virtual X server and runs the desktop scene on the real X11 display
driver, at the engine's cap of 60 frames a second. One process holds seven states in turn:
the mall, the World Directory, the sanctuary at rest, its ventilation sound playing, the
writing room at rest, a focus session counting on screen, and the World Directory again with
that session still running. Each is held still while two seconds of it are read from /proc.
Three processes are run, each with a new profile and the resting states in another order, and
the middle of the three readings is reported with the lowest and highest. A fourth process,
with its own profile, makes the forty visits below.

Reported, never judged, because they belong to the machine: processor time, split into the
software drawing threads and everything else, and resident memory. On a computer with a
graphics card the drawing threads would not exist, so their share says nothing about one.
The cap of 60 belongs to this measurement; the application sets none.

Judged, because it does not depend on how fast the machine is:

- at rest in POOLNET, with or without the sound or a counting session, the application draws
  at most QUIET frames a second, and each letter typed into the writing room makes it draw
  again (how soon is not measured);
- outside POOLNET nothing changed: the mall and the World Directory, also straight after
  leaving, still draw a frame for every turn of the engine's main loop;
- after forty visits that each play and stop the sound and open the writing room, no more
  objects or nodes are held than after the first ten, no node is orphaned, and the
  engine's own memory has grown by less than one sound buffer;
- only starting the session writes the profile.

The sound goes to the engine's dummy output: it is mixed, not heard. Source scene, debug
engine, Linux only. No packaged app, graphics card, battery or Raspberry Pi is measured.
"""
import json
import os
from pathlib import Path
import shutil
import statistics
import subprocess
import sys
import tempfile
import threading
import time

from contrast_x11_smoke import private_display

PROJECT = Path(__file__).resolve().parents[1]
# A focus session cannot be taken back without a trace, so its two states always come last.
RUNS = (["mall", "directory", "sanctuary", "sound", "writing", "counting", "away"],
        ["writing", "sound", "sanctuary", "directory", "mall", "counting", "away"],
        ["sanctuary", "writing", "mall", "sound", "directory", "counting", "away"])
POOLNET = ("sanctuary", "sound", "writing", "counting")
QUIET = 6.0  # Two one-second clocks make at most two or three changes in a second.
SOUND_BUFFER = 128000
WINDOW = 2.0
LIMIT = 90  # Seconds for one process. A run through all seven states takes about 25.
TICK = os.sysconf("SC_CLK_TCK")


def used(pid):
    """Processor ticks used so far by each thread of a process: {thread: (name, ticks)}."""
    threads = {}
    for task in Path(f"/proc/{pid}/task").iterdir():
        try:
            text = (task / "stat").read_text()
        except (FileNotFoundError, ProcessLookupError):
            continue  # The thread ended while the list was read.
        # The name is in parentheses and can itself contain spaces and parentheses.
        fields = text[text.rindex(")") + 1:].split()
        threads[task.name] = text[text.index("(") + 1:text.rindex(")")], int(fields[11]) + int(fields[12])
    return threads


def resident(pid):
    """Resident memory in MiB, whole and the part that belongs to this process alone."""
    lines = dict(line.split(":", 1) for line in Path(f"/proc/{pid}/status").read_text().splitlines())
    return [int(lines[key].split()[0]) / 1024 for key in ("VmRSS", "RssAnon")]


def read(pid):
    began, first = time.monotonic(), used(pid)
    time.sleep(WINDOW)
    last, elapsed = used(pid), time.monotonic() - began
    drawing = other = 0
    for thread, (name, ticks) in last.items():
        spent = ticks - first.get(thread, (name, 0))[1]
        if name.startswith("llvmpipe"):
            drawing += spent
        else:
            other += spent
    whole, own = resident(pid)
    return {"app": 100 * other / TICK / elapsed, "drawing": 100 * drawing / TICK / elapsed, "rss": whole, "own": own}


def run(godot, env, home, states):
    """One desktop process through the given states. Returns its readings and what it held."""
    command = [godot, "--display-driver", "x11", "--audio-driver", "Dummy", "--max-fps", "60", "--path", str(PROJECT),
               "--script", "res://tests/poolnet_load_stage.gd", "--", "--poolnet-load-stage", str(home), *states]
    env = dict(env, **{key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
    readings, held, log, waiting = {}, [], [], None
    saved = None
    with subprocess.Popen(command, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) as process:
        # Ending the process ends the reading loop below, which then reports what it printed.
        stuck = threading.Timer(LIMIT, process.kill)
        stuck.start()
        try:
            for line in process.stdout:
                log.append(line)
                word, _, rest = line.strip().partition(":")
                if word == "POOLNET_LOAD_READY":
                    waiting = rest
                    profiles = list(home.rglob("colony-v1.json"))
                    # Nothing is saved until the session starts, and nothing after that.
                    if rest not in ("counting", "away"):
                        assert not profiles, f"{rest} wrote a profile"
                    else:
                        saved = saved or profiles[0].read_bytes()
                        assert profiles[0].read_bytes() == saved, f"{rest} rewrote the profile"
                    readings[rest] = read(process.pid)
                    (home / rest).touch()  # The stage holds the state until this is there.
                elif word == "POOLNET_LOAD_DONE":
                    done = json.loads(rest)
                    assert done["state"] == waiting, (done, waiting)
                    readings[waiting].update(frames=done["frames"] / done["seconds"], skipped=done["turns"] - done["frames"])
                elif word == "POOLNET_LOAD_HELD":
                    held.append(json.loads(rest))
            assert process.wait(timeout=10) == 0, "the desktop process failed or was stopped after %d seconds" % LIMIT
        except BaseException:
            process.kill()
            print("".join(log)[-4000:], file=sys.stderr)
            raise
        finally:
            stuck.cancel()
    text = "".join(log)
    assert "POOLNET_LOAD_OK\n" in text and "SCRIPT ERROR" not in text, text[-4000:]
    if saved is not None:
        assert next(home.rglob("colony-v1.json")).read_bytes() == saved, "leaving rewrote the profile"
    return readings, held


def main():
    if sys.platform != "linux":
        raise SystemExit("This measurement requires Linux /proc and X11.")
    godot = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not godot:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(godot).resolve())
    with tempfile.TemporaryDirectory(prefix="liminal-poolnet-load-") as tmp:
        tmp = Path(tmp)
        server, display, cookie = private_display(tmp)
        try:
            env = dict(os.environ, DISPLAY=display, XAUTHORITY=str(cookie), LIBGL_ALWAYS_SOFTWARE="1")
            env.pop("WAYLAND_DISPLAY", None)
            runs = []
            for number, states in enumerate((*RUNS, ["visits"])):
                home = tmp / str(number)
                home.mkdir()
                readings, held = run(godot, env, home, states)
                assert set(readings) == set(states) - {"visits"}, readings
                if readings:
                    runs.append(readings)
            assert not list(home.rglob("colony-v1.json")), "visiting wrote a profile"
        finally:
            server.kill()
            server.wait()

    table = {state: {what: [round(pick([one[state][what] for one in runs]), 1) for pick in (statistics.median, min, max)]
                     for what in ("frames", "app", "drawing", "rss", "own")} for state in RUNS[0]}
    print("POOLNET_LOAD, three runs, middle (lowest to highest). Processor: percent of one core.")
    print(f"{'state':<10} {'frames/s':>20} {'application':>20} {'software drawing':>20} {'resident MiB':>22} {'its own MiB':>22}")
    for state, row in table.items():
        cells = [f"{mid} ({low} to {high})" for mid, low, high in row.values()]
        print(f"{state:<10} {cells[0]:>20} {cells[1]:>20} {cells[2]:>20} {cells[3]:>22} {cells[4]:>22}")
    for row in held:
        print("POOLNET_LOAD_HELD " + json.dumps(row))

    problems = []
    for state in POOLNET:
        if table[state]["frames"][2] > QUIET:
            problems.append(f"{state} drew {table[state]['frames'][2]} frames a second at rest, more than {QUIET}")
    for state in ("mall", "directory", "away"):
        skipped = max(one[state]["skipped"] for one in runs)
        if skipped > 1:
            problems.append(f"{state} left {skipped} turns of the main loop undrawn")
    first, last = held[0], held[-1]
    assert last["visits"] == 40, held
    for what in ("objects", "nodes"):
        if last[what] > first[what]:
            problems.append(f"{last[what] - first[what]} more {what} held after {last['visits']} visits than after {first['visits']}")
    if last["orphans"]:
        problems.append(f"{last['orphans']} orphaned nodes")
    if last["bytes"] - first["bytes"] >= SOUND_BUFFER:
        problems.append(f"{last['bytes'] - first['bytes']} more bytes held after {last['visits']} visits than after {first['visits']}")
    assert not problems, "; ".join(problems)
    print("GODOT_POOLNET_LOAD_OK " + json.dumps({"runs": len(runs), "states": len(table), "visits": last["visits"]}))


if __name__ == "__main__":
    main()
