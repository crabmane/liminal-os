"""The files chosen in fixtures/packaged-full.json, each as large as the app takes, and what the profile must
hold after each step that saves.

Shared by packaged_full_source_smoke.py, which runs the journey on the source scene, and by
packaged_full_linux.py and packaged_full_windows.py, which run it on the packaged apps.

ABYSSAL is given book.txt, 2 MiB to the byte, which is 64 parts of 32 KiB. A word is looked for in what
is held. It stands in the last line of the last part, and that part is saved.

After a restart DEAD SIGNAL is given two folders. shoal is over each limit of one search by one: one folder
more than 512, one file name more than 2,048, and one byte more than the 4 MiB one search reads. The word
stands in four of its files, and only the first of them may be found: the others are the file that no longer
fits, the name past the last one taken and the folder that is not entered. reef is all three limits exactly:
512 folders, 2,048 files and 4 MiB. The word stands in its very last file alone. That file is opened from the
search and counted, so the count that is saved shows from outside that a search at full size came to its end.

Reading and searching must save nothing. The profile may hold no line of a file but the one part, and no path.
"""
import copy
import json
from pathlib import Path
import shutil
import time

import packaged_chosen_expect as chosen
from packaged_evidence_expect import stamp
from packaged_folder_expect import PART, exact, work

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-full.json").read_text(encoding="utf-8"))
LONG, WORD = "book.txt", "beacon"
OVER, WHOLE = "shoal", "reef"
PARTS, FOLDERS, NAMES, READ = 64, 512, 2048, 4194304  # The app's limits; a test holds them to its source.
WIDTH = 64  # Bytes a line, its end among them.


def line(words):
    """One line of exactly so many bytes, its end among them."""
    assert len(words) < WIDTH and words.isascii(), words
    return words.ljust(WIDTH - 1, ".") + "\n"


def page(name, lit=False):
    """A file of 2 KiB, with the word in its last line if it is lit."""
    rows = [line(f"{name}, line {number:02}: calm sea and nothing to tell") for number in range(1, 33)]
    if lit:
        rows[-1] = line(f"{name}, line 32: the {WORD} was lit")
    return "".join(rows)


BOOK = [line(f"Page {number:05} of the harbor book, copied in the long watch") for number in range(1, PARTS * PART // WIDTH + 1)]
BOOK[-1] = line(f"Page {len(BOOK):05}, the last: the {WORD} was lit at dusk")
SHEETS = ("a.md", "b.md", "c.md", "d.md")
DEEP = [""] + [f"c{number:03}/" for number in range(1, FOLDERS + 1)]  # The folder itself, and one subfolder more than a search enters.
LAST = f"{DEEP[FOLDERS - 1]}{SHEETS[-1]}"  # The last file one search reads.


def reef():
    return {f"{WHOLE}/{inside}{name}": page(inside + name, inside + name == LAST) for inside in DEEP[:FOLDERS] for name in SHEETS}


def shoal():
    before = DEEP[FOLDERS - 2] + SHEETS[-1]
    lit = (before, LAST, DEEP[FOLDERS - 1] + "e.md", DEEP[FOLDERS] + SHEETS[0])
    made = {f"{OVER}/{inside}{name}": page(inside + name, inside + name in lit) for inside in DEEP for name in SHEETS}
    made[f"{OVER}/{lit[2]}"] = page(lit[2], True)
    made[f"{OVER}/{SHEETS[0]}"] += "."  # The one byte too many.
    return made


FILES = {LONG: "".join(BOOK), **reef(), **shoal()}


def put(folder):
    """Write the files as they are told above, byte for byte, with the folders they are in."""
    for name, text in FILES.items():
        path = folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text.encode())
    return folder


def remove(folder, step):
    """Delete the files this step names, and every file in the folders it clears. Windows may hold a folder a moment longer."""
    chosen.remove(folder, step)
    for name in step.get("clears", []):
        assert (folder / name).is_dir(), name
        for _ in range(40):
            shutil.rmtree(folder / name, ignore_errors=True)
            if not chosen.left(folder / name):
                break
            time.sleep(0.25)


def note():
    """The title the app gives the last part of the book."""
    return f"Imported {LONG}, part {PARTS} of {PARTS}"


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(work.EMPTY if before is None else before)
    if effect == "last part":
        assert before is None, "The part is the first thing saved."
        want["notes"] = {note(): FILES[LONG][-PART:]}
    elif effect == "count":
        assert list(want["notes"]) == [note()] and not want["dead_signal"], list(want["notes"])
        text = FILES[f"{WHOLE}/{LAST}"]
        want["dead_signal"] = {**chosen.counts(text), **chosen.checks(text), "source_label": LAST, "source_sha256": chosen.digest(text),
                               "utc": stamp(found["dead_signal"]["utc"], since)}
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    # Python takes 1 for true; the app does not.
    assert found != want or exact(found) == exact(want), "A true or false was saved as a number."
    return want


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    assert end["notes"] == {note(): FILES[LONG][-PART:]}, "The note is not the book's last part."
    kept = json.dumps({**end, "notes": list(end["notes"])}, ensure_ascii=False).lower()
    words = [WORD, WHOLE, OVER, "calm", "c510", "/files", "\\files"]
    assert not [word for word in words if word in kept], f"The profile kept words of a file, a name that was only searched, or a path: {kept}"
    steps = [step for part in ("first", "restart") for step in FIXTURE[part]]
    whole = {name: text for name, text in FILES.items() if name.startswith(WHOLE + "/")}
    return {"document_bytes": len(FILES[LONG]), "parts": PARTS, "counted": end["dead_signal"]["source_label"], "folders_searched": len({name.rpartition("/")[0] for name in whole}),
            "files_searched": len(whole), "bytes_searched": sum(map(len, whole.values())),
            "chosen": sum(step["key"] == "choose" for step in steps), "cancelled": sum(step["key"] == "cancel" for step in steps)}
