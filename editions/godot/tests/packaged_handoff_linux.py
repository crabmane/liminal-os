"""Give June a model task, hand it over and save the report, in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-handoff.json to the focused window. In the first run an Archive note is
written; a task is queued for June to review it with a model, approved, sent and answered;
the finished task is linked to Research and handed to Engineering. The window is asked to
close. A second run acknowledges the handoff, which it can only do from what the first one
saved, sends June one chat message, and opens and saves the operations report. A third run is
opened and closed with no key.

The model is model_stand_in.py on this machine, at the one address the app uses for Ollama;
it answers with fixed sentences and fixed token counts and is no model. It holds each answer
back until what the app saved before it has been read, and after each step it must have been
sent what the fixture allows by then and nothing more, byte for byte: so linking, handing
over, acknowledging and reporting send nothing there. No other address is watched.

After every step the whole saved profile must be what packaged_handoff_expect.py works out,
so a step may change its own part and nothing else, and a step that saves nothing must leave
the file byte for byte. The saved report must be one file with exactly the expected text. Its
figures are the stand-in's own counts: one task's tokens under Research, and the tokens of
both requests, the chat's too, under provider requests. Each start and each close must leave
the profile as it was.

Not shown: a live model, a request that fails or comes without token counts (the source test
afterhours_report_smoke.py has both), and what the report's page says, which cannot be read
from outside the app: packaged_handoff_source_smoke.py checks the same fixture on the source
scene. The app, its starts, its keys and its closing are packaged_work_linux.py's, and the
stand-in's part is packaged_traveler_linux.py's. Linux x64 and ARM64. No pointer, screen
reader, installer or signature is exercised.

When LIMINAL_KEYS_SHOTS names a folder and ImageMagick's import is on the path, a picture of
the screen is kept there after each saving step and at a failure, for a person reading the
run. The test does not look at the pictures.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_stand_in import StandIn
import packaged_handoff_expect as rule
from packaged_keys_linux import Listener
from packaged_traveler_linux import Quarters

SAVES = sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part])


class Handover(Quarters):
    """The traveler rehearsal's steps and stand-in, held to this journey's rule and report."""
    rule = rule
    after = staticmethod(rule.after)
    word = "handoff"

    def report(self):
        return rule.report(json.loads(self.kept)) if self.reported else None


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-handoff-") as tmp, StandIn(hold=True) as model:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Handover(str(Path(sys.argv[1]).resolve()), Path(tmp))
        packaged.model = model
        for steps in (rule.FIXTURE["first"], rule.FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.reported and packaged.saves == SAVES == 9, (packaged.reported, packaged.saves)
        line = rule.told(json.loads(packaged.kept), model)
    print("GODOT_PACKAGED_HANDOFF_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, **line}))


if __name__ == "__main__":
    main()
