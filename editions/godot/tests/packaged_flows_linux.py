"""Save, run, review and clear workflows for the sample guide checks in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-flows.json to the focused window. In the first run a recipe is
renamed and saved, run on a sample with one fitting guide and approved, its draft is saved as a
file, it is run on a sample with two, which stops it, and a step is added and saved as the next
revision. In the second run the revision is run on the last sample and its draft is declined; the
checks are cleared, which takes the runs with them, and then the recipes. A third run is opened and
closed with no key.

After every step the whole saved profile must be what packaged_flows_expect.py works out, so
opening the page and changing a recipe on it must save nothing, a saved recipe must stay as it was
when a revision is saved, and a run must keep the check it made and the decision. The draft must be
one file in a folder of its own beside the profile, with exactly the expected text; nothing sends
it. That no draft exists before the review is approved, a sample that changed before it, paused
dispatch and every recipe that is refused are shown in guide_flow_smoke.gd, not here. What the page
says cannot be read from outside the app; packaged_flows_source_smoke.py reads it. The app, its
starts, its keys and its closing are packaged_work_linux.py's. Linux x64 and ARM64. No pointer, file
chooser, clipboard, model, screen reader, installer or signature is exercised.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
from packaged_keys_linux import Listener
import packaged_flows_expect as rule
from packaged_work_linux import Packaged

SAVES = sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part])


class Flows(Packaged):
    """The work rehearsal's steps, held to this journey's rule and its own kind of file."""
    after = staticmethod(rule.after)
    word = "flows"
    kind = rule.KIND

    def report(self):
        return rule.report() if self.reported else None


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-flows-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Flows(str(Path(sys.argv[1]).resolve()), Path(tmp))
        for steps in (rule.FIXTURE["first"], rule.FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == SAVES == 9 and packaged.reported, (packaged.saves, packaged.reported)
        line = rule.told(json.loads(packaged.kept))
    print("GODOT_PACKAGED_FLOWS_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, **line}))


if __name__ == "__main__":
    main()
