"""The files chosen in fixtures/packaged-several.json, what the profile must hold once they are counted
together, and the report saved about them.

Shared by packaged_several_source_smoke.py, which runs the journey on the source scene, and by
packaged_several_linux.py and packaged_several_windows.py, which run it on the packaged apps.

DEAD SIGNAL gathers three files. gull.txt is left out again, and one approval counts pier.py and
tide.md. After the report is saved, pier.py is written anew with one line more, as a person might
have worked on it. After the restart each file is chosen once more and compared with the report:
tide.md is the text that was reviewed, pier.py is not, and gull.txt was never counted.

The counts and matched lines are packaged_chosen_expect.py's, worked out from the text. Neither the profile nor the
report may hold a line of a file or a path.
"""
import copy
import json
from pathlib import Path

import packaged_chosen_expect as chosen
from packaged_evidence_expect import stamp
from packaged_upgrade import exact
import packaged_work_expect as work

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-several.json").read_text(encoding="utf-8"))
KIND = "dead-signal-report/source-review.json"
CHANGED, SAME, LEFT = "pier.py", "tide.md", "gull.txt"
FILES = {
    CHANGED: "lamps = 3\n# TODO: count the lamps again\nprint(lamps)\nchart = \"http://chart.example\"\n",
    SAME: "# Tide table\n\nHigh at noon. FIXME: which noon? TODO, todo.\n## Low\nMidnight, café time.\n",
    LEFT: "Gulls took the bread.\n",
}
COUNTED = (CHANGED, SAME)  # In the order they were gathered.
NEW = {CHANGED: FILES[CHANGED] + "lamps = 4\n"}  # What a step that "changes" a file writes.
TOTALS = ("line_count", "headings", "todos", "fixmes", "long_lines", "assignment_lines")


def put(folder):
    return chosen.put(folder, FILES)


def remove(folder, step):
    """Change and delete the files this step names."""
    for name in step.get("changes", []):
        (folder / name).write_bytes(NEW[name].encode())
    chosen.remove(folder, step)


def review():
    """What one approval of both files must save, but for its time."""
    files = [{**chosen.counts(FILES[name]), **chosen.checks(FILES[name]), "source_label": name, "source_sha256": chosen.digest(FILES[name])} for name in COUNTED]
    return {"files": files, **{total: sum(counted[total] for counted in files) for total in TOTALS}}


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet).
    `found` is the profile as saved now; only its new time is read, and checked."""
    assert effect == "count" and before is None, f"One count is all this journey saves: {effect}"
    want = copy.deepcopy(work.EMPTY)
    want["dead_signal"] = {**review(), "utc": stamp(found["dead_signal"]["utc"], since)}
    # Python takes 1 for true; the app does not.
    assert found != want or exact(found) == exact(want), "A true or false was saved as a number."
    return want


def report(profile):
    """The whole text of the report this profile must give."""
    return json.dumps({**review(), "utc": profile["dead_signal"]["utc"]}, indent=2, sort_keys=True, ensure_ascii=False)


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    kept, saved = json.dumps(end, ensure_ascii=False), end["dead_signal"]
    words = ["lamps", "chart.example", "Tide table", "noon", "Gulls", "/files", "\\files", LEFT]
    assert not [word for word in words if word in kept], f"The profile kept words of a chosen file, a path, or the file that was left out: {kept}"
    steps = [step for part in ("first", "restart") for step in FIXTURE[part]]
    return {"counted": [row["source_label"] for row in saved["files"]], "lines_counted": int(saved["line_count"]), "todos": int(saved["todos"]),
            "left_out": 1, "same": 1, "changed": 1, "not_reviewed": 1, "reports": 1,
            "chosen": sum(step["key"] == "choose" for step in steps), "cancelled": sum(step["key"] == "cancel" for step in steps)}
