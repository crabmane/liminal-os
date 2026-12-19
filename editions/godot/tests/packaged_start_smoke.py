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

It is not an installer, a signature check, or a person using the app, and it does not show
the packaged app saving a change to the person's own profile.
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
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "APPDATA", "LOCALAPPDATA",
                                               "HOME", "CFFIXED_USER_HOME")})

        def listing():
            return sorted(str(path.relative_to(home)) for path in home.rglob("*"))

        def finish(args, limit=120):
            try:
                result = subprocess.run(app + args, env=env, capture_output=True, encoding="utf-8", errors="replace", timeout=limit)
            except subprocess.TimeoutExpired as late:
                raise AssertionError(f"{args} did not finish in {limit} s\n{late.stdout}\n{late.stderr}\n{listing()}") from None
            assert result.returncode == 0, f"{args} exited with {result.returncode}\n{result.stdout}{result.stderr}\n{listing()}"
            return result.stdout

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
