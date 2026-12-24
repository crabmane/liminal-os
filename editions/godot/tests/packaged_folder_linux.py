"""Give DEAD SIGNAL a folder and ABYSSAL a long document in the packaged Linux app, with real X11 keys.

Run it as packaged_chosen_linux.py, whose app, portal and steps these are. That the portal is a
stand-in and shows no chooser, and what else is not exercised, is told there. For the folder the
app must have asked for one folder, not for a file.

In the first run one choice is cancelled. Then the folder harbor is chosen and listed with the
folder below it, one listed file is read on a second yes and counted, two words are looked for in
every listed file and the lines are shown, and a file that was deleted after it was listed is
opened. In the second run a document of more than 32 KiB is refused as one note, read once in two
parts and deleted, both parts are saved as notes, and a line is found in one of them. A third run
is opened and closed with no key. Only the count and the two notes may change the saved profile.
What a listing or a search says cannot be seen from outside; packaged_folder_source_smoke.py reads it.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_linux as chosen
import packaged_folder_expect as folder


class Folder(chosen.Chosen):
    """The chosen rehearsal's steps, held to this journey's rule."""
    rule, word = folder, "folder"
    after = staticmethod(folder.after)


if __name__ == "__main__":
    chosen.main(Folder, 3)
