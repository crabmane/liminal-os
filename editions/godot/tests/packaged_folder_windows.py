"""Give DEAD SIGNAL a folder and ABYSSAL a long document in the packaged Windows x64 app, with real keys.

The journey is told in packaged_folder_linux.py. The folder and the document are chosen in Windows'
own choosers with real keys, by packaged_chosen_windows.py, which also says what that does not show.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_windows as chosen
import packaged_folder_expect as folder
import packaged_work_windows as journeys

JOURNEYS = {"folder": (folder, 3, chosen.told, chosen.Chooser, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
