"""Hand one data folder from an earlier packaged app to this one, and back.

The arguments are two packaged apps' own executables: one exported from an earlier commit and
one from this commit. Each is started as shipped, without a window, in a data folder made for
the run. A packaged app runs no script, so the only thing it saves here by itself is a ride's
arrival: before each turn a ride that is over is put into the profile, as if the app had been
closed on the way, and the app settles it. packaged_upgrade_linux.py and
packaged_upgrade_windows.py hand over work that is done with real keys.

Turns: the earlier app, this app, the earlier app again. In each, the app must settle that ride
and keep everything else in the profile, value for value, with a start before it by the app
whose turn it is that reads the same tasks and changes no byte. The profile holds something in
every section that a person can fill, and from this app's turn on also what only this app
writes and a field that neither knows. Then the way out of a fault: a text that the earlier app saves so that it cannot open
its own profile again is opened by this app, and after this app saved it the earlier one can
open it too, until it saves that text itself. Last, a profile neither app knows is left byte for
byte by both.

No installer, window, key, model or signature is exercised: both apps are started from folders.
"""
import copy
from functools import partial
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

PROFILE = "colony-v1.json"
FIXTURE = Path(__file__).resolve().parent / "fixtures" / "packaged-upgrade.json"


def logged(way):
    """Whether the staff journey's firing gets its line in the permissions change log. The first app of an order
    fires: this one in a roll-back, and in an upgrade the earlier one, which is from before a firing was logged."""
    return {"upgrade": False, "roll-back": True}[way]


def same(one, other):
    """Whether two executables are the same app. A Mac app's own executable is the engine; what differs is the pack beside it."""
    def parts(app):
        app = Path(app).resolve()
        return [path.read_bytes() for path in [app, *sorted(app.parent.glob("*.pck")), *sorted(app.parent.parent.glob("Resources/*.pck"))]]
    return parts(one) == parts(other)


def rule_for_app(after, word, app, earlier):
    """Select the exact permission schema by the app that did the saving.
    The CI earlier package is pinned to f3c0f1e, before Magnitude existed.
    Never infer the schema from a field found in the saved profile.
    """
    if word in ("crew", "staff"):
        return partial(after, legacy=app == earlier)
    return after


class Folder:
    """One data folder, and either app started on it."""

    def __init__(self, home):
        self.home = home
        home.mkdir()
        self.env = dict(os.environ)
        # The data folder follows the XDG variables on Linux, APPDATA on Windows and the home folder on macOS.
        self.env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "APPDATA",
                                                    "LOCALAPPDATA", "HOME", "CFFIXED_USER_HOME")})
        self.profile = None

    def run(self, app, *args):
        result = subprocess.run([app, "--headless", *args], env=self.env, capture_output=True, encoding="utf-8",
                                errors="replace", timeout=120)
        assert result.returncode == 0, f"{args} exited with {result.returncode}\n{result.stdout}{result.stderr}"
        return result.stdout

    def start(self, app):
        self.run(app, "--quit-after", "300")
        assert not self.profile or not self.profile.with_name(PROFILE + ".writer").exists(), "The app left its lease."

    def summary(self, app):
        lines = [line for line in self.run(app, "--", "--core-summary").splitlines() if line.startswith("{")]
        if not lines:  # Where the app's output does not reach a pipe, its own log has it.
            log, = self.home.rglob("godot.log")
            lines = [line for line in log.read_text(encoding="utf-8", errors="replace").splitlines() if line.startswith("{")]
        found = json.loads(lines[-1])
        return found["tasks"] if found["available"] else None

    def find(self, app):
        """The folder the app keeps its data in, which it makes itself."""
        self.start(app)
        base, = (path for path in self.home.rglob("app_userdata") if path.is_dir())
        folder, = base.iterdir()
        self.profile = folder / PROFILE

    def write(self, value):
        self.profile.write_text(json.dumps(value), encoding="utf-8")

    def read(self):
        # The earlier app leaves some control characters as they are, which a strict reader refuses.
        return json.loads(self.profile.read_bytes(), strict=False)


def tasks(saved):
    """What either app must say of the saved task board."""
    states = [task["state"] for task in saved["workbench"]["tasks"]]
    return {state: states.count(state) for state in ("queued", "running", "waiting", "done", "failed", "cancelled", "other")}


def ride(saved, rider, world, to):
    """The same record, with a ride that ended a minute ago and was not settled."""
    saved, start = copy.deepcopy(saved), int(time.time()) - 72
    saved["multiverse"]["visitors"][rider] = {"world": world, "ride": {"to": to, "started": start, "arrives": start + 12}}
    saved["multiverse"]["log"].append({"rider": rider, "name": "departed", "world": world, "at": start})
    return saved


