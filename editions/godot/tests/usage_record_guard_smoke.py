"""A saved usage record in a format this build cannot read neither loosens a limit nor is replaced.

Usage limits are local counts of request attempts for each provider and UTC day. This rehearsal
sets Claude to no requests and OpenAI to three a day through the desktop, records three OpenAI
attempts the way the app does, then, with the app closed, saves the same record the way a build
with another layout could have written it. The desktop must not go back to the default limits or
forget the attempts already made, must say that it cannot read the record, must start no request,
must refuse to change a limit and must leave every byte of the profile as it was. With the
original record put back, the limits and attempts are read as saved and a new limit is saved.
No model, no network, no shell and no user file.
"""
from datetime import datetime, timezone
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
    day = datetime.now(timezone.utc).date().isoformat()
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/usage_record_guard_stage.gd", "--", "--usage-record-guard-stage"]

    def desktop(env, stage, check=None):
        result = subprocess.run(stage_script + [stage, day], env=env, capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        if check:
            check(logs)
        assert result.returncode == 0 and f"USAGE_RECORD_GUARD_OK:{stage}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr

    with tempfile.TemporaryDirectory(prefix="liminal-usage-record-") as tmp:
        home = Path(tmp)
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        desktop(env, "limit")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")
        saved = json.loads(profile.read_bytes())
        assert saved["model_usage"] == {"caps": {"claude": 0, "openai": 3}, "days": {}}, saved["model_usage"]
        # Three OpenAI attempts today, one of them with reported tokens, as the app records them.
        caps = saved["model_usage"]["caps"]
        days = {day: {"openai": {"attempts": 3, "reported": 1, "input": 12, "output": 3}}}
        saved["model_usage"] = {"caps": caps, "days": days}

        def guarded(changed):
            """Save the record as another build could have, open the desktop and try to use and change it."""
            profile.write_text(json.dumps({**saved, "model_usage": changed}))
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns

            def held(logs):
                # Checked before the stage's own verdict: what must not happen, in plain words.
                problems = []
                seen, = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("USAGE_RECORD_SEEN:")]
                if seen["claude_limit"] != 0 or seen["claude_box"] != 0 or seen["claude_request"] == "started":
                    problems.append("A provider limited to no requests is given requests again")
                if seen["openai_request"] == "started":
                    problems.append("A request started past a daily limit that was already used up")
                if profile.read_bytes() != before or profile.stat().st_mtime_ns != stamp:
                    problems.append("A usage record this build cannot read was replaced")
                assert not problems, "; ".join(problems) + f" {seen}"
                assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()

            desktop(env, "guarded", held)

        # The same limits under another name, with a format number.
        guarded({"version": 2, "limits": caps, "days": days})
        # The same limits kept as a list of rows.
        guarded({"caps": [{"provider": name, "limit": limit} for name, limit in caps.items()], "days": days})
        # The same attempts kept as a list of rows.
        guarded({"caps": caps, "days": [{"utc_day": day, **cells} for cells in days.values()]})

        # The original record is read as saved, and one more limit is saved with it.
        profile.write_text(json.dumps(saved))
        desktop(env, "readable")
        after = json.loads(profile.read_bytes())
        assert after["model_usage"] == {"caps": {**caps, "ollama": 5}, "days": days}, after["model_usage"]
        assert {key: value for key, value in after.items() if key != "model_usage"} == {
            key: value for key, value in saved.items() if key != "model_usage"}
    print("GODOT_USAGE_RECORD_GUARD_OK")


if __name__ == "__main__":
    main()
