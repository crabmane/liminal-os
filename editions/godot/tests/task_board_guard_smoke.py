"""A saved task board in a format this build cannot read is never replaced.

The desktop keeps a saved task board only if every row passes its own checks. A board
saved by a different build can fail them, for example with a recipe this build does not
list. This rehearsal makes a real board through the desktop (one finished sample, one
queued), then, with the app closed, changes the saved board the way another build could
have written it. The desktop must open without writing, say that it cannot read the
board, refuse to queue a task or pause dispatch, and leave every byte of the profile as it
was. With the original board put back, it is read as saved and a new task is saved.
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

PROJECT = Path(__file__).resolve().parents[1]


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    engine = [godot, "--headless", "--path", str(PROJECT), "--script"]
    stage_script = engine + ["res://tests/task_board_guard_stage.gd", "--", "--task-board-guard-stage"]
    worker = engine + ["res://src/worker_once.gd", "--", "--worker-once"]

    def last_line(command, env, code=0):
        result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=30)
        assert result.returncode == code, result.stdout + result.stderr
        assert not result.stderr, result.stderr
        return result.stdout.strip().splitlines()[-1]

    def desktop(env, stage, check=None):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        if check:
            check()
        assert result.returncode == 0 and f"TASK_BOARD_GUARD_OK:{stage}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr

    def observe(env, *args):
        return json.loads(last_line(engine + ["res://src/runtime_status.gd", "--", *args], env))

    with tempfile.TemporaryDirectory(prefix="liminal-task-board-") as tmp:
        home = Path(tmp)
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        desktop(env, "fill")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")
        saved = json.loads(profile.read_bytes())
        board = saved["workbench"]
        assert [(row["id"], row["state"]) for row in board["tasks"]] == [(1, "done"), (2, "queued")], board
        assert observe(env, "--core-summary")["tasks"]["done"] == 1

        def guarded(changed, stage):
            """Save the board as another build could have, open the desktop and try to change it."""
            profile.write_text(json.dumps({**saved, "workbench": changed}))
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns

            def untouched():
                # Checked before the stage's own verdict: the file is what must not change.
                assert profile.read_bytes() == before, "A task board this build cannot read was replaced"
                assert profile.stat().st_mtime_ns == stamp and not lock.exists()
                assert not profile.with_suffix(".json.tmp").exists()

            # Read-only observers already treat such a board as unavailable, not as empty.
            summary = observe(env, "--core-summary")
            assert summary["available"] is False and summary["tasks"] is None, summary
            desktop(env, stage, untouched)
            # With the app closed again, a worker run changes nothing either.
            last_line(worker, env, 1)
            untouched()

        # One row carries a recipe this build does not list.
        recipe = copy.deepcopy(board)
        recipe["tasks"][1]["recipe"] = "transcribe"
        guarded(recipe, "guarded-queue")
        # The rows are kept in another layout.
        layout = copy.deepcopy(board)
        layout["tasks"] = {str(row["id"]): row for row in board["tasks"]}
        guarded(layout, "guarded-pause")

        # The original board is read as saved, and a new task is saved after it.
        profile.write_text(json.dumps(saved))
        desktop(env, "readable")
        after = json.loads(profile.read_bytes())
        assert after["workbench"]["tasks"][:2] == board["tasks"], after["workbench"]["tasks"]
        assert [(row["id"], row["state"]) for row in after["workbench"]["tasks"]] == [
            (1, "done"), (2, "queued"), (3, "queued")]
        assert {key: value for key, value in after.items() if key != "workbench"} == {
            key: value for key, value in saved.items() if key != "workbench"}
    print("GODOT_TASK_BOARD_GUARD_OK")


if __name__ == "__main__":
    main()