def exact(value):
    """The value with every true and false marked, which Python would otherwise take for 1 and 0."""
    if isinstance(value, dict):
        return {key: exact(item) for key, item in value.items()}
    if isinstance(value, list):
        return [exact(item) for item in value]
    return ("bool", value) if isinstance(value, bool) else value


def turn(folder, app, who, saved, rider, world, to):
    """A start that has nothing to do, then one that settles a ride. Returns the profile it saved."""
    folder.write(saved)
    before = folder.profile.read_bytes()
    assert folder.summary(app) == tasks(saved), f"{who} reads other tasks: {folder.summary(app)}"
    folder.start(app)
    assert folder.profile.read_bytes() == before, f"Starting {who} changed a profile with nothing to do."
    on_the_way = ride(saved, rider, world, to)
    folder.write(on_the_way)
    folder.start(app)
    found, want = folder.read(), copy.deepcopy(on_the_way)
    want["multiverse"]["visitors"][rider] = {"world": to, "ride": {}}
    arrival = found["multiverse"]["log"][-1]
    assert (arrival["rider"], arrival["name"]) == (rider, "arrived"), f"{who} did not settle the ride: {arrival}"
    want["multiverse"]["log"].append({"rider": rider, "name": "arrived", "world": to, "at": arrival.get("at")})
    assert isinstance(arrival.get("at"), (int, float)) and on_the_way["multiverse"]["log"][-1]["at"] < arrival["at"] <= time.time() + 1, f"{who} settled the ride at another time: {arrival}"
    added = {key: value for key, value in found.items() if key not in want}
    assert not added, f"{who} put something new into the profile: {added}"
    changed = sorted(key for key in want if key not in found or exact(found[key]) != exact(want[key]))
    assert not changed, f"{who} changed or lost: " + "; ".join(f"{key}: {want[key]!r} became {found.get(key)!r}" for key in changed)[:6000]
    return found


def main():
    if len(sys.argv) != 3 or not all(Path(app).is_file() for app in sys.argv[1:]):
        raise SystemExit("Give the earlier packaged app's executable, then this one's.")
    if same(*sys.argv[1:]):
        raise SystemExit("Both arguments are the same app.")
    earlier, current = (str(Path(app).resolve()) for app in sys.argv[1:])
    parts = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert [key for key, value in parts["earlier"].items() if value in ({}, [])] == ["worker_handoff"], "The fixture has an empty section."
    with tempfile.TemporaryDirectory(prefix="liminal-upgrade-") as tmp:
        folder = Folder(Path(tmp) / "home")
        folder.find(earlier)
        saved = turn(folder, earlier, "the earlier app", parts["earlier"], "you", "mall", "eternal-transit")
        # From here the profile also holds what only this app writes.
        for section, value in parts["current"].items():
            saved[section] = {**saved.get(section, {}), **value}
        saved = turn(folder, current, "this app", saved, "june", "mall", "eternal-transit")
        saved = turn(folder, earlier, "the earlier app, after this one,", saved, "you", "eternal-transit", "mall")
        saved = turn(folder, current, "this app, again,", saved, "kit", "mall", "eternal-transit")

        # The earlier app writes a vertical tab so that it cannot read it. This one can, and writes it for both.
        saved["notes"]["Pasted"] = "First\x0bsecond"
        folder.write(ride(saved, "moss", "mall", "eternal-transit"))
        folder.start(earlier)
        stuck = folder.profile.read_bytes()
        assert b"First\\vsecond" in stuck and folder.summary(earlier) is None, "The earlier app opens this text; pick an earlier one."
        folder.start(earlier)
        assert folder.profile.read_bytes() == stuck, "The earlier app wrote a profile it could not read."
        assert folder.summary(current) == tasks(saved), "This app does not open the profile that the earlier one could not."
        folder.start(current)
        assert folder.profile.read_bytes() == stuck, "Opening it changed it."
        opened = json.loads(stuck.replace(b"First\\vsecond", b"First\\u000bsecond"), strict=False)
        freed = turn(folder, current, "this app, on that profile,", opened, "june", "eternal-transit", "mall")
        assert freed["notes"]["Pasted"] == "First\x0bsecond" and folder.summary(earlier) == tasks(saved), "The earlier app still cannot open it."

        # A record from a later format is nobody's to write.
        folder.write({**saved, "version": 2})
        later = folder.profile.read_bytes()
        for app in (earlier, current):
            assert folder.summary(app) is None
            folder.start(app)
            assert folder.profile.read_bytes() == later, "A profile of a later format was written."
    print("GODOT_PACKAGED_UPGRADE_OK " + json.dumps({"turns": 5, "sections": sum(1 for value in saved.values() if value)}))


if __name__ == "__main__":
    main()
