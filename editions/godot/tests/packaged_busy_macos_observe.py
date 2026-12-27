"""Fail-closed, read-only route checks for the native Busy hiring fixture.

The real visible keyboard caption and the fixed fixture's page/control text
must agree before navigation, entry, or Hire. This is not an AX substitute,
not a persistence oracle, and never retries an action. Only the initial
non-saving F6 may be repeated once after unchanged exact Nexus proof. The ordinary fixture
continues to verify all saves and refusals. The open lead popup's two
non-saving selection keys are unchanged; its closed, exact selected value
is independently checked before the Hire control can be activated.
"""
import base64
import math
from pathlib import Path
import re
import tempfile
import time

from packaged_work_macos_observe import (
    BOARD, DIRECTORY, FORM, HINT, NEXUS_HEADING, REQUIRED, foreign_labels, maximized_geometry, normalized,
    observation_result, observed_state, InitialDirectoryScope, same_initial_nexus,
)

CREW = "Crew Quarters optional chat"
OLD_CREW = "Crew Quarters · optional model chat"
HR = "07  HR Department"
HIRE = "Hire a sub-agent"
NAME = "Sub-agent name"
LEAD = "Lead agent"
STATES = {
    "crew-select": (DIRECTORY, HINT+"Shared Crew Quarters", "Shared Crew Quarters"),
    "crew-permissions": (DIRECTORY, HINT+"Crew Permissions", CREW, "Crew Permissions"),
    "crew-hr": (DIRECTORY, HINT+"HR Department", CREW, "HR Department"),
    "hr": (HR, HINT+"Other control", HIRE),
    "name": (HR, HINT+NAME, HIRE, NAME),
    "named": (HR, HINT+NAME, HIRE, "wren"),
    "lead": (HR, HINT+LEAD, HIRE, "wren", "Reports to June"),
    "lead-chosen": (HR, HINT+LEAD, HIRE, "wren", "Reports to Kit"),
    "hire": (HR, HINT+"Hire sub-agent", HIRE, "wren", "Reports to Kit", "Hire sub-agent"),
}
# The original exact first-run sequence, not merely a repeated step name.
STEPS = (
    ("open the World Directory", "nexus"),
    ("to Crew Quarters", "directory"),
    ("open Crew Quarters", "crew-select"),
    ("to the HR Department", "crew-permissions"),
    ("open the HR Department", "crew-hr"),
    ("to the name", "hr"),
    ("type the name", "name"),
    ("to the lead's list", "named"),
    ("open the lead's list", "lead"),
    ("one down the lead's list", None),
    ("choose Kit", None),
    ("to the hire button", "lead-chosen"),
    ("hire the sub-agent", "hire"),
)
FOREIGN = (BOARD, FORM, OLD_CREW, "Crew Quarters · Local Identities", "Go to Folder",
           "Open", "Cancel", "Comfort and display", "Offline sample check (not AI)",
           "Offline scripted sample check", NEXUS_HEADING)


