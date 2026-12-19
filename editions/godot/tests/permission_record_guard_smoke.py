"""Saved crew permissions in a format this build cannot read are neither opened up nor replaced.

Crew Permissions are deny switches: a provider is allowed unless its switch is off. This
rehearsal turns two switches off through the desktop, then, with the app closed, saves the
same permissions the way a build with another layout could have written them. The desktop
must not treat a denied provider as allowed, must say that it cannot read the permissions,
must refuse to change them and must leave every byte of the profile as it was. With the
original record put back, the switches are read as saved and a new change is saved.
No model, no network, no shell and no user file.
"""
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
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/permission_record_guard_stage.gd", "--", "--permission-record-guard-stage"]

    def desktop(env, stage, check=None):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        if check:
            check(logs)
        assert result.returncode == 0 and f"PERMISSION_RECORD_GUARD_OK:{stage}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr

    with tempfile.TemporaryDirectory(prefix="liminal-permission-record-") as tmp:
        home = Path(tmp)
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        desktop(env, "deny")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")
        saved = json.loads(profile.read_bytes())
        record = saved["agent_policy"]
        rules, audit = record["rules"], record["audit"]
        assert rules["Moss"]["claude"] is False and rules["June"]["openai"] is False, rules
        assert [(row["agent"], row["permission"], row["enabled"]) for row in audit] == [
            ("Moss", "claude", False), ("June", "openai", False)], audit

        def guarded(changed):
            """Save the permissions as another build could have, open the desktop and try to change them."""
            profile.write_text(json.dumps({**saved, "agent_policy": changed}))
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns

            def held(logs):
                # Checked before the stage's own verdict: what must not happen, in plain words.
                problems = []
                seen, = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("PERMISSION_RECORD_SEEN:")]
                if (seen["moss_claude_allowed"] or seen["june_openai_allowed"]
                        or seen["moss_claude_switch"] != 0 or seen["june_openai_switch"] != 0):
                    problems.append("A provider the saved permissions deny is shown or treated as allowed")
                if profile.read_bytes() != before or profile.stat().st_mtime_ns != stamp:
                    problems.append("Crew permissions this build cannot read were replaced")
                assert not problems, "; ".join(problems) + f" {seen}"
                assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()

            desktop(env, "guarded", held)

        # The same switches under another name, with a format number.
        guarded({"version": 2, "permissions": rules, "audit": audit})
        # The same switches kept as a list of rows.
        guarded({"rules": [{"agent": name, **row} for name, row in rules.items()], "audit": audit})

        # The original record is read as saved, and one more switch is saved with it.
        profile.write_text(json.dumps(saved))
        desktop(env, "readable")
        after = json.loads(profile.read_bytes())
        kept = after["agent_policy"]["rules"]
        assert kept["Moss"]["claude"] is False and kept["June"]["openai"] is False and kept["Kit"]["ollama"] is False, kept
        assert len(after["agent_policy"]["audit"]) == 3
        assert {key: value for key, value in after.items() if key != "agent_policy"} == {
            key: value for key, value in saved.items() if key != "agent_policy"}
    print("GODOT_PERMISSION_RECORD_GUARD_OK")


if __name__ == "__main__":
    main()
