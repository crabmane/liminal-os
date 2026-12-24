"""What the profile must hold after each step of fixtures/packaged-case.json, worked out here.

Shared by packaged_case_source_smoke.py, which runs the journey on the source scene, and by the
Linux, Windows and macOS runs of the packaged app. A step names what is done in the case, as
`act` with a district and a choice, `end` with an ending, `shelve`, `reopen` or `reset`; `after`
returns the whole profile expected then. Only the case's own part may change: the task board,
the crew and the colony, whose clock is never started here, stay as they are.
"""
import copy
import json
from pathlib import Path

from packaged_work_expect import EMPTY

HERE = Path(__file__).resolve().parent
FIXTURE = json.loads((HERE / "fixtures" / "packaged-case.json").read_text(encoding="utf-8"))
STORY = json.loads((HERE.parent / "data" / "platform13.json").read_text(encoding="utf-8"))
PART = "casebook"
START = {"ticket": "booth", "lead_where": 0, "lead_when": 0, "lead_how": 0, "rode": 0, "ending": None, "shelved": 0}


def step(row, effect):
    """The case after a move that changes it; any other move is an error in the journey."""
    what, _, rest = effect.partition(" ")
    if what == "reset":
        return dict(START)
    if what in ("shelve", "reopen"):
        assert row["shelved"] == (what == "reopen"), effect
        return {**row, "shelved": int(what == "shelve")}
    assert not row["shelved"], effect
    if what == "end":
        assert row["rode"] and rest in STORY["endings"], effect
        return {**row, "ending": rest}
    assert what == "act", effect
    at, _, pick = rest.partition(" ")
    if row["ticket"] != "placed":
        assert (row["ticket"], at) in (("booth", "hypernet"), ("taken", "nexus")), effect
        return {**row, "ticket": "taken" if at == "hypernet" else "placed"}
    open_leads = [lead for lead in STORY["leads"] if row["lead_" + lead["id"]] < len(lead["steps"])]
    if not open_leads:
        assert at == "botanical", effect
        return {**row, "rode": 1}
    for lead in open_leads:
        now = lead["steps"][int(row["lead_" + lead["id"]])]
        if now["at"] == at and (now["answer"] or "") == pick:
            return {**row, "lead_" + lead["id"]: row["lead_" + lead["id"]] + 1}
    raise AssertionError(effect)


def after(effect, before, _found, _since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(EMPTY if before is None else before)
    want[PART] = step(want.get(PART, START), effect)
    return want


def told(end):
    """What the last line says: the case back at its start, and no other part touched."""
    assert end[PART] == START, end[PART]
    assert {key: value for key, value in end.items() if key != PART} == EMPTY, sorted(end)
    return {"leads": len(STORY["leads"]), "endings": len(STORY["endings"])}
