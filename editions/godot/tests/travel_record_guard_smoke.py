"""A saved travel record in a format this build cannot read is never replaced.

A profile's travel record carries its own format number. A record written by a different
build can carry another number. This rehearsal makes a real record through the desktop
(one twelve-second ride), then, with the app closed, changes only that number, as a build
with a different travel format would have saved it. The desktop must open without writing,
say that it cannot read the record, refuse to board, and leave every byte of the profile
as it was. With the number put back, the same record is read as saved and travel works.
No model, no network, no shell and no user file.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

PROJECT = Path(__file__).resolve().parents[1]


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    engine = [godot, "--headless", "--path", str(PROJECT), "--script"]
    stage_script = engine + ["res://tests/travel_record_guard_stage.gd", "--", "--travel-record-guard-stage"]

    def desktop(env, stage, check=None):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        if check:
            check()
        assert result.returncode == 0 and f"TRAVEL_RECORD_GUARD_OK:{stage}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr

    with tempfile.TemporaryDirectory(prefix="liminal-travel-record-") as tmp:
        home = Path(tmp)
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        desktop(env, "board")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")
        ride = json.loads(profile.read_bytes())["multiverse"]["visitors"]["you"]["ride"]
        time.sleep(max(0.0, ride["arrives"] + 0.75 - time.time()))
        desktop(env, "arrived")
        saved = json.loads(profile.read_bytes())
        record = saved["multiverse"]
        assert record["schema"] == 1 and record["visitors"]["you"] == {"world": "eternal-transit", "ride": {}}, record
        assert [row["name"] for row in record["log"]] == ["departed", "arrived"], record["log"]

        def guarded(changed):
            """Save the record as another build would have, open the desktop and try to board."""
            profile.write_text(json.dumps({**saved, "multiverse": changed}))
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns

            def untouched():
                # Checked before the stage's own verdict: the file is what must not change.
                assert profile.read_bytes() == before, "A travel record this build cannot read was replaced"
                assert profile.stat().st_mtime_ns == stamp and not lock.exists()
                assert not profile.with_suffix(".json.tmp").exists()

            desktop(env, "guarded", untouched)

        # A different format number, with a field this build does not know.
        guarded({**record, "schema": 2, "passes": {"you": ["night line"]}})
        # No format number at all.
        guarded({key: value for key, value in record.items() if key != "schema"})

        # The same record in the supported format is read as saved, and a boarding is saved.
        profile.write_text(json.dumps(saved))
        desktop(env, "readable")
        after = json.loads(profile.read_bytes())
        you = after["multiverse"]["visitors"]["you"]
        assert you["world"] == "eternal-transit" and you["ride"]["to"] == "mall", you
        assert [row["name"] for row in after["multiverse"]["log"]] == ["departed", "arrived", "departed"]
        assert {key: value for key, value in after.items() if key != "multiverse"} == {
            key: value for key, value in saved.items() if key != "multiverse"}
    print("GODOT_TRAVEL_RECORD_GUARD_OK")


if __name__ == "__main__":
    main()
