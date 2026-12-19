"""Smaller saved records in a format this build cannot read are not replaced by the next save.

Three records are read row by row: the AFTERHOURS department ledger, each traveler's carriage
desk and each crew member's memory references. This rehearsal fills one of each through the
desktop, then, with the app closed, saves each the way a build with another layout, a longer
limit or a larger list could have written it. For every such record the desktop must say that
it cannot read it, must refuse the next save and must leave every byte of the profile as it
was. With the original records put back, all three are read as saved and a new change to each
is saved. No model, no network, no shell and no user file.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
NOTE = "Opening plan"
BRIEF = "Check the loading dock before nine."
NOTES = "Platform 4, window seat."


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/saved_rows_guard_stage.gd", "--", "--saved-rows-guard-stage"]

    def desktop(env, stage):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr
        return result.returncode == 0 and f"SAVED_ROWS_GUARD_OK:{stage}" in logs, logs, result.stdout + result.stderr

    with tempfile.TemporaryDirectory(prefix="liminal-saved-rows-") as tmp:
        home = Path(tmp)
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        passed, _, output = desktop(env, "fill")
        assert passed, output
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")
        saved = json.loads(profile.read_bytes())
        ledger, desks, memory = saved["afterhours"], saved["rail_desks"], saved["crew_memory"]
        assert ledger == {"assignments": {"June": "creative"}, "briefs": {"research": BRIEF}, "links": [], "handoffs": {}}, ledger
        assert desks == {"you": {"mode": "Writing desk", "notes": NOTES, "task": 0}}, desks
        (reference,), = memory.values()
        assert list(memory) == ["June"] and (reference["title"], reference["kind"]) == (NOTE, "Decision"), memory

        problems = []

        def guarded(stage, section, changed, what):
            """Save one record as another build could have, open the desktop and try to change it."""
            profile.write_text(json.dumps({**saved, section: changed}))
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            passed, logs, output = desktop(env, stage)
            seen, = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("SAVED_ROWS_SEEN:")]
            found = []
            if not seen["notice"]:
                found.append("was shown without saying that it could not be read")
            if profile.read_bytes() != before or profile.stat().st_mtime_ns != stamp:
                found.append("was replaced")
            if found:
                problems.append(f"{what} {' and '.join(found)} {seen}")
            elif not passed:
                problems.append(f"{what}: the desktop stage failed. {output}")
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()

        # The department ledger: briefs as a list of rows, other field names with a format number,
        # and a brief longer than this build allows.
        guarded("ledger", "afterhours", {**ledger, "briefs": [{"department": "research", "body": BRIEF}]},
                "A department ledger with briefs kept as rows")
        guarded("ledger", "afterhours", {"version": 2, "departments": ledger["assignments"], "notes": ledger["briefs"]},
                "A department ledger under other field names")
        guarded("ledger", "afterhours", {**ledger, "briefs": {"research": "Longer brief. " * 120}},
                "A department ledger with a brief longer than this build allows")

        # A carriage desk: longer notes than this build allows, other field names, and a row kept as a list.
        row = desks["you"]
        guarded("desk", "rail_desks", {"you": {**row, "notes": "Longer notes. " * 100}},
                "A carriage desk with notes longer than this build allows")
        guarded("desk", "rail_desks", {"you": {"cabin": row["mode"], "text": row["notes"], "pinned": 0}},
                "A carriage desk under other field names")
        guarded("desk", "rail_desks", {"you": [row["mode"], row["notes"], 0]},
                "A carriage desk kept as a list")
        guarded("desk-plan", "rail_desks", {"you": [row["mode"], row["notes"], 0]},
                "A carriage desk kept as a list, when a destination is saved for the same traveler,")

        # Memory references: kept under their titles, and more of them than this build lists.
        guarded("memory", "crew_memory", {"June": {reference["title"]: reference}},
                "Memory references kept under their titles")
        more = [{"title": f"Earlier note {index}", "kind": "Reference", "proof": "0" * 64, "at": reference["at"]}
                for index in range(1, 25)]
        guarded("memory", "crew_memory", {"June": [reference] + more},
                "More memory references than this build lists")
        assert not problems, "; ".join(problems)

        # The original records are read as saved, and one more change to each is saved with them.
        profile.write_text(json.dumps(saved))
        passed, _, output = desktop(env, "readable")
        assert passed, output
        after = json.loads(profile.read_bytes())
        assert after["afterhours"] == {**ledger, "assignments": {"June": "creative", "Kit": "operations"}}, after["afterhours"]
        assert after["rail_desks"] == {"you": {**row, "notes": NOTES + " Second line."}}, after["rail_desks"]
        kept = after["crew_memory"]["June"]
        assert [(item["title"], item["kind"]) for item in kept] == [(NOTE, "Preference"), (NOTE, "Decision")], kept
        assert kept[1] == reference
        changed = ("afterhours", "rail_desks", "crew_memory")
        assert {key: value for key, value in after.items() if key not in changed} == {
            key: value for key, value in saved.items() if key not in changed}
    print("GODOT_SAVED_ROWS_GUARD_OK")


if __name__ == "__main__":
    main()
