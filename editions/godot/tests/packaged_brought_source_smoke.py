"""Run the packaged written-and-brought-in journey's keys on the source scene, headless, with nothing of the user's.

The run, its folder of files and its --count are packaged_chosen_source_smoke.py's, with the keys of
fixtures/packaged-brought.json, packaged_brought_stage.gd and the rule in packaged_brought_expect.py.
What each review says, why a file is refused and what the restart shows are read here.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_brought_expect as brought
import packaged_chosen_source_smoke as chosen

if __name__ == "__main__":
    chosen.main(brought, "brought", 5, shown=("multiverse", "afterhours", "custom_crew", "world_packages"))
