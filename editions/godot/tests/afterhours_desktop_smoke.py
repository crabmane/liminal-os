"""Hand one finished task across AFTERHOURS departments through the desktop, closing and reopening the app.

Every step is a separate desktop process that presses its own buttons. One profile runs an
offline sample for June, rides the two real twelve-second trains to AFTERHOURS and opens the
operations floor from the World Directory. It then links the result to Research, hands it to
Engineering, shows that Engineering cannot acknowledge it while June sits in another
department, withdraws it, sends it again, acknowledges it and queues one offline follow-up.
Between steps the saved profile is compared: department steps change the department ledger
only, the follow-up adds one queued task and nothing ever runs. No model, no network, no
shell and no user file.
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
TITLE = "Sample to hand across departments"


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    engine = [godot, "--headless", "--path", str(PROJECT), "--script"]
    stage_script = engine + ["res://tests/afterhours_desktop_stage.gd", "--", "--afterhours-desktop-stage"]
    worker = engine + ["res://src/worker_once.gd", "--", "--worker-once"]

    def last_line(command, env, code=0):
        result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=30)
        assert result.returncode == code, result.stdout + result.stderr
        assert not result.stderr, result.stderr
        return result.stdout.strip().splitlines()[-1]

    def desktop(env, stage):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        assert result.returncode == 0 and f"AFTERHOURS_DESKTOP_OK:{stage}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr

    def observe(env, *args):
        return json.loads(last_line(engine + ["res://src/runtime_status.gd", "--", *args], env))

    def summary(queued, done):
        return {"version": 1, "operation": "core_summary", "edition": "godot", "available": True,
                "dispatch_paused": False,
                "tasks": {"queued": queued, "running": 0, "waiting": 0, "done": done,
                          "failed": 0, "cancelled": 0, "other": 0}}

    def without(stored, *sections):
        return {key: value for key, value in stored.items() if key not in sections}

    with tempfile.TemporaryDirectory(prefix="liminal-afterhours-desktop-") as tmp:
        home = Path(tmp)
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        desktop(env, "prepare")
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

        prepared = read()
        sample, = prepared["workbench"]["tasks"]
        assert sample["title"] == TITLE and sample["crew"] == "June" and sample["state"] == "done", sample
        ride(prepared, "eternal-transit")
        desktop(env, "transfer")
        ride(read(), "afterhours")

        # In AFTERHOURS: link the finished sample to June's department.
        desktop(env, "link")
        linked = read()
        assert linked["multiverse"]["visitors"]["you"] == {"world": "afterhours", "ride": {}}
        assert [(row["name"], row["world"]) for row in linked["multiverse"]["log"]] == [
            ("departed", "mall"), ("arrived", "eternal-transit"),
            ("departed", "eternal-transit"), ("arrived", "afterhours")]
        assert linked["afterhours"]["links"] == [1] and linked["afterhours"]["handoffs"] == {}, linked["afterhours"]
        assert without(linked, "multiverse", "afterhours") == without(prepared, "multiverse", "afterhours")
        idle(0, 1)

        def department_step(stage, before):
            """Run one floor stage and require that only the department ledger changed."""
            desktop(env, stage)
            after = read()
            assert without(after, "afterhours") == without(before, "afterhours"), stage
            idle(0, 1)
            return after

        # Hand the result to Engineering. It is a saved reference; nothing starts.
        sent = department_step("send", linked)
        pending = sent["afterhours"]["handoffs"]
        assert list(pending) == ["1"], pending
        assert {key: pending["1"][key] for key in ("title", "source", "destination", "state", "received_utc")} == {
            "title": TITLE, "source": "research", "destination": "engineering", "state": "pending",
            "received_utc": ""}, pending
        assert len(pending["1"]["revision"]) == 64 and "followup" not in pending["1"], pending
        assert sent["afterhours"]["links"] == [1]

        # June moves to another department: the handoff stays saved but cannot be acknowledged.
        moved = department_step("move", sent)
        assert moved["afterhours"]["assignments"] == {"June": "creative"}, moved["afterhours"]
        assert moved["afterhours"]["handoffs"] == pending
        back = department_step("blocked", moved)
        assert back["afterhours"]["assignments"] == {"June": "research"}, back["afterhours"]
        assert back["afterhours"]["handoffs"] == pending

        # The sending department withdraws it, then sends the same result again.
        withdrawn = department_step("withdraw", back)
        assert withdrawn["afterhours"]["handoffs"] == {} and withdrawn["afterhours"]["links"] == [1]
        resent = department_step("send", withdrawn)
        assert resent["afterhours"]["handoffs"] == pending, "The same result produced a different handoff"

        # The receiving department acknowledges it after a restart. No task starts or changes owner.
        received = department_step("receive", resent)
        receipt = received["afterhours"]["handoffs"]["1"]
        assert receipt["state"] == "received" and receipt["received_utc"], receipt
        assert {**receipt, "state": "pending", "received_utc": ""} == pending["1"], receipt
        assert received["workbench"]["tasks"] == [sample]

        # One offline follow-up is queued for Kit. It is linked to the handoff and does not run.
        desktop(env, "followup")
        queued = read()
        assert without(queued, "afterhours", "workbench") == without(received, "afterhours", "workbench")
        first, second = queued["workbench"]["tasks"]
        assert first == sample, first
        assert {key: second[key] for key in ("id", "title", "recipe", "crew", "state", "after", "result")} == {
            "id": 2, "title": "Arcade follow-up for #1", "recipe": "fixture", "crew": "Kit",
            "state": "queued", "after": 1, "result": {}}, second
        assert queued["afterhours"]["links"] == [1, 2], queued["afterhours"]
        assert queued["afterhours"]["handoffs"] == {"1": {**receipt, "followup": 2}}, queued["afterhours"]
        assert queued["worker_handoff"] == {}, queued["worker_handoff"]
        idle(1, 1)
        assert unchanged(lambda: observe(env, "--task-trace", "2"))["state"] == "queued"

        # Reopened once more: everything is shown as saved and looking writes nothing.
        unchanged(lambda: desktop(env, "settled"))
        idle(1, 1)
        custom_home = home / "separate-custom-profile"
        custom_home.mkdir()
        env.update({key: str(custom_home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        desktop(env, "custom-send")
        custom_profile, = custom_home.rglob("colony-v1.json")
        sent = json.loads(custom_profile.read_bytes())
        agent, = sent["custom_crew"]["members"]
        assert sent["afterhours"]["assignments"] == {agent["id"]: "creative"}
        assert sent["afterhours"]["handoffs"]["1"]["state"] == "pending"
        assert sent["model_usage"] == {} and sent["worker_handoff"] == {}
        desktop(env, "custom-rename")
        renamed = json.loads(custom_profile.read_bytes())
        assert without(renamed, "custom_crew") == without(sent, "custom_crew")
        desktop(env, "custom-receive")
        received = json.loads(custom_profile.read_bytes())
        assert without(received, "afterhours") == without(renamed, "afterhours")
        assert received["afterhours"]["handoffs"]["1"]["state"] == "received"
        desktop(env, "custom-followup")
        followed = json.loads(custom_profile.read_bytes())
        assert followed["workbench"]["tasks"][0] == received["workbench"]["tasks"][0]
        followup = followed["workbench"]["tasks"][1]
        assert followup["crew"] != "Kit" and followup["state"] == "queued" and followup["result"] == {}
        assert followed["afterhours"]["handoffs"]["1"]["followup"] == 2 and followed["worker_handoff"] == {}
    print("GODOT_AFTERHOURS_DESKTOP_REHEARSAL_OK")


if __name__ == "__main__":
    main()
