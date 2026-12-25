"""The two folders searched in fixtures/packaged-sought.json, each made so that only the search as asked leads
to the one file that is counted.

Shared by packaged_sought_source_smoke.py, which runs the journey on the source scene, and by
packaged_sought_linux.py and packaged_sought_windows.py, which run it on the packaged apps.

A search saves nothing, and what it says cannot be read from outside a packaged app. So a button it leads to is
pressed, the one for a folder with a found line, and the file in there is counted. Each other folder fails the
search in one way alone. Were that part of the search lost, its folder would be found too, or a right one would be
missing, and the same button would lead to another file or to none.

haven is searched for either of two whole words at the end of a line, and the second folder found is taken, the
one that needs the first word: with only one of the words there is no second. After a restart strand is searched
by a pattern at the start of a line, and the first folder found is taken: a ? for one character, a * for any run,
and a \\ that makes the last * itself.
"""
import copy
import json
from pathlib import Path

import packaged_chosen_expect as chosen
from packaged_evidence_expect import stamp
from packaged_folder_expect import exact, work

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-sought.json").read_text(encoding="utf-8"))
WORDS, PATTERN = ("ebb", "flood"), "b?oy*\\*"
NAME = "log.md"
LIT = {
    "haven/berth1": "Grey sails in a grey webb",  # The first word, but inside a longer one.
    "haven/berth2": "The ebb was late, and the flood was later.",  # Both, but not at the end.
    "haven/berth3": "Nobody saw the Flood",  # The second word.
    "haven/berth4": "Four hours of ebb",  # The first word.
    "haven/berth5": "Ebb first, and mud after",  # The first word, but at the start.
    "strand/pier1": "Two hands to a buoy, one *",  # At the start of no line.
    "strand/pier2": "Buoy and bell, no star",  # No star of its own.
    "strand/pier3": "Boy on watch *",  # No character where the ? is.
    "strand/pier4": "Beeoy, says the bell *",  # Two characters there.
    "strand/pier5": "Buoy seven is lit * and holds",
    "strand/pier6": "b?oy*\\* is how it was asked for",  # The pattern as typed.
}
COUNTED = {"either word": "haven/berth4", "pattern": "strand/pier5"}


def text(folder):
    """The one file of this folder. No two have as many lines, so no two are counted alike."""
    number = list(LIT).index(folder) + 1
    return "# Harbor log\n" + "Calm sea.\n" * number + LIT[folder] + "\nNothing more.\n"


FILES = {f"{folder}/{NAME}": text(folder) for folder in LIT}


def put(folder):
    """Write the files as they are told above, byte for byte, with the folders they are in."""
    for name, words in FILES.items():
        path = folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(words.encode())
    return folder


remove = chosen.remove


def label(effect):
    """What the app calls the counted file: its place below the chosen folder."""
    return f"{COUNTED[effect].partition('/')[2]}/{NAME}"


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    if effect not in COUNTED:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    want = copy.deepcopy(work.EMPTY if before is None else before)
    first = effect == "either word"
    assert (before is None) == first and (first or want["dead_signal"]["source_label"] == label("either word")), "The two counts come in their order."
    words = text(COUNTED[effect])
    want["dead_signal"] = {**chosen.counts(words), **chosen.checks(words), "source_label": label(effect), "source_sha256": chosen.digest(words),
                           "utc": stamp(found["dead_signal"]["utc"], since)}
    # Python takes 1 for true; the app does not.
    assert found != want or exact(found) == exact(want), "A true or false was saved as a number."
    return want


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    assert end["dead_signal"]["source_label"] == label("pattern"), end["dead_signal"]["source_label"]
    kept = json.dumps(end, ensure_ascii=False).lower()
    words = [*WORDS, "buoy", "b?oy", "calm sea", "harbor log", "haven", "strand", "berth", "/files", "\\files"]
    assert not [word for word in words if word in kept], f"The profile kept words of a file, what was looked for, or a path: {kept}"
    steps = [step for part in ("first", "restart") for step in FIXTURE[part]]
    return {"files_searched": len(FILES), "counted": end["dead_signal"]["source_label"],
            "chosen": sum(step["key"] == "choose" for step in steps), "cancelled": sum(step["key"] == "cancel" for step in steps)}
