"""Run the packaged review-set journey's keys on the source scene, headless, with nothing of the user's.

The run, its folder of files and its --count are packaged_chosen_source_smoke.py's, with the keys of
fixtures/packaged-several.json, packaged_several_stage.gd and the rule in packaged_several_expect.py.
What each of the three files is told to be, after the restart, is read here on the status line.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_source_smoke as chosen
import packaged_several_expect as several

if __name__ == "__main__":
    chosen.main(several, "several", 1, ("dead_signal",), report=several.report, kind=several.KIND)
