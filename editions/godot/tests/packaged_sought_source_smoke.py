"""Run the keys of the packaged journey through the ways of searching on the source scene, headless, with nothing of the user's.

The run, its files and its --count are packaged_chosen_source_smoke.py's, with the keys of
fixtures/packaged-sought.json, packaged_sought_stage.gd and the rule in packaged_sought_expect.py.
Which entry the list shows, what each search says it looked for, and every line it found are read here.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_source_smoke as chosen
import packaged_sought_expect as sought

if __name__ == "__main__":
    chosen.main(sought, "sought", 2)
