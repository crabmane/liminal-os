"""Run the packaged wide journey's keys on the source scene, headless, with nothing of the user's.

The run, its files and its --count are packaged_chosen_source_smoke.py's, with the keys of
fixtures/packaged-wide.json, packaged_wide_stage.gd and the rule in packaged_wide_expect.py.
What the parts are, what each search finds and shows, and why a file is not read are read here.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_source_smoke as chosen
import packaged_wide_expect as wide

if __name__ == "__main__":
    chosen.main(wide, "wide", 2)
