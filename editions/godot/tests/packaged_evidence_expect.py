"""What the profile must hold after each step of fixtures/packaged-evidence.json, and the text of
the citation report saved at its end, worked out here.

Shared by packaged_evidence_source_smoke.py, which runs the journey on the source scene, and by
packaged_evidence_linux.py and packaged_evidence_windows.py, which run it on the packaged apps.
A step names what it saves, if anything; `after` returns the whole profile expected then, not
only the section that changed.

A source of five lines is pasted into ABYSSAL and becomes a note beside one written in the
Archive. DEAD SIGNAL counts it: this file counts the same lines itself, and the report may hold
nothing but numbers and a time, so no word of the source. Three claims are cited: a quote and
an inference from the source, and a quote of the other note. That note is then changed. The
report must keep the first two apart and give the third as unknown, though it was a quote when
it was reviewed. A citation holds the claim, a line number and a hash of the whole source,
hashed again here.
"""
import copy
import hashlib
import json
from pathlib import Path
import re

import packaged_somnia_expect as outpost
from packaged_upgrade import exact
import packaged_work_expect as work

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-evidence.json").read_text(encoding="utf-8"))
KIND = "abyssal-report/citation-report.json"
SOURCE = "ledger"
BODY = "harbor\ntodo\nfixme\nlanterns\ntodo"
OTHER, OLD, NEW = "lamp", "glow", "dimglow"
QUOTED, INFERRED, UNKNOWN = "confirmed_in_source", "inferred", "unknown"
CITED = {"cite": (SOURCE, "lanterns", QUOTED, 4), "infer": (SOURCE, "late", INFERRED, 2), "quote": (OTHER, OLD, QUOTED, 1)}
VERIFICATION = ("Confirmed in source means the exact words appeared on the reviewed line, not that the claim is true. "
                "Inferred means a user interpretation. Changed and missing sources are reported as unknown.")


def revision(note, body):
    return hashlib.sha256(json.dumps(["abyssal-archive-revision-v1", note, body], separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


def stamp(text, since):
    """A time the app saved with a Z, taken as found once it lies in this run."""
    assert isinstance(text, str) and text.endswith("Z"), text
    return outpost.moment(text[:-1], since) + "Z"


def counts(body):
    """What DEAD SIGNAL must count in a text that has no heading, no assignment and no long line."""
    lines = body.split("\n")
    assert not [line for line in lines if len(line) > 100 or line.startswith("#") or "=" in line], body
    places = {"todos": [], "fixmes": [], "headings": [], "long_lines": [], "assignment_lines": []}
    for number, line in enumerate(lines, 1):
        for name, word in (("todos", "todo"), ("fixmes", "fixme")):
            places[name] += [number] * len(re.findall(rf"\b{word}\b", line.lower()))
    return {"line_count": len(lines), **{name: len(found) for name, found in places.items()},
            "lines": {name: sorted(set(found)) for name, found in places.items()}}


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet).
    `found` is the profile as saved now; only its new times are read, and checked."""
    want = copy.deepcopy(work.EMPTY if before is None else before)
    if effect == "note":
        assert before is None, "The note is written before anything else is saved."
        want["notes"] = {OTHER: OLD}
    elif effect == "import":
        assert want["notes"] == {OTHER: OLD}, want["notes"]
        want["notes"][SOURCE] = BODY
    elif effect == "count":
        want["dead_signal"] = {**counts(want["notes"][SOURCE]), "utc": stamp(found["dead_signal"]["utc"], since)}
    elif effect in CITED:
        note, claim, weight, line = CITED[effect]
        body = want["notes"][note]
        assert weight != QUOTED or claim in body.split("\n")[line - 1], (effect, body)
        kept = want["abyssal"] or {"next_id": 1, "rows": []}
        number = int(kept["next_id"])
        assert number == list(CITED).index(effect) + 1, (effect, kept)
        kept["rows"].append({"id": number, "note": note, "claim": claim, "assessment": weight, "line": line,
                             "digest": revision(note, body), "utc": stamp(found["abyssal"]["rows"][-1]["utc"], since)})
        kept["next_id"] = number + 1
        want["abyssal"] = kept
    elif effect == "change":
        assert want["notes"][OTHER] == OLD, want["notes"]
        want["notes"][OTHER] = NEW
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    # Python takes 1 for true; the app does not.
    assert found != want or exact(found) == exact(want), "A true or false was saved as a number."
    return want


def report(profile):
    """The whole text of the citation report this profile must give."""
    claims = {QUOTED: [], INFERRED: [], UNKNOWN: []}
    for row in (profile["abyssal"] or {"rows": []})["rows"]:
        body = profile["notes"].get(row["note"])
        status = "missing" if body is None else "current" if revision(row["note"], body) == row["digest"] else "changed"
        weight = row["assessment"] if status == "current" else UNKNOWN
        claims[weight].append({"id": int(row["id"]), "note": row["note"], "claim": row["claim"], "utc": row["utc"], "status": status,
                               "reviewed_assessment": row["assessment"], "assessment": weight, "source_line": int(row["line"]),
                               "source_revision_sha256": row["digest"]})
    return json.dumps({"version": 2, "verification": VERIFICATION, "claims": claims}, indent=2, sort_keys=True, ensure_ascii=False)


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    assert end["notes"] == {OTHER: NEW, SOURCE: BODY}, end["notes"]
    review, claims = end["dead_signal"], json.loads(report(end))["claims"]
    kept = json.dumps(review)
    assert not [word for word in ("harbor", "lanterns", SOURCE) if word in kept], f"The count kept words of the source: {kept}"
    found = {weight: [(row["claim"], row["status"], row["source_line"]) for row in rows] for weight, rows in claims.items()}
    assert found == {QUOTED: [("lanterns", "current", 4)], INFERRED: [("late", "current", 2)], UNKNOWN: [(OLD, "changed", 1)]}, found
    return {"lines_counted": int(review["line_count"]), "todos": int(review["todos"]), "fixmes": int(review["fixmes"]),
            **{weight: len(rows) for weight, rows in claims.items()}, "reports": 1}
