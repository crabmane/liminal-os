"""Search a folder for two whole words at a line's end, and by a pattern at its start, in the packaged Linux app with real X11 keys.

Run it as packaged_chosen_linux.py, whose app, portal and steps these are. That the portal is a
stand-in and shows no chooser, and what else is not exercised, is told there.

In the first run two words go into their two boxes, the end of a line is chosen from the list, and the
whole-word button is pressed. In the second run the pattern b?oy*\\* is typed, with Shift held for its
two signs that need it, and the start of a line is chosen. After each search a folder it names is
listed, its file opened and counted. Which files these are, why any other search would count another, and
what may be saved, is packaged_sought_expect.py's. A third run is opened and closed with no key.

What a search says cannot be seen from outside; packaged_sought_source_smoke.py reads it. The keys are
those of a US keyboard, which this X11 server has.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_linux as chosen
import packaged_sought_expect as sought

SIGNS = {"?": "shift+slash", "*": "shift+8", "\\": "backslash"}  # The key of each sign on a US keyboard, as X names it.


def pieces(step):
    """The step as steps the other journeys know: each run of letters typed, each of the three signs a key of its own."""
    if step["key"] != "type":
        return [step]
    assert len(step["text"]) == step["times"], step
    found, run = [], ""
    for letter in step["text"] + "\0":
        if letter not in SIGNS and letter != "\0":
            run += letter
            continue
        if run:
            found.append({"name": step["name"], "key": "type", "times": len(run), "text": run})
        run = ""
        if letter in SIGNS:
            found.append({"name": step["name"], "key": SIGNS[letter], "times": 1})
    return found


class Sought(chosen.Chosen):
    """The chosen rehearsal's steps, held to this journey's rule, with the signs a pattern is typed with."""
    rule, word = sought, "sought"
    after = staticmethod(sought.after)

    def send(self, step):
        for piece in pieces(step):
            super().send(piece)


if __name__ == "__main__":
    chosen.main(Sought, 2)
