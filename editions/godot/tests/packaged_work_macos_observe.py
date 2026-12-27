"""Positive visual navigation for the Mac work journey only.

Use the real focused-control caption shown to the user and fixed visible
labels on the actual PID's screen, never an app hook or an AX assumption.
No Return or typing is retried. The original positively observed unchanged
initial Nexus alone may get one extra non-saving F6; both captures settle first.
All original journey steps and profile/report assertions remain in force.
"""
import base64
import math
import time
from pathlib import Path
import tempfile

DIRECTORY = "Multiverse World Directory"
BOARD = "Command Mode local scripted recipes"
FORM = "Queue a Workbench task"
HINT = "Keyboard focus: "
NEXUS_PICKER = "01 The Nexus"
NEXUS_HEADING = "Nexus station"
NEXUS_CHECK = "Offline scripted sample check"
OLD_NEXUS_CHECK = "Offline sample check (not AI)"
FORBIDDEN = ("Crew Quarters · Local Identities", "Go to Folder",
             "Command Mode · local recipes (not AI)", OLD_NEXUS_CHECK)
REQUIRED = {
    "directory": (DIRECTORY, HINT+"Traveler"),
    "command": (DIRECTORY, HINT+"Shared Command Mode", "Shared Command Mode"),
    "new-task": (HINT+"Queue a new task", BOARD, "Queue a new task"),
    "title": (HINT+"Task title", FORM, "Queue task"),
    "queue": (HINT+"Queue task", FORM, "dusk", "Queue task"),
    "nexus": (NEXUS_PICKER, NEXUS_HEADING, "Comfort and display", NEXUS_CHECK),
}


def normalized(value):
    return " ".join(value.split()).casefold() if isinstance(value, str) else ""


def evidence(rows, state):
    """Only unique confident fixed labels with real, co-located positions.

    The map caption, picker and panel heading have distinct actual labels.
    The four exact right-pane witnesses must each be unique. A
    modal, a different panel title, a duplicate focus claim, or partial
    observation cannot authorize even the non-saving recovery.
    """
    if not isinstance(rows, list) or len(rows) > 500:
        return False
    def found(value):
        return [r for r in rows if isinstance(r, dict) and (r.get("text") == value if value == "dusk" else normalized(r.get("text")) == normalized(value))]
    def valid(r):
        return (all(type(r.get(k)) in (int, float) and math.isfinite(r[k]) for k in ("confidence", "x", "y"))
                and .65 <= r["confidence"] <= 1 and .05 < r["x"] < .95 and .05 < r["y"] < .95)
    if any(found(v) for v in (*FORBIDDEN, "Cancel", "Open")):
        return False
    hints = [r for r in rows if isinstance(r,dict) and normalized(r.get("text")).startswith(normalized(HINT))]
    if state == "nexus":
        if hints or found(DIRECTORY) or found(BOARD) or found(FORM):
            return False
        required = REQUIRED["nexus"]
    else:
        required = REQUIRED.get(state)
        if required is None or len(hints) != 1:
            return False
        if state in ("directory","command") and (found(BOARD) or found(FORM)):
            return False
        if state == "new-task" and found(FORM):
            return False
        if state in ("title","queue") and found(BOARD):
            return False
    kept = [found(v) for v in required]
    if any(len(group)!=1 or not valid(group[0]) for group in kept):
        return False
    items = [group[0] for group in kept]
    # The known labels appear in the same narrow panel, ordered top to
    # bottom. These are normalized full-resolution screen coordinates.
    if max(r["x"] for r in items)-min(r["x"] for r in items)>.25:
        return False
    if not all(a["y"]>b["y"]+.002 for a,b in zip(items,items[1:])):
        return False
    return items[0]["y"]-items[-1]["y"]<.70


def maximized_geometry(observed):
    """The native helper's 40%-wide, 90%-high actual owner crop must
    cover at least 80% of display width and 65% height in window terms."""
    crop = observed.get("crop") if isinstance(observed,dict) else None
    return (isinstance(crop,dict) and set(crop)=={"left","right","bottom","top"} and
            all(type(v) in (int,float) and math.isfinite(v) and 0<=v<=1 for v in crop.values()) and
            .32 <= crop["right"]-crop["left"] <= .42 and
            .585 <= crop["top"]-crop["bottom"] <= .93)


VETO_NAMES={
    "Crew Quarters · Local Identities": "crew-quarters",
    "Go to Folder": "go-to-folder",
    "Command Mode · local recipes (not AI)": "old-board",
    "Cancel": "modal-cancel", "Open": "modal-open",
    DIRECTORY: "directory", BOARD: "board", FORM: "task-form",
    NEXUS_HEADING: "nexus-heading",
    "Comfort and display": "nexus-comfort",
    NEXUS_CHECK: "nexus-check", OLD_NEXUS_CHECK: "old-nexus-check",
}


