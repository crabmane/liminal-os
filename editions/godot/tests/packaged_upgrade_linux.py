"""Do saved work with real keys across an upgrade of the packaged Linux app, and across a roll-back.

The arguments are two packaged apps' own executables: one exported from an earlier commit and
one from this commit. Run inside a disposable X11 server with xdotool on the path. The five
journeys of packaged_work_linux.py, packaged_somnia_linux.py, packaged_afterhours_linux.py,
packaged_crew_linux.py and packaged_staff_linux.py each have a first run, a second that can
only do its part from what the first saved, and a third that is opened and closed with no key.
Here each journey is made twice, on a data folder of its own:

    upgrade     the earlier app, then this one, then the earlier one with no key
    roll-back   this app, then the earlier one, then this one with no key

After every step the whole profile must be what the journey's own rule works out, whichever app
saved it, and every start and close must leave it byte for byte. What each journey does, how
keys are sent and what cannot be seen from outside are told in those files.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

import packaged_afterhours_linux as afterhours
import packaged_crew_linux as crew
from packaged_keys_linux import Listener
import packaged_somnia_linux as somnia
import packaged_staff_expect as staff_rule
import packaged_staff_linux as staff
from packaged_upgrade import logged, same, rule_for_app
import packaged_work_linux as work

JOURNEYS = {"work": (work.Packaged, work.FIXTURE, 8), "somnia": (somnia.Outpost, somnia.FIXTURE, somnia.SAVES),
            "afterhours": (afterhours.Floor, afterhours.FIXTURE, afterhours.SAVES),
            "crew": (crew.Quarters, crew.FIXTURE, crew.SAVES), "staff": (staff.Office, staff.FIXTURE, staff.SAVES)}


def main():
    apps = sys.argv[1:3]
    words = sys.argv[3:] or list(JOURNEYS)
    if (sys.platform != "linux" or not os.environ.get("DISPLAY") or len(apps) != 2 or not all(Path(app).is_file() for app in apps)
            or any(word not in JOURNEYS for word in words)):
        raise SystemExit("Run on Linux inside a disposable X11 server and give the earlier packaged app, this one, and "
                         "after them any of: " + " ".join(JOURNEYS) + ".")
    if same(*apps):
        raise SystemExit("Both arguments are the same app.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    earlier, current = (str(Path(app).resolve()) for app in apps)
    seen = {}
    for word in words:
        kind, fixture, saves = JOURNEYS[word]
        for way, order in (("upgrade", (earlier, current, earlier)), ("roll-back", (current, earlier, current))):
            with tempfile.TemporaryDirectory(prefix=f"liminal-{way}-{word}-") as tmp:
                desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
                packaged = kind(order[0], Path(tmp))
                staff_rule.LOGGED = logged(way)
                for app, steps in zip(order, (fixture["first"], fixture["restart"], [])):
                    packaged.app = app
                    packaged.after = rule_for_app(kind.after, word, app, earlier)
                    try:
                        packaged.run(steps)
                    except AssertionError as wrong:
                        raise AssertionError(f"{word}, {way}, with {'the earlier' if app == earlier else 'this'} app: {wrong}") from None
                desk.close()
                text = packaged.log.read_text(encoding="utf-8", errors="replace")
                assert "ERROR:" not in text, f"{word}, {way}: the app reported errors: {text[-3000:]}"
                assert packaged.saves == saves, (word, way, packaged.saves)
            seen[f"{word} {way}"] = packaged.saves
    print("GODOT_PACKAGED_UPGRADE_KEYS_OK " + json.dumps(seen))


if __name__ == "__main__":
    main()
