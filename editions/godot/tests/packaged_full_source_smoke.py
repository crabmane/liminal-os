"""Run the keys of the packaged journey at the app's limits on the source scene, headless, with nothing of the user's.

The run, its files and its --count are packaged_chosen_source_smoke.py's, with the keys of
fixtures/packaged-full.json, packaged_full_stage.gd and the rule in packaged_full_expect.py.
What the parts are, what each search finds and shows, and why a file is not read are read here.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_source_smoke as chosen
import packaged_full_expect as full

if __name__ == "__main__":
    chosen.main(full, "full", 2)