def busy_proof(observed, state):
    """At least one complete exact witness set from the same owner frame.

    The other pass may veto; never stitch incomplete passes or accept
    contradictory focus, page, draft name or selected lead. No arbitrary
    screenshot text is logged. The existing Work rule is used for Nexus and
    Directory, including its distinct, stricter complete-Nexus proof.
    """
    if not _busy_observation_data(observed, state) or not maximized_geometry(observed):
        return False
    if state in ("nexus", "directory"):
        if any(normalized(r["text"]) in (normalized(CREW), normalized(OLD_CREW))
               for rows in (observed["full"], observed["pane"]) for r in rows):
            return False
        return observed_state(observed, state)
    if set(observed) != {"crop", "full", "pane"} or state not in STATES:
        return False
    crop, labels = observed["crop"], STATES[state]
    expected_lead=next((value for value in labels if value.startswith("Reports to ")),None)
    forbidden = FOREIGN + ((HR,) if state.startswith("crew") else (DIRECTORY, CREW))
    if state == "crew-select":
        forbidden += (CREW,)
    if "Reports to Kit" in labels:
        forbidden += ("Reports to June",)
    if "Reports to June" in labels:
        forbidden += ("Reports to Kit",)
    groups = (observed["full"], observed["pane"])

    def matches(rows, value):
        return [r for r in rows if (r["text"] == value if value == "wren"
                                    else normalized(r["text"]) == normalized(value))]

    def good(row):
        return .65 <= row["confidence"] <= 1 and .05 < row["x"] < .95 and .05 < row["y"] < .95

    complete = []
    for index, rows in enumerate(groups):
        if not isinstance(rows, list) or len(rows) > 500:
            return False
        for row in rows:
            if (not isinstance(row, dict) or not isinstance(row.get("text"), str)
                    or len(row["text"]) > 8192
                    or not all(type(row.get(k)) in (int,float) and math.isfinite(row[k])
                               and 0 <= row[k] <= 1 for k in ("confidence", "x", "y"))):
                return False
            if index and not (crop["left"] <= row["x"] <= crop["right"] and crop["bottom"] <= row["y"] <= crop["top"]):
                return False
        if any(matches(rows, text) for text in forbidden):
            return False
        if expected_lead and any(normalized(r["text"]).startswith("reports to")
                                 and normalized(r["text"])!=normalized(expected_lead) for r in rows):
            return False
        hints = [r for r in rows if normalized(r["text"]).startswith(normalized(HINT))]
        if len(hints) > 1 or any(normalized(r["text"]) != normalized(labels[1]) for r in hints):
            return False
        if "wren" in labels and any(normalized(r["text"]) == "wren" and r["text"] != "wren" for r in rows):
            return False
        kept = [matches(rows, label) for label in labels]
        if any(len(items) > 1 for items in kept):
            return False
        if all(len(items) == 1 and good(items[0]) for items in kept):
            items = [items[0] for items in kept]
            complete.append(max(r["x"] for r in items)-min(r["x"] for r in items) <= .25
                            and all(a["y"] > b["y"]+.002 for a,b in zip(items,items[1:]))
                            and items[0]["y"]-items[-1]["y"] < .75)
        else:
            complete.append(False)
    for label in labels:
        a,b = (matches(rows,label) for rows in groups)
        if a and b and good(a[0]) and good(b[0]):
            if abs(a[0]["x"]-b[0]["x"]) > .025 or abs(a[0]["y"]-b[0]["y"]) > .02:
                return False
    return any(complete)


# Diagnostic vocabulary only; never print unrecognized OCR text, especially
# another employee name, user document, focus caption or lead description.
_VETO_NAMES = {
    BOARD:"board", FORM:"task-form", DIRECTORY:"directory", CREW:"crew", OLD_CREW:"old-crew",
    HR:"hr", "Crew Quarters · Local Identities":"crew-quarters",
    "Go to Folder":"go-to-folder", "Open":"modal-open", "Cancel":"modal-cancel",
    "Command Mode · local recipes (not AI)":"old-board",
    NEXUS_HEADING:"nexus-heading", "Comfort and display":"nexus-comfort", "Offline sample check (not AI)":"nexus-old-check",
    "Offline scripted sample check":"nexus-scripted-check",
    "Reports to June":"lead-june", "Reports to Kit":"lead-kit",
}


def _busy_observation_data(observed, state):
    # Validate numeric ranges before isfinite converts arbitrary large ints.
    # No malformed native observation may reach proof or diagnostic helpers.
    if (not isinstance(state,str) or state not in (*STATES,"nexus","directory")
            or not isinstance(observed,dict) or set(observed)!={"full","pane","crop"}):
        return False
    crop=observed["crop"]
    def coordinate(value):
        return type(value) in (int,float) and 0<=value<=1 and math.isfinite(value)
    if (not isinstance(crop,dict) or set(crop)!={"left","right","bottom","top"}
            or not all(coordinate(v) for v in crop.values())
            or crop["right"]<=crop["left"] or crop["top"]<=crop["bottom"]):
        return False
    for index,rows in enumerate((observed["full"],observed["pane"])):
        if not isinstance(rows,list) or len(rows)>500:
            return False
        for row in rows:
            if (not isinstance(row,dict) or not isinstance(row.get("text"),str)
                    or len(row["text"])>8192
                    or not all(coordinate(row.get(k)) for k in ("confidence","x","y"))):
                return False
            if index and not (crop["left"]<=row["x"]<=crop["right"] and crop["bottom"]<=row["y"]<=crop["top"]):
                return False
    return True


