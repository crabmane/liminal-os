"""Run the packaged folder journey's keys on the source scene, headless, with nothing of the user's.

The run, its folder of files and its --count are packaged_chosen_source_smoke.py's, with the keys of
fixtures/packaged-folder.json, packaged_folder_stage.gd and the rule in packaged_folder_expect.py.
What the listing names, what the search finds and shows, and why a file is refused are read here.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_source_smoke as chosen
import packaged_folder_expect as folder

if __name__ == "__main__":
    chosen.main(folder, "folder", 3)
