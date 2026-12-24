"""What the profile must hold after each step of fixtures/packaged-work.json, worked out here.

Shared by packaged_work_source_smoke.py, which runs the journey on the source scene, and
packaged_work_linux.py, which runs it on the packaged app. A step names what it saves, if
anything; `after` returns the whole profile expected then, not only the section that changed.
Times cannot be known beforehand: each must lie between the moments the caller gives, and is
then taken as found. The task's approval and the handoff's revision are hashed again here
from what they cover. The outpost's days come from somnia_life_smoke.py's own arithmetic.
"""
import calendar
import copy
import hashlib
import json
from pathlib import Path
import re
import time

import somnia_life_smoke as outpost

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-work.json").read_text(encoding="utf-8"))
PROFILE = "colony-v1.json"
TITLE = "dusk"
SEED = "somnia"
REPORT = "afterhours-report/operations-report.json"  # The start of the folder's name, and the file in it.
EMPTY = {"version": 1, "lighting": "Local", "reading_size": 100,
         **dict.fromkeys(("reduce_motion", "low_effects", "strong_focus"), False),
         **{section: {} for section in (
             "notes", "bays", "receipt", "workbench", "crew_chat", "multiverse", "agent_defaults", "worker_handoff",
             "model_usage", "agent_policy", "crew_memory", "afterhours", "dead_signal", "poolnet", "poolnet_desk",
             "poolnet_audio", "world_packages", "world_layouts", "rail_desks", "abyssal", "crossroads", "somnia",
             "custom_crew", "colony_sim", "wing_nooks", "somnia_life")}}


def digest(value):
    # As the app writes it: no spaces, keys in order.
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


def outpost_rooms():
    others = [kind for kind in outpost.LINES if kind not in ("housing", "commons")]
    return ["housing", "commons"] + sorted(others, key=lambda kind: digest(["somnia-v1", "choose", SEED, kind]) + kind)[:4]


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet).
    `found` is the profile as saved now; only its new times are read, and checked."""
    want = copy.deepcopy(EMPTY if before is None else before)

    def moment(text):
        assert re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d", text), text
        assert int(since) <= calendar.timegm(time.strptime(text, "%Y-%m-%dT%H:%M:%S")) <= time.time(), text
        return text

    if effect == "queue":
        want["workbench"] = {"next": 2, "paused": False,
                             "events": [{"action": "queued", "id": 1, "time": moment(found["workbench"]["events"][0]["time"])}],
                             "tasks": [{"id": 1, "title": TITLE, "crew": "June", "recipe": "fixture", "note": "", "after": 0,
                                        "memory_ref": {}, "state": "queued", "result": {}}]}
    elif effect == "run":
        broken, fixed = "[Opening guide](docs/missing.md)", "[Opening guide](docs/opening.md)"
        board = want["workbench"]
        board["events"].append({"action": "completed", "id": 1, "time": moment(found["workbench"]["events"][1]["time"])})
        board["tasks"][0].update(state="done", result={
            "kind": "Scoped offline fixture (not AI)", "original": broken, "original_passed": False, "draft": fixed, "draft_passed": True,
            "approval": digest([{"README.md": broken, "docs/opening.md": "# Opening guide"}, broken, fixed]),
            "at": moment(found["workbench"]["tasks"][0]["result"]["at"])})
    elif effect == "link":
        want["afterhours"] = {"assignments": {}, "briefs": {}, "handoffs": {}, "links": [1]}
    elif effect == "hand over":
        task = want["workbench"]["tasks"][0]
        want["afterhours"]["handoffs"]["1"] = {
            "title": TITLE, "source": "research", "destination": "engineering", "state": "pending", "received_utc": "",
            "revision": digest([1, TITLE, "fixture", "June", task["result"]])}
    elif effect == "receive":
        want["afterhours"]["handoffs"]["1"].update(
            state="received", received_utc=moment(found["afterhours"]["handoffs"]["1"]["received_utc"]))
    else:
        gathered = effect.removeprefix("day of ")
        assert gathered in outpost.SUPPLIES, effect
        want["somnia_life"] = outpost.after(want["somnia_life"] or outpost.fresh(SEED), gathered, outpost_rooms())
    return want


def report():
    """The whole text of the operations report once Engineering has acknowledged June's task."""
    model = {"completed": 0, "with_usage": 0, "without_usage": 0, "providers": {}}
    states = dict.fromkeys(("queued", "running", "done", "failed", "cancelled"), 0)
    moves = dict.fromkeys(("sent", "received", "waiting_for_receipt", "waiting_source_changed"), 0)
    departments = {name: {"linked_work": dict(states), "handoffs": dict(moves), "completed_model_tasks": model}
                   for name in ("creative", "engineering", "operations", "research")}
    departments["research"]["linked_work"]["done"] = departments["research"]["handoffs"]["sent"] = 1
    departments["engineering"]["handoffs"]["received"] = 1
    return json.dumps({
        "version": 1, "scope": "whole local profile", "departments": departments, "completed_model_tasks_not_linked": model,
        "expenses": "unavailable: this app sees token counts, not prices or bills",
        "provider_requests": {"utc_dates": [], "providers": {}, "coverage": (
            "At most the last seven recorded UTC dates, chats and failed requests included. "
            "Task figures have no date limit, so do not subtract one from the other.")},
    }, indent=2, sort_keys=True)


def differences(want, found):
    keys = sorted(set(want) | set(found))
    return {key: {"expected": want.get(key), "found": found.get(key)} for key in keys if want.get(key) != found.get(key) or (key in want) != (key in found)}


def beside(home, root="godot"):
    """Every file and every empty folder under the run's one data, config and cache folder, but the
    profile, its lease, and what the engine and the graphics driver keep for themselves. The
    engine names its own folder godot on Linux and Godot on Windows; the caller says which."""
    folder = (root, "app_userdata", "LIMINAL OS Godot")
    own = {PROFILE, PROFILE + ".writer", "logs", "shader_cache"}
    left = {}
    for path in sorted(home.rglob("*")):
        parts = path.relative_to(home).parts
        if parts[0].startswith("mesa_shader_cache") or parts == folder or (parts[:3] == folder and parts[3] in own):
            continue
        if path.is_file():
            left["/".join(parts)] = path.read_bytes().decode("utf-8", errors="replace")
        elif not any(path.iterdir()):
            left["/".join(parts) + "/"] = ""
    return left


def check_beside(home, reported, when, root="godot", want=None, kind=REPORT):
    """`want` is the text the one saved report must have; without it, that of this file's own journey.
    Another screen's report is named by its `kind`, as REPORT names this one."""
    files = beside(home, root)
    if not reported:
        assert not files, f"{when}: files beside the profile: {sorted(files)}"
        return
    folder, name = kind.split("/")
    assert len(files) == 1 and re.fullmatch(re.escape(f"{root}/app_userdata/LIMINAL OS Godot/{folder}-") + "[0-9a-f]{24}" + re.escape("/" + name), *files), \
        f"{when}: not one saved report beside the profile: {sorted(files)}"
    text, = files.values()
    assert text == (want or report()), f"{when}: the saved report is not the expected one: {text}"
