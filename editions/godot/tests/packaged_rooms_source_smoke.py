"""Run the packaged community-room journey's keys on the source scene, headless, with nothing of the user's.

The run, its folder of files and its --count are packaged_chosen_source_smoke.py's, with the keys of
fixtures/packaged-rooms.json, packaged_rooms_stage.gd and the rule in packaged_rooms_expect.py.
What each review says, why a room is refused or kept and what the walk shows are read here. The
clipboard is not: a headless engine has none, and the stage keeps the text in its place.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_source_smoke as chosen
import packaged_rooms_expect as rooms

if __name__ == "__main__":
    chosen.main(rooms, "rooms", 7, shown=("world_packages", "world_layouts"))
