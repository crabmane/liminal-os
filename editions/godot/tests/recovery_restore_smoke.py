"""Save a recovery copy with the desktop, restore it by hand into a second profile, reopen it.

The source profile gets a local traveler who is renamed after finishing a task, one kept
grant, one grant that is taken back, one built-in switch turned off, and a queued task with
a saved worker approval. The desktop's own button saves the copy and its own check screen
reads it. The copy is then placed in an empty profile directory the way the install guide
describes and opened with the desktop. It must open paused, without the approval, with the
same traveler ID, history, switches and change log, and nothing may run until dispatch is
resumed there. The source profile and the copy file are never rewritten.
No model, no network, no shell and no user file.
"""
import copy as copies
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
NODE_CLIENT = PROJECT.parent.parent / "scripts" / "run-arcade-worker.js"
REFUSED = {"version": 1, "ok": False, "state": "refused_or_unsaved"}


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    engine = [godot, "--headless", "--path", str(PROJECT), "--script"]
    stage_script = engine + ["res://tests/recovery_restore_stage.gd", "--", "--recovery-restore-stage"]
    worker = engine + ["res://src/worker_once.gd", "--", "--worker-once"]
    client = ["node", str(NODE_CLIENT)]

    def last_line(command, env, code=0):
        result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=30)
        assert result.returncode == code, result.stdout + result.stderr
        assert not result.stderr, result.stderr
        return result.stdout.strip().splitlines()[-1]

    def desktop(env, *stage):
        result = subprocess.run(stage_script + list(stage), env=env, capture_output=True,
                                text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        assert result.returncode == 0 and f"RECOVERY_RESTORE_OK:{stage[0]}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr

    def observe(env, *args):
        return json.loads(last_line(engine + ["res://src/runtime_status.gd", "--", *args], env))

    def trace(state, recent):
        return {"version": 1, "operation": "task_trace", "edition": "godot",
                "available": True, "state": state, "recent": recent}

    def actions(stored, task):
        return [event["action"] for event in stored["workbench"]["events"] if event["id"] == task]

    with tempfile.TemporaryDirectory(prefix="liminal-recovery-restore-") as tmp:
        root = Path(tmp)
        bindir = root / "bin"
        bindir.mkdir()
        (bindir / "godot").symlink_to(godot)

        def isolated(name):
            home = root / name
            home.mkdir()
            env = dict(os.environ, PATH=str(bindir) + os.pathsep + os.environ["PATH"])
            env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
            return home, env

        source_home, source_env = isolated("source")
        desktop(source_env, "prepare")
        source, = source_home.rglob("colony-v1.json")
        saved, = source_home.rglob("recovery-*/profile.json")
        live = source.read_bytes()
        snapshot = saved.read_bytes()
        before = json.loads(live)
        copied = json.loads(snapshot)

        def unchanged(action, *files):
            marks = [(path, path.read_bytes(), path.stat().st_mtime_ns) for path in files]
            value = action()
            for path, data, stamp in marks:
                assert path.read_bytes() == data and path.stat().st_mtime_ns == stamp, path.name
                assert not path.with_name(path.name + ".writer").exists(), path.name
                assert not path.with_suffix(".json.tmp").exists(), path.name
            return value

        # The copy is the live profile with dispatch paused and the saved approval left out.
        done, queued = before["workbench"]["tasks"]
        traveler = done["crew"]
        assert traveler.startswith("crew-") and len(traveler) == 37, traveler
        assert done["state"] == "done" and queued["state"] == "queued" and queued["crew"] == "June", before["workbench"]
        assert before["worker_handoff"]["id"] == 2 and before["worker_handoff"]["version"] == 3
        assert before["workbench"]["paused"] is False
        expected = copies.deepcopy(before)
        expected["workbench"]["paused"] = True
        expected["worker_handoff"] = {}
        assert copied == expected, "The recovery copy differs by more than its two documented rules"
        rules = before["agent_policy"]["rules"]
        assert rules[traveler]["offline_fixture"] is True and rules[traveler]["ollama"] is False, rules
        assert rules["Moss"]["claude"] is False and rules["Moss"]["ollama"] is True, rules
        assert before["custom_crew"]["members"] == [{"id": traveler, "name": "Renamed traveler"}]
        log = [(row["agent"], row["permission"], row["enabled"]) for row in before["agent_policy"]["audit"]]
        assert log == [(traveler, "offline_fixture", True), (traveler, "ollama", True),
                       (traveler, "ollama", False), ("Moss", "claude", False)], log

        # The desktop's check screen accepts the copy, refuses the live profile, and writes nothing.
        unchanged(lambda: desktop(source_env, "check", str(saved)), source, saved)
        unchanged(lambda: desktop(source_env, "check-live", str(source)), source, saved)

        # Restore by hand as the install guide says: everything closed, originals kept, the copy
        # placed at the live profile location of an otherwise empty profile directory.
        restored_home, restored_env = isolated("restored")
        restored = restored_home / source.relative_to(source_home)
        restored.parent.mkdir(parents=True)
        shutil.copyfile(saved, restored)

        # Until dispatch is resumed there, nothing runs and nothing is written.
        assert "Dispatch is paused" in unchanged(lambda: last_line(worker, restored_env, 1), restored)
        assert json.loads(unchanged(lambda: last_line(client, restored_env, 1), restored)) == REFUSED
        assert unchanged(lambda: observe(restored_env, "--worker-preflight"), restored) == {
            "version": 1, "operation": "worker_preflight", "state": "paused"}
        assert unchanged(lambda: observe(restored_env, "--task-trace", "1"), restored) == trace("done", ["queued", "done"])
        assert unchanged(lambda: observe(restored_env, "--task-trace", "2"), restored) == trace("queued", ["queued"])
        unchanged(lambda: desktop(restored_env, "restored"), restored, saved)
        assert restored.read_bytes() == snapshot

        # Resuming is a button press in the restored desktop; the queued task then takes a fresh approval.
        desktop(restored_env, "resume")
        after = json.loads(restored.read_bytes())
        first, second = after["workbench"]["tasks"]
        assert after["workbench"]["paused"] is False and not after["worker_handoff"]
        assert first == done and first["crew"] == traveler, "The finished task changed in the restored profile"
        assert second["state"] == "done" and second["result"]["draft_passed"] is True, second
        assert actions(after, 1) == ["queued", "completed"] and actions(after, 2) == ["queued", "completed"]
        assert actions(after, 0) == ["dispatch resumed"], after["workbench"]["events"]
        # Identity, switches, the change log and every other saved section are exactly the copy's.
        for section in copied:
            if section != "workbench":
                assert after[section] == copied[section], section
        assert sorted(after) == sorted(copied)
        assert after["custom_crew"]["members"] == [{"id": traveler, "name": "Renamed traveler"}]

        # The source was never rewritten, and its approval still runs there exactly once.
        assert source.read_bytes() == live and saved.read_bytes() == snapshot
        assert json.loads(last_line(worker, source_env)) == {"version": 1, "ok": True, "task": 2, "state": "done"}
        assert "No approved worker job" in unchanged(lambda: last_line(worker, source_env, 1), source, saved)
        final = json.loads(source.read_bytes())
        assert final["workbench"]["tasks"][0] == done and not final["worker_handoff"]
        there = dict(final["workbench"]["tasks"][1], result=dict(final["workbench"]["tasks"][1]["result"]))
        here = dict(second, result=dict(second["result"]))
        assert isinstance(there["result"].pop("at"), str) and isinstance(here["result"].pop("at"), str)
        assert there == here, "The same task finished differently in the source and the restored profile"
        assert saved.read_bytes() == snapshot
    print("GODOT_RECOVERY_RESTORE_OK")


if __name__ == "__main__":
    main()
