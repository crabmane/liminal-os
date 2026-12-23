"""Check the keyboard routes to the two Copy buttons on the source desktop scene.

fixtures/packaged-clipboard.json lists three keyboard routes on one saved profile. Two of them
reach the Copy button of a reviewed export (CROSSROADS canon, ABYSSAL citation report) with F6,
Tab and Enter alone, and both pass through text boxes on the way: the claim box on the archive
screen and the read-only box that shows the export. Tab leaves a text box here, as it leaves any
other control. Without that the keyboard stops inside the box and neither route arrives. The third
route is the exception: a POOLNET draft keeps a typed tab, and Escape leaves it for Save.

Each route runs in its own engine process on its own copy of the profile. Every step must leave
the keyboard focus and the screen where the fixture says, the reviewed text the focus passes
through must be the export rebuilt from the saved profile without the app's export code, and the
profile file must be byte for byte what it was. The profile itself is pinned too: it must be what
the clipboard rehearsal's seed stage writes through the real screens today, apart from the time
of the citation. The headless desktop has no clipboard, so the Copy button is reached and not
pressed; the packaged rehearsals press it and read the clipboard. No pointer, no model, no
network, no shell and no user file.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from packaged_clipboard_expect import PROFILE, WORLDS, check

PROJECT = Path(__file__).resolve().parents[1]
FIXTURES = PROJECT / "tests" / "fixtures"
PLAN = json.loads((FIXTURES / "packaged-clipboard.json").read_text(encoding="utf-8"))
SAVED = (FIXTURES / "packaged-clipboard-profile.json").read_bytes()
DATA = Path("godot") / "app_userdata" / "LIMINAL OS Godot"


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--audio-driver", "Dummy", "--script"]
    profile = json.loads(SAVED)
    routes = PLAN["routes"]
    assert tuple(PLAN["packaged"]) == WORLDS and set(routes) == set(WORLDS) | {"poolnet"}, PLAN

    def run(home, script, arguments, marker):
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        result = subprocess.run(godot + [script, "--"] + arguments, env=env, capture_output=True,
                                encoding="utf-8", timeout=120)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        passed = result.returncode == 0 and marker in logs
        assert passed and not any(line.startswith("SCRIPT ERROR") for line in logs), result.stdout + result.stderr
        return logs

    def at_rest(folder):
        # No writer lease and no half-written file is left beside the profile.
        return sorted(path.name for path in folder.iterdir() if path.name != "logs") == [PROFILE]

    with tempfile.TemporaryDirectory(prefix="liminal-packaged-clipboard-source-") as tmp:
        tmp = Path(tmp)

        # The saved profile is what the real screens write: the seed stage approves one canon entry
        # and cites one pasted source through them. Only the time of the citation differs.
        seeded_home, link = tmp / "seeded", tmp / "link"
        seeded_home.mkdir()
        link.mkdir()
        run(seeded_home, "res://tests/clipboard_x11_stage.gd", ["--clipboard-x11-stage", "seed", str(link)], "CLIPBOARD_X11_OK:seed")
        assert at_rest(seeded_home / DATA), list((seeded_home / DATA).iterdir())
        seeded = (seeded_home / DATA / PROFILE).read_bytes()
        then, now = (json.loads(blob)["abyssal"]["rows"][0]["utc"] for blob in (SAVED, seeded))
        assert len(then) == len(now) == 20 and seeded.count(now.encode()) == 1, (then, now)
        assert seeded.replace(now.encode(), then.encode()) == SAVED, seeded

        for name, steps in routes.items():
            home = tmp / name
            folder = home / DATA
            folder.mkdir(parents=True)
            (folder / PROFILE).write_bytes(SAVED)
            logs = run(home, "res://tests/packaged_clipboard_stage.gd", ["--packaged-clipboard-stage", name],
                       f"PACKAGED_CLIPBOARD_STAGE_OK:{name}")
            seen = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("PACKAGED_CLIPBOARD_SEEN:")]
            for step in seen:
                print("PACKAGED_CLIPBOARD_SEEN:" + json.dumps({key: step[key] for key in ("name", "focus", "title")}, ensure_ascii=False))
            walked = [step for step in steps if "copies" not in step]
            assert [(step["name"], step["focus"], step["title"]) for step in seen] == \
                [(step["name"], step["focus"], step["title"]) for step in walked], seen
            assert all(step["key"] != "shift+Tab" for step in steps), steps
            # Looking and walking saves nothing.
            assert (folder / PROFILE).read_bytes() == SAVED and at_rest(folder), list(folder.iterdir())

            if name in WORLDS:
                # The route ends one Enter short of the copy, with the focus on that world's Copy button,
                # one Tab after the read-only box that shows exactly what would be copied.
                assert steps[-1] == {"name": "copy", "key": "Return", "times": 1, "copies": name}, steps[-1]
                assert seen[-1]["focus"].startswith("Copy ") and walked[-1]["key"] == "Tab" and walked[-1]["times"] == 1, seen[-1]
                assert seen[-2]["focus"] == "TextEdit", seen[-2]
                check(name, seen[-2]["text"], profile)
                # Every text box on the way was entered and left by Tab alone.
                boxes = [index for index, step in enumerate(seen) if step["focus"] == "TextEdit"]
                assert boxes and all(walked[index]["key"] == "Tab" and walked[index + 1]["key"] == "Tab" and
                                     seen[index + 1]["focus"] != "TextEdit" for index in boxes), seen
            else:
                # The draft is the one box that keeps a typed tab, and Escape is its way out.
                opened, typed, left = seen[-3:]
                assert (walked[-2]["key"], walked[-1]["key"]) == ("Tab", "Escape"), walked[-2:]
                assert opened["focus"] == typed["focus"] == "TextEdit" and opened["text"] == "" and typed["text"] == "\t", (opened, typed)
                assert left["focus"] == "Save draft and preferences", left
    print("GODOT_PACKAGED_CLIPBOARD_SOURCE_OK")


if __name__ == "__main__":
    main()
