"""Start, stop and restart a packaged app in a data folder made for the run.

The argument is a packaged app's own executable. The official export templates do not run a
script named on the command line, so nothing here drives the screens: every step is the app
started as shipped, either as itself for a number of frames or with one of its own report
or smoke arguments, each in its own process.

A first start with no profile: the reports work and write nothing; the app itself starts,
runs and quits, and leaves no profile and no writer lease behind. A start that is killed
leaves its lease, by design; a report sees it, and a later start does not take it over or
remove it. With a profile already there, and with one that cannot be read, the reports and
a start leave it byte for byte as it was, and so does the built-in smoke, which saves only
to a profile of its own.

A separate fixture contains an overdue saved journey and a paused Workbench task.
A regular start settles the journey once, without dispatching or changing the task.

A third fixture has a crew member's journey still under way, as if the app had been closed
just after boarding. The app, started and left open, keeps the profile as saved until the
journey is due and then saves one arrival; a later start does not write again. The same
profile holds POOLNET's saved state: a focus session past its end, an earlier finished one,
a quiet-room draft and a volume. The app, open and saving the arrival, finishes no session
by itself and gives all of it back as saved.

Files planted beside the launcher (engine settings, a sound layout and a list of native
extensions, each naming code) are not read. They are removed again.
No real user profile, screen input, installer or signature is exercised.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

PROFILE = "colony-v1.json"
SAVED = {"version": 1, "lighting": "Dusk", "notes": {"Packaged note": "Kept across starts: PACKAGED_MARKER_23."},
         "kept_field": {"from": "a newer build"}}
FRAMES = ["--quit-after", "300"]
# How long a ride lasts in the app (RIDE_SECONDS in src/multiverse.gd).
RIDE_SECONDS = 12


# What a file beside the launcher would need to run code of its own when the app starts. The
# scripts say that they ran by making a file, since an app's output does not always reach a pipe.
MARK = 'FileAccess.open(OS.get_environment(\\"LIMINAL_PLANTED\\").path_join(\\"%s\\"),FileAccess.WRITE)'
PLANTED = {
    "override.cfg": '[autoload]\nPlanted="*res://planted.gd"\n',
    "planted.gd": "extends Node\nfunc _init() -> void:\n\t" + (MARK % "override").replace('\\"', '"') + "\n",
    "default_bus_layout.tres": '[gd_resource type="AudioBusLayout" load_steps=2 format=3]\n\n[sub_resource type="GDScript" id="1"]\n'
                               'script/source = "extends AudioBusLayout\nfunc _init() -> void:\n\t' + MARK % "layout" + '\n"\n\n'
                               '[resource]\nscript = SubResource("1")\n',
    ".godot/extension_list.cfg": "res://planted.gdextension\n",
    "planted.gdextension": '[configuration]\nentry_symbol="planted"\ncompatibility_minimum="4.1"\n\n[libraries]\n'
                           + "".join(f'{system}="res://planted-library"\n' for system in ("linux", "windows", "macos")),
}


def ignores_planted(finish, home, launcher, marks):
    """Start the app with files beside it that name code, and see that none of it was reached."""
    made = []
    marks.mkdir()
    for folder in {launcher.parent, launcher.parent.parent / "Resources"}:
        if not folder.is_dir():
            continue
        assert not (folder / ".godot").exists(), folder
        made.append(folder / ".godot")
        for name, words in PLANTED.items():
            assert not (folder / name).exists(), f"{folder / name} is already there"
            made.append(folder / name)
    try:
        for path in made:
            if path.name == ".godot":
                path.mkdir()
        for path in made:
            if path.name != ".godot":
                path.write_text(PLANTED[path.name if path.parent.name != ".godot" else ".godot/" + path.name], encoding="utf-8")
        said = finish(["--", "--smoke"], errors=True)
    finally:
        for path in reversed(made):
            if path.is_file():
                path.unlink()
            elif path.is_dir():
                path.rmdir()
    said += "".join(log.read_text(encoding="utf-8", errors="replace") for log in home.rglob("*.log"))
    assert not list(marks.iterdir()), f"Files beside the launcher ran code: {[mark.name for mark in marks.iterdir()]}"
    assert "planted" not in said.lower(), f"A list beside the launcher was read:\n{said}"
    return sorted(PLANTED)


def ride_under_way(app, env, profile, base):
    """Start the app on a ride that is still under way, and watch it arrive.

    The ride is saved as boarded this second, so the app has to be up before the 12 seconds
    are over; a start slower than that proves nothing here and is made again with a new ride,
    three times at most. The app is left open, stopped the hard way once the arrival is seen,
    and its lease is then cleared by hand, as in the killed start above.
    """
    lease = profile.with_name(PROFILE + ".writer")
    slow = []
    for attempt in (1, 2, 3):
        start = int(time.time())
        due = start + RIDE_SECONDS
        departed = {"rider": "june", "name": "departed", "world": "mall", "at": start}
        visitors = {rider: {"world": "mall", "ride": {}} for rider in ("you", "june", "kit", "moss")}
        visitors["june"]["ride"] = {"to": "eternal-transit", "started": start, "arrives": due}
        saved = {**base, "multiverse": {"schema": 1, "visitors": visitors, "log": [departed],
                                        "sites": {"quiet-stack": "Keep this field note."}}}
        profile.write_text(json.dumps(saved), encoding="utf-8")
        before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns

        def rewritten():
            # Looked at, not opened: an open file could get in the way of the app's own save on Windows.
            try:
                found = profile.stat()
            except OSError:
                return False
            return found.st_mtime_ns != stamp or found.st_size != len(before)

        up = changed = None
        with subprocess.Popen(app, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as writer:
            try:
                deadline = time.monotonic() + 90
                while time.monotonic() < deadline and writer.poll() is None and changed is None:
                    clock = time.time()
                    owner = lease / "owner"
                    if up is None and owner.is_file() and owner.stat().st_size == 48:
                        up = clock
                    if rewritten():
                        changed = clock
                    else:
                        time.sleep(0.2)
                open_at_arrival = writer.poll() is None
                if changed is None and rewritten():
                    changed = time.time()
                assert open_at_arrival, "The app closed by itself while a ride was under way or as it arrived"
                if up is not None and up <= due - 3:
                    assert changed is not None, f"A ride under way was not saved as arrived {time.time() - due:.0f} s after it was due"
                    assert changed >= due - 1, f"The profile was written {due - changed:.1f} s before the ride was due"
                    time.sleep(0.5)
                    settled = json.loads(profile.read_bytes())
                    after, later = profile.read_bytes(), profile.stat().st_mtime_ns
                    # Still open: the arrival is saved once, not on every turn.
                    time.sleep(2)
                    assert writer.poll() is None, "The app closed by itself after the arrival"
                    assert profile.read_bytes() == after and profile.stat().st_mtime_ns == later, "The app wrote the profile again after the arrival"
            finally:
                writer.kill()
        assert lease.is_dir() or up is None, "A killed writer left no lease"
        if lease.is_dir():
            shutil.rmtree(lease)
        if up is None or up > due - 3:
            slow.append(None if up is None else round(up - start, 1))
            continue
        travel = settled["multiverse"]
        assert travel["visitors"]["june"] == {"world": "eternal-transit", "ride": {}}, travel
        for other in ("you", "kit", "moss"):
            assert travel["visitors"][other] == visitors[other], travel
        assert travel["sites"] == saved["multiverse"]["sites"], travel
        assert len(travel["log"]) == 2 and travel["log"][0] == departed, travel["log"]
        arrival = travel["log"][1]
        assert (arrival["rider"], arrival["name"], arrival["world"]) == ("june", "arrived", "eternal-transit"), arrival
        assert due - 1 <= arrival["at"] <= changed + 1, (arrival, due, changed)
        for key, expected in base.items():
            assert settled[key] == expected, f"An arrival while open changed {key}"
        return {"starts": attempt, "up_s_before_due": round(due - up, 1), "saved_s_after_due": round(changed - due, 1)}
    raise AssertionError(f"The app was never up while a ride was under way; seconds from boarding to its lease, per start: {slow}")


def main():
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Give the packaged app's executable.")
    app = [str(Path(sys.argv[1]).resolve()), "--headless"]
    seen = {"reports": set()}

    with tempfile.TemporaryDirectory(prefix="liminal-packaged-start-") as tmp:
        home = Path(tmp) / "home"
        home.mkdir()
        env = dict(os.environ)
        # The data folder follows the XDG variables on Linux, APPDATA on Windows and the home folder on macOS.
        marks = Path(tmp) / "marks"
        env["LIMINAL_PLANTED"] = str(marks)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "APPDATA", "LOCALAPPDATA",
                                               "HOME", "CFFIXED_USER_HOME")})

        def listing():
            return sorted(str(path.relative_to(home)) for path in home.rglob("*"))

        def finish(args, limit=120, errors=False):
            try:
                result = subprocess.run(app + args, env=env, capture_output=True, encoding="utf-8", errors="replace", timeout=limit)
            except subprocess.TimeoutExpired as late:
                raise AssertionError(f"{args} did not finish in {limit} s\n{late.stdout}\n{late.stderr}\n{listing()}") from None
            assert result.returncode == 0, f"{args} exited with {result.returncode}\n{result.stdout}{result.stderr}\n{listing()}"
            return result.stdout + (result.stderr if errors else "")

        def report(*args):
            # A report is one line of JSON. Where the app's output does not reach a pipe, its own log has it.
            lines = [line for line in finish(["--", *args]).splitlines() if line.startswith("{")]
            channel = "the app's output"
            if not lines:
                logs = list(home.rglob("godot.log"))
                assert len(logs) == 1, f"{args} printed no report and left no log: {listing()}"
                lines = [line for line in logs[0].read_text(encoding="utf-8", errors="replace").splitlines() if line.startswith("{")]
                channel = "the app's log file"
            assert lines, f"{args} gave no report: {listing()}"
            seen["reports"].add(channel)
            return json.loads(lines[-1])

        def traces():
            return [path for path in home.rglob("*") if path.name.startswith(PROFILE) or path.name.startswith("smoke-")]

        def status(lease):
            found = report("--runtime-status")
            assert found == {"version": 1, "paused": False, "agent": "", "profile_mode": "read-only",
                             "writer_lease_present": lease, "queued": 0, "running": 0, "done": 0, "worker_pending": False}, found

        def summary(available):
            found = report("--core-summary")
            empty = {"queued": 0, "running": 0, "waiting": 0, "done": 0, "failed": 0, "cancelled": 0, "other": 0}
            assert found == {"version": 1, "operation": "core_summary", "edition": "godot", "available": available,
                             "dispatch_paused": False if available else None, "tasks": empty if available else None}, found

        # A first start with no profile. The reports write no profile and take no lease.
        status(False)
        # Nothing below may run against the person's own folder: the app must be using the one made here.
        assert any(home.rglob("app_userdata")), f"The app does not keep its data in the folder made for this run: {listing()}"
        summary(True)
        assert traces() == [], traces()

        # The app itself, as the writer: it starts, runs and quits, and leaves nothing behind.
        finish(FRAMES)
        assert traces() == [], traces()

        # A start that is killed. Its lease stays; a report sees it and a later start leaves it alone.
        with subprocess.Popen(app, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as writer:
            try:
                deadline = time.monotonic() + 60
                owners = []
                while time.monotonic() < deadline and not owners and writer.poll() is None:
                    owners = [path for path in home.rglob("owner") if path.parent.name == PROFILE + ".writer" and path.stat().st_size == 48]
                    time.sleep(0.2)
                assert len(owners) == 1 and writer.poll() is None, f"The started app took no writer lease: {listing()}"
                status(True)
            finally:
                writer.kill()
        lease = owners[0].parent
        folder = lease.parent
        token = owners[0].read_bytes()
        status(True)
        finish(FRAMES)
        assert owners[0].read_bytes() == token and traces() == [lease], traces()
        # Only the person may clear a dead writer's lease. Here the rehearsal does it by hand.
        shutil.rmtree(lease)

        # A profile already in the folder: reports, a start and the built-in smoke leave it as it was.
        profile = folder / PROFILE
        profile.write_text(json.dumps(SAVED), encoding="utf-8")
        before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns

        def untouched(step):
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"{step} changed the profile"
            assert traces() == [profile], (step, traces())

        status(False)
        summary(True)
        untouched("A report")
        finish(FRAMES)
        untouched("A start")
        finish(["--", "--smoke"])
        untouched("The built-in smoke")
        seen["ignored_beside_launcher"] = ignores_planted(finish, home, Path(app[0]), marks)
        untouched("A start with planted files beside the launcher")

        # Treat this as a saved trip from a previous session, not as proof that
        # this rehearsal drove the boarding buttons. Only the real app settles it.
        start = int(time.time()) - 60
        departed = {"rider": "you", "name": "departed", "world": "mall", "at": start}
        visitors = {rider: {"world": "mall", "ride": {}} for rider in ("you", "june", "kit", "moss")}
        visitors["you"]["ride"] = {"to": "eternal-transit", "started": start, "arrives": start + 12}
        queue = {"next": 2, "paused": True, "tasks": [{
            "id": 1, "title": "Keep this offline task queued", "recipe": "fixture",
            "crew": "June", "note": "", "after": 0, "state": "queued",
            "result": {}, "memory_ref": {},
        }], "events": []}
        ticket_profile = {**SAVED, "workbench": queue,
                          "multiverse": {"schema": 1, "visitors": visitors, "log": [departed],
                                         "sites": {"quiet-stack": "Keep this field note."}}}
        profile.write_text(json.dumps(ticket_profile), encoding="utf-8")
        before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
        preflight = report("--core-summary")
        assert preflight["available"] is True and preflight["dispatch_paused"] is True
        assert preflight["tasks"] == {"queued": 1, "running": 0, "waiting": 0, "done": 0,
                                      "failed": 0, "cancelled": 0, "other": 0}, preflight
        untouched("Read-only report with an overdue trip")
        finish(FRAMES)
        settled = json.loads(profile.read_bytes())
        travel = settled["multiverse"]
        assert travel["visitors"]["you"] == {"world": "eternal-transit", "ride": {}}, travel
        for crew in ("june", "kit", "moss"):
            assert travel["visitors"][crew] == visitors[crew], travel
        assert travel["sites"] == ticket_profile["multiverse"]["sites"], travel
        assert len(travel["log"]) == 2 and travel["log"][0] == departed, travel["log"]
        arrival = travel["log"][1]
        assert (arrival["rider"], arrival["name"], arrival["world"]) == ("you", "arrived", "eternal-transit"), arrival
        assert arrival["at"] >= start + 12, arrival
        for key, expected in {**SAVED, "workbench": queue}.items():
            assert settled[key] == expected, f"Settling a ride changed {key}"
        before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
        untouched("Arrival")
        assert report("--core-summary") == preflight, "Arrival changed the task summary"
        finish(FRAMES)
        untouched("Second start after arrival")
        seen["settled_saved_ride_once"] = True

        # A ride still under way when the app is started: kept as saved until due, then saved once.
        # POOLNET's saved state is in the same profile. Only the person ends a focus session, so the one
        # past its end must still be the active one after the app has been open and has saved the arrival.
        earlier = int(time.time()) - 3 * 3600
        quiet = {"poolnet": {"version": 1, "active": {"started_at": earlier + 3600, "duration_seconds": 1500},
                             "history": [{"started_at": earlier, "duration_seconds": 1500, "ended_at": earlier + 1500,
                                          "elapsed_seconds": 1500, "outcome": "completed"}]},
                 "poolnet_desk": {"draft": "Kept while a ride arrives: QUIET_MARKER_58.", "minutes": 25, "show_history": True},
                 "poolnet_audio": {"level": 40}}
        seen["ride_under_way"] = ride_under_way(app, env, profile, {**SAVED, "workbench": queue, **quiet})
        seen["poolnet_kept_while_open"] = sorted(quiet)
        before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
        assert report("--core-summary") == preflight, "An arrival while open changed the task summary"
        untouched("A report after an arrival while open")
        finish(FRAMES)
        untouched("A start after an arrival while open")

        # A profile that cannot be read: the summary says so, and a start does not write it.
        profile.write_text("{", encoding="utf-8")
        before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
        summary(False)
        finish(FRAMES)
        untouched("A start with an unreadable profile")

        seen["folder"] = folder.relative_to(home).as_posix()

    seen["reports"] = sorted(seen["reports"])
    print("PACKAGED_START_SEEN:" + json.dumps(seen, sort_keys=True))
    print("GODOT_PACKAGED_START_OK")


if __name__ == "__main__":
    main()
