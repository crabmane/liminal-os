"""Walk the Platform 13 service concourse in the real desktop scene and check it saves nothing.

Every step is a separate desktop process against a disposable profile. On a profile that has
never been saved, the keyboard alone opens 12 Hypernet from the district picker, opens the
concourse, walks to the directory and the maintenance sign and reads each with Enter, is
stopped by the railway void and by the closed shutter, and returns with Escape and through the
doorway; afterwards no profile file exists. A second profile first saves one comfort setting
(reduced motion). After a restart the pointer alone does the same from the colony map: a click
on each sign, on a tile, on the void, on the doorway's sign, on the side panel's buttons and on
the top bar. After another restart the World Directory, a shared tool and the district picker
are used while the concourse is open. The saved profile is compared around both: the concourse
changes no byte of it and leaves no case, ticket or platform record. No model, no network, no
shell and no user file.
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
    stage_script = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/concourse_desktop_stage.gd", "--", "--concourse-desktop-stage"]
    used = {"clicks": 0, "keys": 0}

    def run(env, stage):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=180)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        passed = result.returncode == 0 and f"CONCOURSE_DESKTOP_OK:{stage}" in logs
        assert passed and not any(line.startswith("SCRIPT ERROR") for line in logs), result.stdout + result.stderr
        counted, = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("CONCOURSE_DESKTOP_USED:")]
        for key in used:
            used[key] += counted[key]
        return counted

    def isolated(home):
        home.mkdir()
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        return env

    with tempfile.TemporaryDirectory(prefix="liminal-concourse-desktop-") as tmp:
        # A profile that was never saved: the keyboard route there and back saves nothing at all.
        fresh = Path(tmp) / "fresh"
        keyboard = run(isolated(fresh), "keyboard")
        assert keyboard["clicks"] == 0 and keyboard["keys"] > 60, keyboard
        assert not list(fresh.rglob("colony-v1.json*")), "the keyboard route saved a profile"

        # A saved profile with reduced motion: the pointer route and the tools change no byte of it.
        home = Path(tmp) / "home"
        env = isolated(home)
        run(env, "prepare")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")
        assert json.loads(profile.read_bytes())["reduce_motion"] is True

        def unchanged(stage):
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            counted = run(env, stage)
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"{stage} changed the profile"
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return counted

        pointer = unchanged("pointer")
        assert pointer["keys"] == 0 and pointer["clicks"] == 13, pointer
        unchanged("tools")
        saved = profile.read_text().lower()
        assert not any(word in saved for word in ("platform", "ticket", "casebook", "concourse")), "a case record was saved"

    print(f"CONCOURSE_DESKTOP_SMOKE_OK keys={used['keys']} clicks={used['clicks']}")


if __name__ == "__main__":
    main()