def busy_observation_summary(observed, state):
    """Bounded categorical same-frame facts, not a second acceptance gate.

    Whole malformed observations produce one fixed unavailable label.
    Confidence/duplicate/geometry counts refer only to exact fixture
    witnesses; unexpected OCR content is never copied into diagnostics.
    """
    if not _busy_observation_data(observed,state):
        return "unavailable"
    crop=observed["crop"]
    groups=(observed["full"],observed["pane"])
    shared=state in ("nexus","directory")
    labels=REQUIRED[state] if shared else STATES[state]
    expected_hint=next((v for v in labels if v.startswith(HINT)),None)
    expected_lead=next((v for v in labels if v.startswith("Reports to ")),None)
    if shared:
        forbidden=foreign_labels(state)+(CREW,OLD_CREW)
    else:
        forbidden=FOREIGN+((HR,) if state.startswith("crew") else (DIRECTORY,CREW))
        if state=="crew-select": forbidden+=(CREW,)
        if expected_lead=="Reports to Kit": forbidden+=("Reports to June",)
        if expected_lead=="Reports to June": forbidden+=("Reports to Kit",)
    witnesses=labels
    def matching(rows,value):
        return [r for r in rows if (r["text"]==value if value=="wren"
                                    else normalized(r["text"])==normalized(value))]
    def good(row):
        return .65<=row["confidence"]<=1 and .05<row["x"]<.95 and .05<row["y"]<.95
    def witness_layout(rows):
        kept=[matching(rows,label) for label in witnesses]
        if any(len(items)!=1 or not good(items[0]) for items in kept): return "incomplete"
        items=[items[0] for items in kept]
        if state=="nexus" and any(not (crop["left"]<=r["x"]<=crop["right"] and crop["bottom"]<=r["y"]<=crop["top"]) for r in items): return "outside-pane"
        if max(r["x"] for r in items)-min(r["x"] for r in items)>.25: return "spread"
        if not all(a["y"]>b["y"]+.002 for a,b in zip(items,items[1:])): return "order"
        if items[0]["y"]-items[-1]["y"] >= (.70 if shared else .75): return "height"
        return "complete"
    facts=[]
    for key,rows in zip(("full","pane"),groups):
        counts=[]
        for label in witnesses:
            hits=matching(rows,label)
            counts.append(f"{label}:{sum(map(good,hits))}/{len(hits)}")
        veto=[_VETO_NAMES.get(v,"known-foreign") for v in dict.fromkeys(forbidden) if matching(rows,v)]
        hints=[r for r in rows if normalized(r["text"]).startswith(normalized(HINT))]
        focus_conflicts=sum(normalized(r["text"])!=normalized(expected_hint) for r in hints)
        lead_conflicts=sum(normalized(r["text"]).startswith("reports to") and normalized(r["text"])!=normalized(expected_lead) for r in rows) if expected_lead else 0
        name_case=sum(normalized(r["text"])=="wren" and r["text"]!="wren" for r in rows) if "wren" in labels else 0
        facts.append(f"{key}=[{', '.join(counts)}] layout={witness_layout(rows)} "
                     f"veto={','.join(veto) or 'none'} focus={len(hints)}/{focus_conflicts} "
                     f"lead-conflicts={lead_conflicts} name-case={name_case}")
    width=crop["right"]-crop["left"]
    height=crop["top"]-crop["bottom"]
    positioned=(lambda r:r["confidence"]>=.65) if shared else good
    misplaced=sum(bool(a and b and positioned(a[0]) and positioned(b[0]) and
                      (abs(a[0]["x"]-b[0]["x"])>.025 or abs(a[0]["y"]-b[0]["y"])>.02))
                  for a,b in ((matching(groups[0],label),matching(groups[1],label)) for label in labels))
    result=("maximized-geometry" if not maximized_geometry(observed)
            else "foreign-panel" if shared and any(matching(rows,label) for rows in groups for label in (CREW,OLD_CREW))
            else observation_result(observed,state) if shared
            else "accepted" if busy_proof(observed,state) else "refused")
    return (f"geometry={'pass' if maximized_geometry(observed) else 'refused'} "
            f"width={width:.3f} height={height:.3f} "
            + " ".join(facts) + f" witness-position-conflicts={misplaced} result={result}")


