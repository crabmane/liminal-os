"""Give ABYSSAL a document of nine notes and more and DEAD SIGNAL a wide folder in the packaged Linux app, with real X11 keys.

Run it as packaged_chosen_linux.py, whose app, portal and steps these are. That the portal is a
stand-in and shows no chooser, and what else is not exercised, is told there. For the folder the
app must have asked for one folder, not for a file.

In the first run a document of some 317,000 bytes is read once in parts and deleted, a word is looked
for in what is held, and two of the parts are saved as notes. In the second run a folder with 26
subfolders and 92 files is searched for a word, the found lines are shown, then every found line of
one file, and once the files are deleted the same search is asked for again. A third run is opened
and closed with no key. Only the two notes may change the saved profile.
What a search says cannot be seen from outside; packaged_wide_source_smoke.py reads it.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_linux as chosen
import packaged_wide_expect as wide


class Wide(chosen.Chosen):
    """The chosen rehearsal's steps, held to this journey's rule."""
    rule, word = wide, "wide"
    after = staticmethod(wide.after)


if __name__ == "__main__":
    chosen.main(Wide, 2)