def foreign_labels(state):
    forbidden = (*FORBIDDEN, "Cancel", "Open")
    forbidden += {
        "directory": (BOARD, FORM), "command": (BOARD, FORM),
        "new-task": (FORM,), "title": (BOARD,), "queue": (BOARD,),
        "nexus": (DIRECTORY, BOARD, FORM),
    }[state]
    if state != "nexus":
        # The world picker is visible on other routes. Only the unique
        # Nexus panel heading and its controls are foreign witnesses.
        forbidden += (NEXUS_HEADING, "Comfort and display", NEXUS_CHECK)

    return forbidden


def observation_result(observed, state):
    """Require one complete exact OCR pass, never pool partial witnesses.

    The other same-frame pass can veto a duplicate label, conflicting focus,
    modal or different known panel. An original-native-only complete Nexus
    still controls the legacy one-F6 recovery, never a new localized fallback.
    A low-confidence partial label alone is not positive proof.
    """
    if not isinstance(observed, dict) or set(observed) != {"full", "pane", "crop"} or state not in REQUIRED:
        return "shape"
    crop = observed["crop"]
    if (not isinstance(crop,dict) or set(crop)!={"left","right","bottom","top"} or
        not all(type(v) in (int,float) and math.isfinite(v) and 0<=v<=1 for v in crop.values()) or
        not .03 <= crop["right"]-crop["left"] <= .42 or
        not .05 <= crop["top"]-crop["bottom"] <= .93):
        return "crop-geometry"
    groups = [observed["full"], observed["pane"]]
    labels = REQUIRED[state]
    expected_hint = next((v for v in labels if v.startswith(HINT)), None)
    forbidden = foreign_labels(state)

    def matching(rows, label):
        return [r for r in rows if (r["text"] == label if label == "dusk"
                                    else normalized(r["text"]) == normalized(label))]

    for index, rows in enumerate(groups):
        if not isinstance(rows, list) or len(rows) > 500:
            return "rows"
        for row in rows:
            if (not isinstance(row, dict) or not isinstance(row.get("text"), str)
                    or len(row["text"]) > 8192
                    or not all(type(row.get(k)) in (int, float) and math.isfinite(row[k])
                               and 0 <= row[k] <= 1 for k in ("confidence", "x", "y"))):
                return "coordinate"
            # The localized pass only observes this original screen rectangle.
            # Allow the subpixel rounding of the integral crop, not arbitrary
            # coordinates in an unrelated part of the desktop.
            if index == 1 and not (crop["left"] <= row["x"] <= crop["right"] and crop["bottom"] <= row["y"] <= crop["top"]):
                return "pane-coordinate"
        if any(matching(rows, label) for label in forbidden):
            return "foreign-panel"
        if state == "queue" and any(normalized(r["text"]) == "dusk" and r["text"] != "dusk" for r in rows):
            return "title-case"
        hints = [r for r in rows if normalized(r["text"]).startswith(normalized(HINT))]
        if len(hints) > 1 or any(normalized(h["text"]) != normalized(expected_hint) for h in hints):
            return "focus-contradiction"
        if any(len(matching(rows, label)) > 1 for label in labels):
            return "duplicate-witness"
        if state == "nexus" and any(
            not (crop["left"] <= row["x"] <= crop["right"] and crop["bottom"] <= row["y"] <= crop["top"])
            for label in labels for row in matching(rows,label)):
            return "nexus-witness-outside-pane"

    # If both passes identified the same high-confidence witness, it must be
    # co-located in the original screenshot. Never bless a duplicate visible
    # control in a different position as interchangeable evidence.
    for label in labels:
        a,b = [matching(rows, label) for rows in groups]
        if a and b and a[0]["confidence"] >= .65 and b[0]["confidence"] >= .65:
            if abs(a[0]["x"]-b[0]["x"]) > .025 or abs(a[0]["y"]-b[0]["y"]) > .02:
                return "witness-position"
    if state == "nexus":
        return "accepted" if evidence(groups[0], state) else "no-complete-full-nexus"
    return "accepted" if any(evidence(rows, state) for rows in groups) else "no-complete-proof"



def observed_state(observed, state):
    return observation_result(observed,state)=="accepted"

def observation_summary(observed, state):
    """Only fixed expected witness names/counts, never the OCR transcript."""
    if not isinstance(observed,dict) or set(observed)!={"full","pane","crop"} or state not in REQUIRED:
        return "unavailable"
    summary=[]
    for key in ("full","pane"):
        rows=observed[key]
        if not isinstance(rows,list) or len(rows)>500:
            summary.append(key+"=unavailable")
            continue
        labels=[]
        for expected in REQUIRED[state]:
            hits=[r for r in rows if isinstance(r,dict) and
                  (r.get("text")==expected if expected=="dusk" else normalized(r.get("text"))==normalized(expected))]
            good=sum(type(r.get("confidence")) in (int,float) and .65<=r["confidence"]<=1 for r in hits)
            labels.append(f"{expected}:{good}/{len(hits)}")
        # Print only exact matches to already-public fixed veto labels,
        # never raw OCR text; the actual refusal condition is unchanged.
        vetoes=[VETO_NAMES[expected] for expected in foreign_labels(state)
                if any(isinstance(r,dict) and normalized(r.get("text"))==normalized(expected) for r in rows)]
        summary.append(key+"=["+", ".join(labels)+"] veto="+(",".join(vetoes) or "none"))
    return " ".join(summary)+" result="+observation_result(observed,state)