def busy_desk(base):
    class BusyDesk(base):
        _busy_refused = False
        _busy_picture = None

        def _busy_guard(self):
            self.alive()
            self.need(self.desktop.front()[0] == self.window and self.process.poll() is None,
                      "Busy route foreground changed before observation.")
            self.need(not self.desktop.held(), "A key remained held before Busy route observation.")
            self.need(self.saved() == self.kept, "The profile changed before Busy route observation.")

        def _busy_observe(self, state, scope=None, allow_unchanged_nexus=False):
            guard=scope.check if scope else self._busy_guard
            guard()
            time.sleep(1.5)  # One bounded pre-observation draw interval, never a retry.
            guard()
            self._busy_refused = True
            self._busy_picture = None
            with tempfile.TemporaryDirectory(prefix="liminal-busy-visible-") as tmp:
                frame = Path(tmp)/"busy.png"
                self.need(self.desktop.screenshot(self.window, frame), "Could not capture the frontmost Busy route.")
                observed = self.desktop.work_vision(frame, self.window)
                guard()
                accepted = busy_proof(observed, state)
                if not accepted:
                    self._busy_picture = self.desktop.work_picture(frame)
                print(f"PACKAGED_BUSY_OBSERVATION {state}: " + ("accepted" if accepted else "refused"))
                print(f"PACKAGED_BUSY_EVIDENCE {state}: {busy_observation_summary(observed, state)}")
                if not accepted and allow_unchanged_nexus:
                    return observed
                self.need(accepted, f"Could not verify actual Busy route and focus: {state}. No action was sent.")
            self._busy_refused = False
            return observed

        def send(self, step):
            self._busy_refused = False
            self._busy_picture = None
            if self.starts == 1:
                match = re.fullmatch(r"run 1, step ([1-9][0-9]*), (.+)", self.at)
                self.need(match is not None, "Busy fixture step identity is unavailable.")
                number = int(match[1])
                if number <= len(STEPS):
                    expected, state = STEPS[number-1]
                    self.need(step["name"] == expected == match[2], "Busy fixture step identity changed.")
                    if number==1:
                        scope=InitialDirectoryScope(self,step,(1,))
                        pre=self._busy_observe("nexus",scope)
                        super().send(step)
                        scope.sent()
                        rows=self._busy_observe("directory",scope,allow_unchanged_nexus=True)
                        if not busy_proof(rows,"directory"):
                            self.need(busy_proof(rows,"nexus") and same_initial_nexus(pre,rows),
                                      "Could not verify World Directory after F6; no navigation or action was repeated.")
                            scope.check()
                            self.beside("before non-saving F6 recovery")
                            scope.check()
                            self.told_again("one non-saving F6 after positively observed unchanged initial Nexus")
                            self._busy_refused=False
                            self._busy_picture=None
                            super().send(step)
                            scope.sent()
                            self._busy_observe("directory",scope)
                        return
                    if state is not None:
                        self._busy_observe(state)
            super().send(step)

        def picture(self):
            if not self._busy_refused:
                return super().picture()
            if self._busy_picture is None:
                print("PACKAGED_WORK_PICTURE busy-failed.jpg unavailable")
                return
            print("PACKAGED_WORK_PICTURE_SOURCE exact-ocr-frame")
            data = base64.b64encode(self._busy_picture).decode("ascii")
            for i in range(0, len(data), 3000):
                print(f"PACKAGED_WORK_PICTURE busy-failed.jpg {i//3000:04d} {data[i:i+3000]}")
    return BusyDesk
