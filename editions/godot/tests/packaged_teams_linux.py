"""Hire two sub-agents, put one under the other, hand a task down to them, fire their lead and save the team report in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-teams.json to the focused window. In the first run finch and wren are hired
under June in the HR Department; Teams and leads moves wren under finch; Crew Permissions allows
both the offline Arcade sample and nothing else; a sample is queued for June, handed down to
finch, handed down again to wren, and approved and run there; and a second one is queued for
finch. The window is asked to close. In the second run finch is fired, wren is moved to Moss, and
the team report is opened and saved. A third run is opened and closed with no key.

After every step the whole saved profile must be what packaged_teams_expect.py works out, so a
step may change its own part and nothing else, and a step that saves nothing must leave the file
byte for byte. A move must write the new lead and a new revision for the one who moved and leave
the other staff file alone. Handing down must change a task's owner, write down the last one and
run nothing. The firing must, in one save, take finch off staff, take the permission, cancel the
task still queued, and put wren back under June with a new revision, while the finished task keeps
its result and both of its former owners. The saved report must be, to the letter, the text worked
out here from the profile, and hold no title of a task. No other file may appear beside the
profile. Each start and each close must leave the profile as it was.

What a page says and where the keyboard focus is cannot be read from outside the app;
packaged_teams_source_smoke.py reads them. The app, its starts, its keys and its closing are
packaged_work_linux.py's. Linux x64 and ARM64. No pointer, file chooser, clipboard, model, screen
reader, installer or signature is exercised, and nobody is on a train or answering when the staff
files change.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_teams_expect as rule
from packaged_keys_linux import Listener
from packaged_work_linux import Packaged

SAVES = sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part])


class Teams(Packaged):
    """The work rehearsal's steps, held to this journey's rule and its own kind of report."""
    after = staticmethod(rule.after)
    word = "teams"
    kind = rule.KIND

    def report(self):
        return rule.report(json.loads(self.kept)) if self.reported else None


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-teams-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Teams(str(Path(sys.argv[1]).resolve()), Path(tmp))
        for steps in (rule.FIXTURE["first"], rule.FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.reported and packaged.saves == SAVES == 12, (packaged.reported, packaged.saves)
        line = rule.told(json.loads(packaged.kept))
    print("GODOT_PACKAGED_TEAMS_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, **line}))


if __name__ == "__main__":
    main()