def work_desk(base):
    """Specialize only the normal work desk; all other Mac desks are unchanged."""
    class WorkDesk(base):
        recovered_directory = False
        _ocr_failure = False
        _ocr_picture = None

        def observation(self,state):
            self.alive()
            with tempfile.TemporaryDirectory(prefix="liminal-work-visible-") as tmp:
                picture = Path(tmp)/"work.png"
                self._ocr_failure = True
                self._ocr_picture = None
                self.need(self.desktop.screenshot(self.window,picture),
                          "Could not capture a frontmost work route.")
                rows = self.desktop.work_vision(picture,self.window)
                self.need(self.desktop.front()[0]==self.window and self.process.poll() is None,
                          "Work route changed while observing the screen.")
                # Preserve only the exact disposable screenshot passed to OCR
                # on a refusal. A later recapture could show a different frame.
                if not maximized_geometry(rows) or not observed_state(rows,state):
                    self._ocr_picture = self.desktop.work_picture(picture)
                self.need(maximized_geometry(rows),
                          "Work maximized owner geometry could not be verified. No further action was sent.")
            crop=rows["crop"]
            print("PACKAGED_WORK_MAXIMIZED_CROP "
                  f"width={crop['right']-crop['left']:.3f} height={crop['top']-crop['bottom']:.3f}")
            self._ocr_failure = not observed_state(rows,state)
            return rows

        def picture(self):
            if not self._ocr_failure:
                return super().picture()
            if self._ocr_picture is None:
                print("PACKAGED_WORK_PICTURE work-failed.jpg unavailable")
                return
            print("PACKAGED_WORK_PICTURE_SOURCE exact-ocr-frame")
            encoded=base64.b64encode(self._ocr_picture).decode("ascii")
            for index in range(0,len(encoded),3000):
                print(f"PACKAGED_WORK_PICTURE work-failed.jpg {index//3000:04d} {encoded[index:index+3000]}")

        def settle_guard(self):
            self.alive()
            self.need(self.desktop.front()[0]==self.window and self.process.poll() is None,
                      "Work foreground changed during the post-F6 settling interval.")
            self.need(not self.desktop.held(),"A key remained held during the post-F6 settling interval.")
            self.unchanged()

        def unchanged(self):
            self.need(self.saved()==self.kept,"The profile changed during work route observation.")

        def require_visible(self,state):
            rows=self.observation(state)
            print(f"PACKAGED_WORK_OCR {state}: {observation_summary(rows,state)}")
            self.need(observed_state(rows,state),f"Could not verify actual work route and keyboard focus: {state}. No action was sent.")
            self.unchanged()
            print(f"PACKAGED_WORK_VISIBLE {self.at}: {state}")

        def send(self,step):
            self._ocr_failure = False
            self._ocr_picture = None
            # These Returns and literal typing are each still sent by the
            # ordinary guarded driver exactly once, only after positive
            # observed focus and unchanged saved bytes.
            before = {
                "open Command Mode":"command",
                "open Command Mode again":"command",
                "open the task form":"new-task",
                "type the title":"title",
                "queue the task":"queue",
            }.get(step["name"])
            if before is not None:
                self.require_visible(before)
            super().send(step)
            if step["key"]!="F6":
                return
            # One bounded wait before the first observation, never after
            # a veto. Input and persistence checks remain exact and no key
            # is replayed if a slow/stale or foreign screen is observed.
            self.settle_guard()
            time.sleep(1.5)
            self.settle_guard()
            rows=self.observation("directory")
            print(f"PACKAGED_WORK_OCR directory: {observation_summary(rows,'directory')}")
            if not observed_state(rows,"directory"):
                self.need(not self.recovered_directory and self.starts==1 and
                          self.at=="run 1, step 1, open the World Directory" and
                          step["times"]==1 and observed_state(rows,"nexus"),
                          "Could not verify World Directory after F6; no navigation or action was repeated.")
                self.unchanged()
                self.beside("before non-saving F6 recovery")
                self.recovered_directory=True
                self.told_again("one non-saving F6 after positively observed unchanged initial Nexus")
                # The exact refused directory frame belongs to the first
                # observation. A failure while sending or settling this
                # separately authorized key must not report that old image
                # as the current OCR failure.
                self._ocr_failure = False
                self._ocr_picture = None
                super().send(step)
                self.settle_guard()
                time.sleep(1.5)
                self.settle_guard()
                rows=self.observation("directory")
                print(f"PACKAGED_WORK_OCR directory: {observation_summary(rows,'directory')}")
                self.need(observed_state(rows,"directory"),"The additional non-saving F6 did not show the World Directory; no action was sent.")
            self.unchanged()
            print(f"PACKAGED_WORK_VISIBLE {self.at}: directory")
    return WorkDesk
