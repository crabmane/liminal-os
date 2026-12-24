"""What the profile must hold after each step of fixtures/packaged-pasted.json, worked out here.

Shared by packaged_pasted_source_smoke.py, which runs the journey on the source scene, and by
packaged_pasted_linux.py and packaged_pasted_windows.py, which run it on the packaged apps.

The text is copied in another program before the app is started. It has an empty line, a line that
begins with a tab, and letters of seven scripts, an emoji among them. The note must hold it to the
letter, with one kind of line end, whatever the system's clipboard puts there. DEAD SIGNAL's count
of it is counted a second time here, by packaged_evidence_expect.py.
"""
import copy
import json
from pathlib import Path

from packaged_evidence_expect import counts, stamp
from packaged_upgrade import exact
import packaged_work_expect as work

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-pasted.json").read_text(encoding="utf-8"))
NOTE, BODY = "harbor", FIXTURE["pasted"]
SAVES = 2


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(work.EMPTY if before is None else before)
    if effect == "import":
        assert before is None, "The text is pasted before anything else is saved."
        want["notes"] = {NOTE: BODY}
    elif effect == "count":
        assert want["notes"] == {NOTE: BODY}, want["notes"]
        want["dead_signal"] = {**counts(BODY), "utc": stamp(found["dead_signal"]["utc"], since)}
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    # Python takes 1 for true; the app does not.
    assert found != want or exact(found) == exact(want), "A true or false was saved as a number."
    return want


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    assert end["notes"] == {NOTE: BODY}, end["notes"]
    review = end["dead_signal"]
    assert BODY.split("\n")[0] not in json.dumps(review, ensure_ascii=False), f"The count kept words of the text: {review}"
    return {"characters": len(BODY), "lines_counted": int(review["line_count"]), "todos": int(review["todos"])}
