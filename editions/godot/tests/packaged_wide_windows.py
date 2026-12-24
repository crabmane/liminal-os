"""Give ABYSSAL a document of nine notes and more and DEAD SIGNAL a wide folder in the packaged Windows x64 app, with real keys.

The journey is told in packaged_wide_linux.py. The document and the folder are chosen in Windows'
own choosers with real keys, by packaged_chosen_windows.py, which also says what that does not show.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_windows as chosen
import packaged_wide_expect as wide
import packaged_work_windows as journeys

JOURNEYS = {"wide": (wide, 2, chosen.told, chosen.Chooser, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
