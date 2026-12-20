"""Record, plan and collaborate in SOMNIA through the desktop, closing and reopening the app.

Every step is a separate desktop process that presses its own buttons. One profile runs an
offline sample for June, rides the two real twelve-second trains to SOMNIA and opens the
field journal from the World Directory. It saves an observation, applies a seeded outpost,
saves rooms for June and Kit, queues one offline follow-up for Kit from the collaboration
board, runs it, and finally replaces the outpost, which clears the rooms. Between steps the
saved profile is compared: each step changes one section only, the outpost for a seed is the
same in every process, and no room, seed or follow-up starts work. No model, no network, no
shell and no user file. The newer outpost then checks a separately permitted custom
traveler, whose room and finished task stay with the same ID across a rename.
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
NOTE = "Fog lifted at the east beds.\nTwo markers reset by hand."
SEED, RESEED = "glass tide", "second light"


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    engine = [godot, "--headless", "--path", str(PROJECT), "--script"]
    stage_script = engine + ["res://tests/somnia_desktop_stage.gd", "--", "--somnia-desktop-stage"]
    worker = engine + ["res://src/worker_once.gd", "--", "--worker-once"]

    def last_line(command, env, code=0):
        result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=30)
        assert result.returncode == code, result.stdout + result.stderr
        assert not result.stderr, result.stderr
        return result.stdout.strip().splitlines()[-1]

    def desktop(env, stage):
        """Run one desktop stage and return the outpost it saw when it finished."""
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        assert result.returncode == 0 and f"SOMNIA_DESKTOP_OK:{stage}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr
        layout, = [line for line in logs if line.startswith("SOMNIA_LAYOUT:")]
        return json.loads(layout[len("SOMNIA_LAYOUT:"):])

    def observe(env, *args):
        return json.loads(last_line(engine + ["res://src/runtime_status.gd", "--", *args], env))

    def summary(queued, done):
        return {"version": 1, "operation": "core_summary", "edition": "godot", "available": True,
                "dispatch_paused": False,
                "tasks": {"queued": queued, "running": 0, "waiting": 0, "done": done,
                          "failed": 0, "cancelled": 0, "other": 0}}

    def without(stored, section):
        return {key: value for key, value in stored.items() if key != section}

    with tempfile.TemporaryDirectory(prefix="liminal-somnia-desktop-") as tmp:
        home = Path(tmp)
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        default = desktop(env, "prepare")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")

        def read():
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return json.loads(profile.read_bytes())

        def unchanged(action):
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            value = action()
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return value

        def idle(queued, done):
            """With the app closed, an observer sees the same counts and a worker finds nothing to run."""
            assert unchanged(lambda: observe(env, "--core-summary")) == summary(queued, done)
            assert "No approved worker job" in unchanged(lambda: last_line(worker, env, 1))

        def ride(stored, destination):
            you = stored["multiverse"]["visitors"]["you"]
            assert you["ride"]["to"] == destination, you
            time.sleep(max(0.0, you["ride"]["arrives"] + 0.75 - time.time()))

        def step(stage, before, section):
            """Run one stage and require that only one section of the profile changed."""
            layout = desktop(env, stage)
            after = read()
            assert without(after, section) == without(before, section), stage
            assert after[section] != before[section], stage
            return after, layout

        prepared = read()
        sample, = prepared["workbench"]["tasks"]
        assert sample["crew"] == "June" and sample["state"] == "done", sample
        assert prepared["somnia"] == {} and default["seed"] == "somnia" and len(default["rooms"]) == 6, default
        ride(prepared, "eternal-transit")
        assert desktop(env, "transfer") == default
        ride(read(), "somnia")

        # In SOMNIA: one observation is saved in the travel record's site journal.
        arrived = read()
        recorded, layout = step("record", arrived, "multiverse")
        assert layout == default
        assert recorded["multiverse"]["visitors"]["you"] == {"world": "somnia", "ride": {}}
        assert [(row["name"], row["world"]) for row in recorded["multiverse"]["log"]] == [
            ("departed", "mall"), ("arrived", "eternal-transit"),
            ("departed", "eternal-transit"), ("arrived", "somnia")]
        assert recorded["multiverse"]["sites"] == {"east-garden": NOTE}, recorded["multiverse"]["sites"]
        idle(0, 1)

        # A new seed is applied. The outpost it gives is the same in every later process.
        planned, outpost = step("plan", recorded, "somnia")
        assert planned["somnia"] == {"version": 1, "seed": SEED, "assignments": {}}, planned["somnia"]
        assert outpost["seed"] == SEED and len({room["id"] for room in outpost["rooms"]}) == 6, outpost
        assert not {room["id"] for room in outpost["rooms"]} & {room["id"] for room in default["rooms"]}
        assert {room["type"] for room in outpost["rooms"]} >= {"housing", "commons"}, outpost
        idle(0, 1)

        # Rooms are saved for June and Kit. A room is a plan: nothing is queued or started.
        assigned, layout = step("assign", planned, "somnia")
        assert layout == outpost
        first, second = outpost["rooms"][0]["id"], outpost["rooms"][1]["id"]
        assert assigned["somnia"] == {"version": 1, "seed": SEED, "assignments": {"june": first, "kit": second}}
        idle(0, 1)

        # One offline follow-up is queued for Kit from the collaboration board. It does not run.
        queued, layout = step("followup", assigned, "workbench")
        assert layout == outpost
        one, two = queued["workbench"]["tasks"]
        assert one == sample, one
        assert {key: two[key] for key in ("id", "title", "recipe", "crew", "state", "after", "result")} == {
            "id": 2, "title": "SOMNIA · Arcade QA follow-up", "recipe": "fixture", "crew": "Kit",
            "state": "queued", "after": 1, "result": {}}, two
        assert queued["worker_handoff"] == {}
        idle(1, 1)

        # The board shows the real dependency; the follow-up is approved and run from there.
        paired, layout = step("pair", queued, "workbench")
        assert layout == outpost
        one, two = paired["workbench"]["tasks"]
        assert one == sample and two["state"] == "done" and two["crew"] == "Kit", two
        assert two["result"]["original_passed"] is False and two["result"]["draft_passed"] is True, two
        idle(0, 2)

        # Replacing the outpost clears the rooms and nothing else.
        reseeded, replaced = step("reseed", paired, "somnia")
        assert reseeded["somnia"] == {"version": 1, "seed": RESEED, "assignments": {}}, reseeded["somnia"]
        assert replaced["seed"] == RESEED and replaced != outpost
        idle(0, 2)

        # Reopened once more: everything is shown as saved and looking writes nothing.
        assert unchanged(lambda: desktop(env, "cleared")) == replaced
        assert read()["multiverse"]["sites"] == {"east-garden": NOTE}
        created, _ = step("custom-create", read(), "custom_crew")
        traveler, = created["custom_crew"]["members"]
        assert traveler["name"] == "Kit"
        custom_id = traveler["id"]
        rooms, _ = step("custom-assign", created, "somnia")
        assert rooms["somnia"] == {"version": 2, "seed": RESEED, "assignments": {
            "kit": replaced["rooms"][0]["id"], custom_id: replaced["rooms"][1]["id"]}}
        permitted, _ = step("custom-permit", rooms, "agent_policy")
        rules = permitted["agent_policy"]["rules"][custom_id]
        assert {key for key, value in rules.items() if value is True} == {"offline_fixture"}
        custom_queued, _ = step("custom-queue", permitted, "workbench")
        third = custom_queued["workbench"]["tasks"][2]
        assert (third["id"], third["crew"], third["after"], third["state"], third["result"]) == (
            3, custom_id, 2, "queued", {})
        idle(1, 2)
        custom_done, _ = step("custom-run", custom_queued, "workbench")
        finished = custom_done["workbench"]["tasks"][2]
        assert custom_done["workbench"]["tasks"][:2] == paired["workbench"]["tasks"]
        assert {**finished, "state": "queued", "result": {}} == third
        assert finished["state"] == "done" and finished["result"]["draft_passed"] is True
        renamed, _ = step("custom-rename", custom_done, "custom_crew")
        assert renamed["custom_crew"]["members"] == [{"id": custom_id, "name": "Aster"}]
        assert unchanged(lambda: desktop(env, "custom-reopen")) == replaced
        idle(0, 3)
    print("GODOT_SOMNIA_DESKTOP_REHEARSAL_OK")


if __name__ == "__main__":
    main()
