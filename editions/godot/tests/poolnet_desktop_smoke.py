"""Keep a focus session, a ventilation volume and a writing draft in POOLNET through the desktop.

Every step is a separate desktop process that moves with the keyboard where the sanctuary
supports it and presses its own buttons. One profile rides the two real twelve-second trains
to POOLNET and opens the focus sanctuary from the World Directory. It saves a ventilation
volume, plays and stops the sound, and starts a one-minute focus session. After a restart the
session is still counting; the writing room keeps unsaved edits across a detour and saves
none of them. The app then stays closed until the minute has passed: reopened, the session is
ready to record and is recorded. After further restarts the writing room saves a draft and two
preferences, and a second session is ended early. Between steps the saved profile is compared,
and the panel's timer and sound player are read to see that nothing runs unless it is on
screen or asked for. Last, saved sessions, a saved room and a saved volume this build cannot
read whole must be shown as unreadable and be left exactly as saved.
The sound is played on the headless desktop's dummy output; nothing is heard or measured.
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
DRAFT = "Tide notes: DRAFT_MARKER_52 the east pool drains at dusk."
OWN = ("poolnet", "poolnet_desk", "poolnet_audio")


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/poolnet_desktop_stage.gd", "--", "--poolnet-desktop-stage"]

    def run(env, stage):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        passed = result.returncode == 0 and f"POOLNET_DESKTOP_OK:{stage}" in logs
        return passed and not any(line.startswith("SCRIPT ERROR") for line in logs), logs, result.stdout + result.stderr

    def desktop(env, stage):
        passed, _, output = run(env, stage)
        assert passed, output

    def without(stored, *sections):
        return {key: value for key, value in stored.items() if key not in OWN + sections}

    with tempfile.TemporaryDirectory(prefix="liminal-poolnet-desktop-") as tmp:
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

        prepared = read()
        assert all(prepared[section] == {} for section in OWN), [prepared[section] for section in OWN]
        ride(prepared, "eternal-transit")
        desktop(env, "transfer")
        ride(read(), "poolnet")

        # In POOLNET: a saved volume and a one-minute session. Nothing else changes.
        before = int(time.time())
        desktop(env, "arrive")
        arrived = read()
        started = arrived["poolnet"]["active"]["started_at"]
        assert before <= started <= time.time(), (before, started)
        assert arrived["poolnet"] == {"version": 1, "active": {"started_at": started, "duration_seconds": 60}, "history": []}
        assert arrived["poolnet_audio"] == {"level": 45} and arrived["poolnet_desk"] == {}, arrived
        assert arrived["multiverse"]["visitors"]["you"] == {"world": "poolnet", "ride": {}}
        assert without(arrived, "multiverse") == without(prepared, "multiverse")

        def elsewhere(stored):
            assert without(stored) == without(arrived), "something outside POOLNET changed"

        # After a restart: still counting. Unsaved writing survives a detour and is not saved.
        unchanged("running")

        # The app stays closed until the minute has passed; reopened, the session is recorded.
        time.sleep(max(0.0, started + 61 - time.time()))
        desktop(env, "due")
        recorded = read()
        completed = {"started_at": started, "duration_seconds": 60, "ended_at": started + 60,
                     "elapsed_seconds": 60, "outcome": "completed"}
        assert recorded["poolnet"] == {"version": 1, "active": {}, "history": [completed]}, recorded["poolnet"]
        assert {**recorded, "poolnet": arrived["poolnet"]} == arrived

        # After a restart: the writing room saves a draft and two preferences, and nothing else.
        desktop(env, "desk")
        desked = read()
        assert desked["poolnet_desk"] == {"draft": DRAFT, "minutes": 2, "show_history": False}, desked["poolnet_desk"]
        assert {**desked, "poolnet_desk": {}} == recorded

        # After a restart: a two-minute session ended early, and recent sessions shown again.
        desktop(env, "early")
        ended = read()
        stopped = ended["poolnet"]["history"][0]
        assert stopped["started_at"] >= started + 60 and 0 <= stopped["elapsed_seconds"] <= 9, stopped
        assert stopped == {"started_at": stopped["started_at"], "duration_seconds": 120, "outcome": "stopped",
                           "ended_at": stopped["started_at"] + stopped["elapsed_seconds"],
                           "elapsed_seconds": stopped["elapsed_seconds"]}, stopped
        assert ended["poolnet"] == {"version": 1, "active": {}, "history": [stopped, completed]}, ended["poolnet"]
        assert ended["poolnet_desk"] == {"draft": DRAFT, "minutes": 2, "show_history": True}, ended["poolnet_desk"]
        assert ended["poolnet_audio"] == {"level": 45}
        elsewhere(ended)
        assert profile.read_text().count("DRAFT_MARKER_52") == 1

        # After a last restart everything reads back as left.
        unchanged("reopened")
        good = profile.read_bytes()

        # Saved records this build cannot read whole, the way another build or a hand edit could leave them.
        problems = []

        def unreadable(section, stage, change, what):
            record = copy.deepcopy(ended[section])
            record = change(record) or record
            profile.write_text(json.dumps({**ended, section: record}))
            saved, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            passed, logs, output = run(env, stage)
            seen = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("POOLNET_DESKTOP_SEEN:")]
            if not passed or len(seen) != 1:
                problems.append(f"{what}: the desktop stage failed. {output}")
                return
            found = []
            if seen[0]["shown"]:
                found.append("was shown as if it had been read")
            if not seen[0]["notice"]:
                found.append("was shown without saying that it could not be read")
            if not seen[0]["refused"]:
                found.append("could be saved over")
            if profile.read_bytes() != saved or profile.stat().st_mtime_ns != stamp:
                found.append("was replaced")
            if found:
                problems.append(f"{what} {' and '.join(found)} {seen[0]}")

        def later_format(record):
            record["version"] = 2

        def history_by_time(record):
            record["history"] = {str(row["started_at"]): row for row in record["history"]}

        def wrong_outcome(record):
            record["history"][0]["outcome"] = "completed"

        def odd_length(record):
            record["active"] = {"started_at": started, "duration_seconds": 90}

        def too_many(record):
            record["history"] = [completed] * 31

        def with_streak(record):
            record["streak"] = 4

        def row_with_note(record):
            record["history"][1]["note"] = "deep work"

        for change, what in ((later_format, "Sessions saved in a later format"),
                             (with_streak, "Sessions carrying a field this build does not keep"),
                             (row_with_note, "A recorded session carrying a field this build does not keep"),
                             (history_by_time, "Sessions saved as something other than a list"),
                             (wrong_outcome, "A session ended early but saved as completed"),
                             (odd_length, "A running session whose length is not whole minutes"),
                             (too_many, "More saved sessions than this build keeps")):
            unreadable("poolnet", "guarded-sessions", change, what)

        def room_with_title(record):
            record["title"] = "Night pages"

        def room_no_minutes(record):
            record["minutes"] = 0

        def room_draft_list(record):
            record["draft"] = [DRAFT]

        for change, what in ((room_with_title, "A quiet room carrying a field this build does not keep"),
                             (room_no_minutes, "A quiet room with a default of no minutes"),
                             (room_draft_list, "A quiet room whose draft is not text")):
            unreadable("poolnet_desk", "guarded-room", change, what)

        def volume_word(record):
            record["level"] = "loud"

        def volume_with_sound(record):
            record["sound"] = "rain"

        def volume_too_high(record):
            record["level"] = 250

        for change, what in ((volume_word, "A ventilation volume saved as a word"),
                             (volume_with_sound, "A ventilation volume carrying a field this build does not keep"),
                             (volume_too_high, "A ventilation volume above the highest level")):
            unreadable("poolnet_audio", "guarded-volume", change, what)
        assert not problems, "; ".join(problems)

        # The readable records, put back, open as before.
        profile.write_bytes(good)
        unchanged("reopened")
    print("GODOT_POOLNET_DESKTOP_OK")


if __name__ == "__main__":
    main()
