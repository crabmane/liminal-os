"""Give ABYSSAL the longest document it reads and DEAD SIGNAL the widest folder it searches in the packaged Linux app, with real X11 keys.

Run it as packaged_chosen_linux.py, whose app, portal and steps these are. That the portal is a
stand-in and shows no chooser, and what else is not exercised, is told there.

In the first run a document of 2 MiB is read once in 64 parts and deleted, a word is found in its last
line, and that part is saved. In the second run a folder that is over each limit of one search by one
is searched, then one that is all of them exactly, 512 folders, 2,048 files and 4 MiB. The word's one
file there, the last that is read, is opened from the search and counted. A third run is opened and
closed with no key. Which files these are, and what may be saved, is packaged_full_expect.py's.

What a search says cannot be seen from outside; packaged_full_source_smoke.py reads it. After a step that
reads that much the run waits the seconds the step names before its next key, and does not say how
long the app took.
"""
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_linux as chosen
import packaged_full_expect as full


class Full(chosen.Chosen):
    """The chosen rehearsal's steps, held to this journey's rule, with time for the large ones."""
    rule, word = full, "full"
    after = staticmethod(full.after)

    def send(self, step):
        super().send(step)
        time.sleep(step.get("works", 0))


if __name__ == "__main__":
    chosen.main(Full, 2)
