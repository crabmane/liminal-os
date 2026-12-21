"""Start, approve, revise, export and branch one CROSSROADS universe through the desktop.

Every step is a separate desktop process that presses its own buttons. One profile rides the
two real twelve-second trains to CROSSROADS and opens the Story Depot from the World Directory.
It starts a universe with two fictional characters, one of them named like a real crew member,
saves a draft for one of them, restarts, previews the approval and backs out, approves it,
restarts, writes a replacement for the other character, restarts, approves that, restarts,
and branches the current canon into a second universe. Between steps the saved profile is
compared: a draft never changes canon or what a character knows, each export holds current
approved canon only, the branch copies neither drafts nor older revisions, and nothing outside
the notebook changes, the real crew's permissions and memory included. Last, a notebook this
build cannot read must be shown as unreadable, list nothing and be left exactly as saved.
The clipboard copy is not exercised here: the headless desktop has no clipboard.
clipboard_x11_smoke.py presses that button on a private X11 display.
No model, no network, no shell and no user file.
"""
import copy
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

PROJECT = Path(__file__).resolve().parents[1]
COAST = "Lantern Coast"
DROWNED = "Lantern Coast, drowned"
BELL = "The Tide Bell"
FIRST = "The bell rings twice before a storm."
SECOND = "The bell rings three times before a storm."
LOOSE = "DRAFT_MARKER_63 a loose thought about the lighthouse."
CAST = [{"id": 1, "name": "June"}, {"id": 2, "name": "Oren"}]
BELL_ONE = {"revision": 1, "title": BELL, "body": FIRST, "characters": [1]}
BELL_TWO = {"revision": 2, "title": BELL, "body": SECOND, "characters": [2]}


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/crossroads_desktop_stage.gd", "--", "--crossroads-desktop-stage"]

    def run(env, stage):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        passed = result.returncode == 0 and f"CROSSROADS_DESKTOP_OK:{stage}" in logs
        return passed and not any(line.startswith("SCRIPT ERROR") for line in logs), logs, result.stdout + result.stderr

    def desktop(env, stage):
        passed, _, output = run(env, stage)
        assert passed, output

    def notebook(*entries):
        return {"id": 1, "title": COAST, "characters": CAST, "entries": list(entries)}

    def without(stored, *sections):
        return {key: value for key, value in stored.items() if key not in ("crossroads",) + sections}

    with tempfile.TemporaryDirectory(prefix="liminal-crossroads-desktop-") as tmp:
        home = Path(tmp) / "home"
        home.mkdir()
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        desktop(env, "prepare")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")

        def read():
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return json.loads(profile.read_bytes())

        def unchanged(stage):
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            desktop(env, stage)
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"{stage} changed the profile"
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()

        def ride(stored, destination):
            you = stored["multiverse"]["visitors"]["you"]
            assert you["ride"]["to"] == destination, you
            time.sleep(max(0.0, you["ride"]["arrives"] + 0.75 - time.time()))

        def saved(stage, *universes):
            desktop(env, stage)
            stored = read()
            assert stored["crossroads"] == {"version": 1, "universes": list(universes)}, stored["crossroads"]
            return stored

        prepared = read()
        assert prepared["crossroads"] == {}, prepared["crossroads"]
        ride(prepared, "eternal-transit")
        desktop(env, "transfer")
        ride(read(), "crossroads")

        # In CROSSROADS: a universe, two fictional characters and one draft. No canon yet.
        started = saved("start", notebook({"id": 1, "draft": BELL_ONE, "canon": []}))
        assert started["multiverse"]["visitors"]["you"] == {"world": "crossroads", "ride": {}}
        assert without(started, "multiverse") == without(prepared, "multiverse")
        real_crew = {key: started[key] for key in ("agent_policy", "crew_memory", "crew_chat", "custom_crew", "agent_defaults")}

        def elsewhere(stored):
            assert without(stored) == without(started), "something outside the notebook changed"
            assert {key: stored[key] for key in real_crew} == real_crew

        # After a restart: previewing an approval and opening the draft for revision save nothing.
        unchanged("unapproved")

        # Approved: the draft becomes revision 1 of canon, shared with one character.
        elsewhere(saved("approve", notebook({"id": 1, "draft": {}, "canon": [BELL_ONE]})))

        # After a restart: a replacement draft for the other character. Canon is still revision 1.
        elsewhere(saved("revise", notebook({"id": 1, "draft": BELL_TWO, "canon": [BELL_ONE]})))

        # After a restart: the replacement is approved; revision 1 is kept as an older revision.
        bell = {"id": 1, "draft": {}, "canon": [BELL_ONE, BELL_TWO]}
        elsewhere(saved("supersede", notebook(bell)))

        # After a restart: one loose draft in the original, then a branch of its current canon.
        loose = {"id": 2, "draft": {"revision": 1, "title": "Unfinished", "body": LOOSE, "characters": []}, "canon": []}
        branch = {"id": 2, "title": DROWNED, "characters": CAST, "entries": [{"id": 1, "draft": {}, "canon": [BELL_TWO]}]}
        branched = saved("branch", notebook(bell, loose), branch)
        elsewhere(branched)
        text = profile.read_text()
        assert text.count("DRAFT_MARKER_63") == 1 and text.count(FIRST) == 1 and text.count(SECOND) == 2, "the branch copied more than current canon"

        # After a last restart both universes read back as they were left.
        unchanged("reopened")

        # A saved notebook this build cannot read, the way another build or a hand edit could leave it.
        good = profile.read_bytes()
        problems = []

        def unreadable(change, what):
            record = copy.deepcopy(branched["crossroads"])
            change(record)
            profile.write_text(json.dumps({**branched, "crossroads": record}))
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            passed, logs, output = run(env, "guarded")
            seen = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("CROSSROADS_DESKTOP_SEEN:")]
            if len(seen) != 1:
                problems.append(f"{what}: the desktop stage failed. {output}")
                return
            found = []
            if seen[0]["listed"]:
                found.append("was listed")
            if not seen[0]["notice"]:
                found.append("was shown as an empty depot without saying that it could not be read")
            if not seen[0]["refused"]:
                found.append("let a new universe be saved")
            if profile.read_bytes() != before or profile.stat().st_mtime_ns != stamp:
                found.append("was replaced")
            if found:
                problems.append(f"{what} {' and '.join(found)} {seen[0]}")
            elif not passed:
                problems.append(f"{what}: the desktop stage failed. {output}")

        def later_format(record):
            record["version"] = 2

        def universes_by_name(record):
            record["universes"] = {universe["title"]: universe for universe in record["universes"]}

        def revisions_out_of_order(record):
            record["universes"][0]["entries"][0]["canon"].reverse()

        def unknown_reader(record):
            record["universes"][0]["entries"][0]["canon"][-1]["characters"] = [3]

        def too_many(record):
            record["universes"] += [{"id": number, "title": f"Spare {number}", "characters": [], "entries": []}
                                    for number in range(3, 10)]

        unreadable(later_format, "A notebook saved in a later format")
        unreadable(universes_by_name, "A notebook whose universes are not a list")
        unreadable(revisions_out_of_order, "A notebook whose canon revisions are out of order")
        unreadable(unknown_reader, "A notebook that shares canon with a character who is not in the universe")
        unreadable(too_many, "A notebook with more universes than this build allows")
        assert not problems, "; ".join(problems)

        # The readable notebook, put back, opens as before.
        profile.write_bytes(good)
        unchanged("reopened")
    print("GODOT_CROSSROADS_DESKTOP_OK")


if __name__ == "__main__":
    main()
