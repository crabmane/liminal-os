"""Type four costs into AFTERHOURS, remove one and save the operations report in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-costs.json to the focused window. In the first run a cost in dollars and one of a
tenth of a euro are typed. A third is typed with a comma in its amount, which must save nothing,
then with a point; and the same cost is typed once more by mistake. The window is asked to close. In
the second run the mistake is opened and kept, then opened again and removed, and the operations
report is opened and saved. A third run is opened and closed with no key.

After every step the whole saved profile must be what packaged_costs_expect.py works out, so a
step may change its own part and nothing else, and a step that saves nothing must leave the file
byte for byte. The saved report must be, to the letter, the text worked out here: every sum in its
own currency, a tenth and two tenths as 0.30, and no note. No other file may appear beside the
profile. Each start and each close must leave the profile as it was.

What a page says and where the keyboard focus is cannot be read from outside the app;
packaged_costs_source_smoke.py reads them. The app, its starts, its keys and its closing are
packaged_work_linux.py's. Linux x64 and ARM64. The costs are made up. No pointer, file chooser,
clipboard, model, screen reader, installer or signature is exercised.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_costs_expect as rule
from packaged_keys_linux import Listener
from packaged_work_linux import Packaged

SAVES = sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part])


class Costs(Packaged):
    """The work rehearsal's steps, held to this journey's rule and its own text of the report."""
    after = staticmethod(rule.after)
    word = "costs"
    kind = rule.KIND

    def report(self):
        return rule.report(json.loads(self.kept)) if self.reported else None


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-costs-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Costs(str(Path(sys.argv[1]).resolve()), Path(tmp))
        for steps in (rule.FIXTURE["first"], rule.FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.reported and packaged.saves == SAVES == 5, (packaged.reported, packaged.saves)
        line = rule.told(json.loads(packaged.kept))
    print("GODOT_PACKAGED_COSTS_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, **line}))


if __name__ == "__main__":
    main()
