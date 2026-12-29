"""Carry the key journeys through the packaged macOS app with real keys.

The first argument is the packaged app's own executable, inside its .app folder. Any further
arguments name the journeys to run: work, somnia, afterhours, crew, staff, poolnet, ride,
traveler, handoff, busy, silent, evidence, chosen, several, folder, wide, full, sought, brought, rooms, story, lab, factions, case,
guides, nights, flows, life, wings, teams, costs;
with none named, all of them run, each on a home folder of its own, and one that fails does not keep the rest from
running. Run only on a disposable macOS desktop whose clock is set to UTC, with
LIMINAL_DISPOSABLE_DESKTOP=1: the keys are real, and macOS gives them to whichever app is in
front. The app is started as shipped, in a window; nothing names a script.

The keys are those of the fixtures the Linux and Windows runs press, and the rules are theirs:
after every step the whole saved profile must be what the journey's own rule works out, and a
step that saves nothing must leave the file byte for byte. What each journey does, holds and
does not show is told in packaged_work_windows.py and in the journey's own Linux file. The
steps are taken by the Windows desks; this file gives them a Mac to work on.

A key is pressed by System Events through osascript, as in packaged_keys_macos.py, and named
here by its place on the keyboard, so the desktop must have the US layout. The presses of a
step go out in one script, which checks before each of them that the app is the frontmost
process. Shift, Control, Option and Command must all be up before a step, and the app must
still be in front after it. The End key moves to the end of a document on a Mac, so where a
fixture says End the end of the line is asked for as a Mac asks for it, with Command and the
right arrow. The app is asked to quit with Command+Q.

macOS can lose a press that System Events has sent. A press in a journey's step that is lost shows in what the
step must have saved. The two that end something, a chooser's last key and Command+Q, get one more
where the chooser is still open or the app still running a while later, and each such press is printed
as a PACKAGED_JOURNEY_PRESSED_AGAIN line. One that is not answered the second time fails the journey,
and an app has no longer to quit than on the other desktops, counted from the first press.

macOS can refuse to name one started app's windows for as long as that app runs, and answer for the next. Where
the windows must be named, for a chooser or because nothing has named one yet in this run, such an app is
quit as at the end of a run, with nothing pressed in it, and started once more; that is printed as a
PACKAGED_JOURNEY_STARTED_AGAIN line. Its window must be on the screen and its lease held, or the run stops. One
that is refused again stops it too.

The app is given a home folder of its own. Its data must stay in Library/Application Support
there, with nothing beside the profile but a report the journey saved; no profile and no
report may be anywhere else in that home. What macOS itself puts there is not looked at.

The ones that go first choose files and folders in the Mac's own chooser, by its Go to the Folder box:
Command, Shift and G, the path, Return, and Return again. That a chooser is open is known by the
app having another window or sheet than before it was asked for one.

A hosted Mac now and then loses a key or a paste, each time somewhere else. A journey that fails is therefore
carried once more, from an empty home folder, and only one that fails both times fails the run. That is not done
for what no lost key can cause: an app that ended, left an exit code, logged an error, changed the profile as it
started, saved what cannot be read or put a file elsewhere. Nor is it done for more than three journeys of a run.
Both tries are in the log, with a PACKAGED_JOURNEY_SECOND_TRY line between them, and the run carries a warning
that names every journey that passed only the second time.

No screen reader, pointer, live model, installer, signature or Gatekeeper prompt is exercised,
and nobody watches. Godot keyboard focus cannot be read from outside the app; the *_source_smoke.py files
check it on the source scene. The long-file native chooser additionally observes native sheet/field state,
exact copied path where needed and a conservative full-resolution visual fallback. No accessibility setting
is changed. Missing or ambiguous native evidence fails the journey.

When a step fails, the last steps' keys are printed as PACKAGED_WORK_SENT lines and one small
picture of the screen as base64 lines marked PACKAGED_WORK_PICTURE. With LIMINAL_KEYS_SHOTS
naming a folder, a picture is kept there after each saving step.
"""
import base64
import contextlib
import json
import os
from pathlib import Path
import re
import math
import uuid
import subprocess
import stat
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_stand_in import StandIn
import packaged_brought_windows as brought
import packaged_busy_windows as busy
import packaged_chosen_windows as chosen
import packaged_clock_windows as clock
import packaged_evidence_windows as evidence
import packaged_case_windows as case
import packaged_factions_windows as factions
import packaged_flows_windows as flows
import packaged_life_windows as life
import packaged_wide_windows as wide
import packaged_full_windows as full
import packaged_wings_windows as wings
import packaged_folder_windows as folder
import packaged_guides_windows as guides
import packaged_handoff_windows as handoff
import packaged_keys_macos as base
import packaged_lab_windows as lab
import packaged_nights_windows as nights
import packaged_rooms_windows as rooms
import packaged_several_windows as several
import packaged_silent_expect as silence
import packaged_silent_windows as silent
import packaged_sought_windows as sought
import packaged_story_windows as story
import packaged_teams_windows as teams
import packaged_costs_windows as costs
import packaged_pasted_windows as pasted
import packaged_clipboard as clipboard
from paste_elsewhere import ended
import packaged_traveler_windows as traveler
import packaged_work_windows as journeys
from packaged_work_macos_observe import work_desk
from packaged_busy_macos_observe import busy_desk

# The Windows desks name a key by its Windows virtual key. Each is one place on a Mac's US keyboard.
PLACES = {**{ord(letter): place for letter, place in zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ", (
              0, 11, 8, 2, 14, 3, 5, 4, 34, 38, 40, 37, 46, 45, 31, 35, 12, 15, 1, 17, 32, 9, 13, 7, 16, 6))},
          **{ord(digit): place for digit, place in zip("0123456789", (29, 18, 19, 20, 21, 23, 22, 26, 28, 25))},
          0x75: 97, 0x09: 48, 0x0D: 36, 0x1B: 53, 0x20: 49,  # F6, Tab, Return, Escape and the space bar.
          0x25: 123, 0x27: 124, 0x28: 125, 0x26: 126, 0x2E: 117,  # Left, right, down, up and the forward Delete.
          0xBC: 43, 0xBD: 27, 0xBE: 47,  # Comma, minus and full stop, beside the letters.
          0xBF: 44, 0xDC: 42}  # The slash, which Shift makes a question mark, and the backslash.
HOLDS = {0x10: "shift down", 0x11: "control down"}
END, LINE_END = 0x23, "key code 124 using {command down}"
PASTE = "key code 9 using {command down}"
GO_TO = "key code 5 using {command down, shift down}"  # The chooser's Go to the Folder.
SELECT_ALL = "key code 0 using {command down}"
COPY = "key code 8 using {command down}"
INTERRUPTIONS = 3  # How often in one journey something of the desktop's own may take the keyboard after a press.
ANSWER = 10  # How long one question for a starting app's windows is waited for, in seconds, before it is asked again.
REFUSED = "assistive access"  # In what System Events says when macOS lets it know nothing of an app's windows.
# The same question about an app that always runs: its answer tells whether macOS refuses it for every app or for one.
OTHER = 'tell application "System Events" to get name of every window of process "Finder"'
ROOM = 200  # Points a side; the app's own window is larger, and a notice of the system's may not be.
SECOND_TRIES = 3  # The most journeys of one run that are carried once more after they failed.
# In what a failed journey says where the app was at fault whatever keys arrived. An exit code is looked for beside these.
APP_FAULTS = ("The app ended by itself.", "Starting the app changed the saved profile.", "files are outside its data folder",
              "files are in the folder for caches", "DecodeError: ", "the app reported errors: ", "ERROR:")
AT_ONCE = 40  # The most presses one script sends, so that it ends well before osascript is given up on.


def command(events):
    """One press, given as the Windows desks give it, as the System Events command that presses it."""
    *held, key = [code for code, released in events if not released]
    if key == END and not held:
        return LINE_END
    if events == rooms.PASTE:
        return PASTE
    if key not in PLACES or any(code not in HOLDS for code in held):
        raise ValueError(f"The macOS rehearsal has no key for {events!r}.")
    return f"key code {PLACES[key]}" + (" using {" + ", ".join(HOLDS[code] for code in held) + "}" if held else "")


def script(pid, commands, gap):
    """AppleScript lines that press these keys, each only while this process is frontmost, and return who is in front at the end."""
    front = "unix id of first process whose frontmost is true"
    lines = ['tell application "System Events"']
    for number, line in enumerate(commands):
        lines += [f'if ({front}) is not {int(pid)} then error "{base.NOT_FRONT} {number}"', line, f"delay {gap}"]
    return [*lines, f"return {front}", "end tell"]


def refusal(system, switch, arguments, offset, table):
    """Why this run may not start, or None."""
    words = arguments[1:]
    if base.refusal(system, switch, arguments[:1]) or any(word not in table for word in words) or len(set(words)) != len(words):
        return ("Run on a disposable macOS desktop: set LIMINAL_DISPOSABLE_DESKTOP=1, give the packaged app's executable, "
                "and after it any of: " + " ".join(table) + ".")
    if offset:
        return ("Set the disposable desktop's clock to UTC. The app writes some of its times as the desktop's local time, "
                "and the expected profile reads them as UTC.")
    return None


def shows_the_app(windows):
    """Whether one of these is the app's own window: of a size to work in, and under its title where macOS tells the title."""
    return any(width >= ROOM and height >= ROOM and (name is None or base.TITLE in name) for name, width, height in windows)


def visible_text(rows, value):
    """Exact, confident OCR token with a bounded, actual screen position."""
    if not isinstance(rows, list):
        return []
    return [r for r in rows if isinstance(r, dict) and isinstance(r.get("text"), str)
            and r["text"].strip().casefold() == value.casefold()
            and all(type(r.get(k)) in (int, float) and math.isfinite(r[k]) and 0 <= r[k] <= 1
                    for k in ("confidence", "x", "y"))
            and r["confidence"] >= 0.65]


def go_to_visible(rows):
    return any(0.25 < r["x"] < 0.75 and 0.25 < r["y"] < 0.75
               for r in visible_text(rows, "Go to Folder"))


def readiness_summary(rows):
    """Diagnostic only: fixed categories from the already observed OCR rows.

    Never accept input, inspect another frame, or emit a token/coordinate.
    Unknown shapes or malformed unrelated rows are unavailable. Exact weak
    or invalid witnesses take precedence over competing exact witnesses.
    """
    if type(rows) is not list or len(rows) > 500:
        return "unavailable"
    if not rows:
        return "empty"
    centered = outside = weak = False

    def unit(value):
        # Check range before isfinite (an enormous int cannot overflow it).
        return type(value) in (int, float) and 0 <= value <= 1 and math.isfinite(value)

    for row in rows:
        if (type(row) is not dict or len(row) > 5 or
                any(type(key) is not str or key not in ("text", "confidence", "x", "y", "luminance") for key in row)):
            return "unavailable"
        text = row.get("text")
        if type(text) is not str or len(text) > 4096:
            return "unavailable"
        exact = text.strip().casefold() == "go to folder"
        valid = (all(unit(row.get(k)) for k in ("confidence", "x", "y")) and
                 ("luminance" not in row or unit(row["luminance"])))
        if not valid:
            if not exact:
                return "unavailable"
            weak = True
            continue
        if not exact:
            continue
        if row["confidence"] < 0.65:
            weak = True
        elif 0.25 < row["x"] < 0.75 and 0.25 < row["y"] < 0.75:
            centered = True
        else:
            outside = True
    return ("exact-weak-or-invalid" if weak else "exact-centered" if centered else
            "exact-outside-center" if outside else "no-exact")


def readiness_refusal_flags(before, observed, before_shape, modal_shape,
                            before_windows, modal_windows, baseline_captured,
                            modal_captured, ax_ready, sheet_ready):
    """Fixed booleans of pre-existing observations, never their values."""
    def field(value):
        return type(value) is str and len(value) <= 4096 and (value == "" or value.startswith("field:"))

    def shape(value):
        return type(value) is str and 0 < len(value) <= 512 and re.fullmatch(r"(?::[0-9]+(?:\.[0-9]+)*)+", value) is not None

    def windows(value):
        return type(value) is str and 0 < len(value) <= 4096 and bool(value.strip())

    ax_before, ax_modal = field(before), field(observed)
    sheet_before, sheet_modal = shape(before_shape), shape(modal_shape)
    window_before, window_modal = windows(before_windows), windows(modal_windows)
    flags = (
        ("baseline_capture", baseline_captured is True),
        ("modal_capture", modal_captured is True),
        ("ax_before", ax_before), ("ax_modal", ax_modal),
        ("ax_focus_change", ax_ready is True and ax_modal),
        ("sheet_before", sheet_before), ("sheet_modal", sheet_modal),
        ("sheet_increment", sheet_ready is True and sheet_before and sheet_modal),
        ("window_before", window_before), ("window_modal", window_modal),
        ("window_change", window_before and window_modal and before_windows != modal_windows),
    )
    return " ".join(name + "=" + ("true" if value else "false") for name, value in flags)


def visual_sheet_gone(before, modal, after, filename):
    """Positive visual transition, not merely absence of placeholder text.

    Require the same visible chooser control to lose actual modal dimming,
    plus the exact filename and Open in the newly visible chooser. Unknown
    OCR, duplicate controls, or uncertain brightness are not evidence.
    """
    file_rows = visible_text(after, filename)
    # Unlike native controls, a synthetic fixture filename is case
    # sensitive. A credible mixed-case alias also contradicts an exact row.
    if (go_to_visible(after) or not file_rows
            or any(r["text"].strip() != filename for r in file_rows)
            or not visible_text(after, "Open")):
        return False
    controls = [visible_text(rows, "Cancel") for rows in (before, modal, after)]
    if any(len(items) != 1 for items in controls):
        return False
    a, b, c = (items[0] for items in controls)
    if not all(type(r.get("luminance")) in (int, float) and math.isfinite(r["luminance"])
               and 0 <= r["luminance"] <= 1 for r in (a,b,c)):
        return False
    if not all(abs(a[k]-r[k]) < 0.015 for r in (b,c) for k in ("x","y")):
        return False
    return abs(a["luminance"]-b["luminance"]) >= 0.045 and abs(a["luminance"]-c["luminance"]) <= 0.025 and abs(b["luminance"]-c["luminance"]) >= 0.045


def chooser_view_duplicates(rows):
    """Coalesce geometrically identical cross-view OCR, never same-view
    or disjoint duplicates. A row without a view is an independent witness.
    """
    groups = []
    for row in rows:
        view = row.get("view")
        if type(view) is not int or not 0 <= view < 5:
            groups.append([row])
            continue
        matches = [group for group in groups if all(
            type(old.get("view")) is int and 0 <= old["view"] < 5
            and old["view"] != view
            and all(abs(old[k]-row[k]) < .006 for k in ("left","right","bottom","top"))
            for old in group)]
        if len(matches) == 1:
            matches[0].append(row)
        else:
            groups.append([row])
    result = []
    for group in groups:
        row = dict(max(group,key=lambda item:item["confidence"]))
        # Interpreting a single strong sample must not hide contradictory
        # colors from another observation of the same actual label.
        for key in ("blue","modalBlue"):
            values = [item.get(key) for item in group]
            if len(group)>1 and any(key in item for item in group):
                if not all(type(v) in (int,float) and math.isfinite(v) and 0<=v<=1 for v in values):
                    row[key]=None
                else:
                    # Least favorable fraction across overlapping views.
                    # Cancel and modal must be non-blue; all other active
                    # evidence uses the minimum. This preserves every gate.
                    row[key]=(max(values) if key=="modalBlue" or row["text"]=="Cancel" else min(values))
        result.append(row)
    return result


def selected_long_file_refusal(evidence):
    """Independent positive proof of a newly active ordinary file chooser.

    OCR boxes are from the same real screen geometry, not a filename search
    anywhere on screen. The exact blue row, folder title and active Open
    button must be in the ordinary chooser; Open's very same pixels were
    not active blue in the known Go To modal screenshot. The old native and
    dimming proof paths are unchanged.
    """
    if not isinstance(evidence, dict) or set(evidence) not in ({"before","after"},{"before","after","bands"}):
        return "observer-unavailable"
    before, after = evidence["before"], evidence["after"]
    def credible(rows, text):
        if not isinstance(rows, list) or len(rows) > 500:
            return []
        result = []
        for r in rows:
            if not isinstance(r, dict) or r.get("text") not in text:
                continue
            if not all(type(r.get(k)) in (int,float) and math.isfinite(r[k]) and 0<=r[k]<=1
                       for k in ("left","right","bottom","top","confidence")):
                continue
            if r["confidence"]>=.65 and r["right"]>r["left"] and r["top"]>r["bottom"]:
                result.append(r)
        return result

    def eligible(r):
        return (.002 <= r["right"]-r["left"] <= .12
                and .002 <= r["top"]-r["bottom"] <= .045
                and all(.15 < r[k] < .85 for k in ("left","right","bottom","top")))

    def labels(rows, text):
        return chooser_view_duplicates([r for r in credible(rows,text) if eligible(r)])

    def one(rows, text):
        found = labels(rows, (text,))
        return found[0] if len(found) == 1 else None

    def center(r):
        return (r["left"]+r["right"])/2, (r["bottom"]+r["top"])/2

    def blue(r, key):
        value = r.get(key)
        return value if type(value) in (int,float) and math.isfinite(value) and 0 <= value <= 1 else None

    c0,c1 = one(before,"Cancel"),one(after,"Cancel")
    o0,o1 = one(before,"Open"),one(after,"Open")
    def same_box(old,new):
        return old is not None and new is not None and all(
            abs(old[k]-new[k]) < .015 for k in ("left","right","bottom","top"))
    if not same_box(c0,c1) or o1 is None:
        return "cancel-or-current-open-not-unique"
    cx,cy = center(c1)
    ox,oy = center(o1)
    if not .015 < ox-cx < .15 or abs(oy-cy) >= .015:
        return "current-controls-misaligned"
    # The original Open label, if recognized, MUST match. A disabled gray
    # baseline Open may not be recognized at all; the alternative proves
    # the same chooser's footer through TWO independent stable native
    # controls on the left as well as the matching Cancel on the right.
    # Never allow a duplicate/moved Open to be bypassed by this alternative.
    raw_baseline_open = credible(before,("Open",))
    if raw_baseline_open and (any(not eligible(row) for row in raw_baseline_open)
                              or not same_box(o0,o1)):
        return "baseline-open-moved-or-ambiguous"
    if not same_box(o0,o1):
        n0,n1 = one(before,"New Folder"),one(after,"New Folder")
        h0,h1 = one(before,"Show Options"),one(after,"Show Options")
        if not (same_box(n0,n1) and same_box(h0,h1)):
            return "baseline-footer-not-unique"
        nx,ny = center(n1); hx,hy = center(h1)
        if not (.025 < hx-nx < .15 and .08 < cx-hx < .32
                and abs(ny-cy)<.015 and abs(hy-cy)<.015):
            return "baseline-footer-misaligned"
    open_blue, modal_blue, cancel_blue = blue(o1,"blue"), blue(o1,"modalBlue"), blue(c1,"blue")
    if (open_blue is None or modal_blue is None or cancel_blue is None
            or open_blue < .55 or modal_blue > .25 or open_blue-modal_blue < .30 or cancel_blue > .10):
        return "open-not-positively-active"
    if labels(after,("Go to Folder","Go To Folder")):
        return "modal-placeholder-remains"
    titles = labels(after, ("files","Files"))
    raw_long = credible(after,("HUGEDATA.txt",))
    if any(not eligible(row) for row in raw_long):
        return "long-file-observation-outside-chooser"
    long_rows = chooser_view_duplicates(raw_long)
    selected = [r for r in long_rows if blue(r,"blue") is not None and blue(r,"blue") >= .55]
    if len(titles) != 1 or len(selected) != 1:
        # Old result failed the exact label-uniqueness gate. A separate
        # read-only scan of the SAME fresh frame may prove the selected
        # row using real contiguous blue geometry and localized exact
        # OCR, never a filename guessed from color or typed path alone.
        bands=evidence.get("bands")
        if not isinstance(bands,list) or not 1<=len(bands)<=16:
            return "selected-row-or-folder-not-unique"
        def rectangle(r):
            return isinstance(r,dict) and all(type(r.get(k)) in (int,float) and math.isfinite(r[k]) and .15<r[k]<.85
                for k in ("left","right","bottom","top")) and r["right"]>r["left"] and r["top"]>r["bottom"]
        def inside(r,b):
            return (r["left"]>=b["left"]-.002 and r["right"]<=b["right"]+.002
                    and r["bottom"]>=b["bottom"]-.002 and r["top"]<=b["top"]+.002)
        def active(r):
            sample,dim=blue(r,"blue"),blue(r,"modalBlue")
            return sample is not None and dim is not None and sample>=.55 and dim<=.25 and sample-dim>=.30
        possible=[]
        for band in bands:
            if not rectangle(band):
                return "band-malformed-rectangle"
            bw,bh=band["right"]-band["left"],band["top"]-band["bottom"]
            if not (.04<=bw<=.25 and .006<=bh<=.045 and bw>=3*bh
                    and blue(band,"occupancy") is not None and blue(band,"occupancy")>=.55):
                return "band-malformed-shape"
            bx,by=center(band)
            # A file-list selection is above and left of the actual
            # active Open control, not Open itself or an unrelated icon.
            if .035<by-oy<.40 and .04<ox-bx<.40:
                possible.append(band)
        if len(possible)!=1:
            return "band-file-column-not-unique"
        band=possible[0]
        if not active(band):
            return "band-not-positively-active"
        if band.get("localizedComplete") is not True:
            return "band-local-filename-unavailable"
        # Fixed refusal categories only: no raw OCR strings, paths,
        # filenames other than the fixed synthetic fixture, or coordinates
        # enter the CI log. This separates the previous contradiction veto
        # without removing any rejection or allowing a second observation.
        raw_names=band.get("names")
        if credible(raw_names,("other-visible-text",)):
            return "band-local-filename-other-visible-text"
        names=credible(raw_names,("HUGEDATA.txt",))
        local_titles=credible(band.get("titles"),("files","Files"))
        if not isinstance(raw_names,list) or len(raw_names)>500:
            return "band-local-filename-invalid-list"
        if len(names)!=len(raw_names):
            # Only classify this as weak exact evidence when the entire
            # rejected set actually has finite, ordered valid boxes and
            # exact text. Unknown/weak other labels remain a hard veto.
            if all(isinstance(r,dict) and r.get("text")=="HUGEDATA.txt"
                   and all(type(r.get(k)) in (int,float) and math.isfinite(r[k]) and 0<=r[k]<=1
                           for k in ("left","right","bottom","top","confidence"))
                   and r["right"]>r["left"] and r["top"]>r["bottom"]
                   for r in raw_names):
                return "band-local-filename-weak-exact"
            return "band-local-filename-invalid-or-weak-other"
        if any(not eligible(r) for r in names):
            return "band-local-filename-ineligible-box"
        if any(not inside(r,band) for r in names):
            return "band-local-filename-outside-band"
        if any(not active(r) for r in names):
            return "band-local-filename-inactive-pixels"
        # Distinct image views of one actual label may coalesce under the
        # exact original .006 edge rule. Same-view or shifted duplicate
        # evidence still cannot be accepted.
        names=chooser_view_duplicates(names)
        if len(names)>1:
            return "band-local-filename-ambiguous"
        if (not isinstance(band.get("titles"),list) or len(local_titles)!=len(band["titles"])
                or any(not eligible(r) for r in local_titles)):
            return "band-local-title-invalid"
        local_titles=chooser_view_duplicates(local_titles)
        if len(local_titles)!=1:
            return "band-local-title-not-unique"
        title=local_titles[0]
        def overlapping_glyph(existing,localized):
            # Cross-check the independent localization: a broad OCR box
            # must actually overlap the measured glyph substantially,
            # not just have a nearby center or matching label string.
            overlap_x=min(existing["right"],localized["right"])-max(existing["left"],localized["left"])
            overlap_y=min(existing["top"],localized["top"])-max(existing["bottom"],localized["bottom"])
            smaller_x=min(existing["right"]-existing["left"],localized["right"]-localized["left"])
            smaller_y=min(existing["top"]-existing["bottom"],localized["top"]-localized["bottom"])
            return same_box(existing,localized) and overlap_x>=.70*smaller_x and overlap_y>=.70*smaller_y
        # Existing reliable broad witnesses are still checked, even if
        # another crop missed the exact label. The measured blue band's
        # ownership anchors same-view contradictions and near duplicates.
        if not names:
            # Zero observations differs from a weak/conflicting/duplicate
            # witness. Other geometry and title checks must still be clean.
            fx,fy=center(title)
            bx,by=center(band)
            if not (.035<by-oy<.40 and .012<fy-by<.25
                    and .08<ox-bx<.40 and abs(fx-bx)<.15):
                return "band-empty-not-in-file-column"
            for existing in raw_long:
                # A clearly separate gray preview may be present; an
                # overlapping broad witness without a localized glyph is
                # not an absence eligible for another observation.
                if not (blue(existing,"blue") is not None and blue(existing,"blue")<=.10
                        and existing["left"]>band["right"]+.015
                        and existing["top"]<band["bottom"]-.025
                        and existing["bottom"]>oy+.035 and existing["right"]<ox+.05):
                    return "band-empty-broad-row-contradiction"
            seen_views=set()
            for existing in credible(after,("files","Files")):
                view=existing.get("view")
                if (not eligible(existing) or type(view) is not int or view in seen_views
                        or not overlapping_glyph(existing,title)):
                    return "band-broad-title-contradiction"
                seen_views.add(view)
            return "band-local-filename-absent"
        row=names[0]
        seen_views=set()
        for existing in raw_long:
            if inside(existing,band):
                view=existing.get("view")
                if type(view) is not int or view in seen_views or not active(existing) or not overlapping_glyph(existing,row):
                    return "band-broad-row-contradiction"
                seen_views.add(view)
            else:
                # Disjoint gray preview must remain in its own column;
                # do not treat an uncertain nearby row as OCR absence.
                if not (blue(existing,"blue") is not None and blue(existing,"blue")<=.10
                        and existing["left"]>row["right"]+.015
                        and existing["top"]<row["bottom"]-.025
                        and existing["bottom"]>oy+.035 and existing["right"]<ox+.05):
                    return "band-broad-row-contradiction"
        seen_views.clear()
        for existing in credible(after,("files","Files")):
            view=existing.get("view")
            if (not eligible(existing) or type(view) is not int or view in seen_views
                    or not overlapping_glyph(existing,title)):
                return "band-broad-title-contradiction"
            seen_views.add(view)
        # The later ordinary selected-row proof retains the exact same
        # title/list geometry and modal transition thresholds.
        titles=[title]
        selected=[row]
        long_rows=[row]+[r for r in long_rows if not inside(r,band)]
    fx,fy = center(titles[0])
    sx,sy = center(selected[0])
    # The highlighted file is above the Cancel/Open row, below the folder
    # toolbar and in its file-list column, not a right-hand preview caption.
    if not (.035 < sy-oy < .40 and .012 < fy-sy < .25
            and .08 < ox-sx < .40 and abs(fx-sx) < .15):
        return "selected-row-not-in-file-column"
    # Every other credible same-name observation must be a positively
    # gray, clearly separated right-hand preview caption. Do NOT filter
    # uniqueness by blue alone: a gray/unknown overlapping duplicate of
    # the chosen row is contradictory after cross-view deduplication.
    for other in long_rows:
        if other is selected[0]:
            continue
        shade = blue(other,"blue")
        if not (shade is not None and shade<=.10
                and other["left"] > selected[0]["right"]+.015
                and other["top"] < selected[0]["bottom"]-.025
                and other["bottom"] > oy+.035
                and other["right"] < ox+.05):
            return "selected-row-ambiguous"
    # The same pixels were not already an active selected row beneath the
    # modal. Missing or uncertain color observations never pass.
    selected_modal_blue = blue(selected[0],"modalBlue")
    return None if (selected_modal_blue is not None and selected_modal_blue <= .25 and blue(selected[0],"blue")-selected_modal_blue >= .30) else "row-not-positively-active"


def selected_long_file(evidence):
    return selected_long_file_refusal(evidence) is None


def _pixel_only_png(encoded, width, height):
    """Validate the bounded native RGB/RGBA glyph PNG; strip metadata.

    Other PNG formats, malformed chunks or unexpected decompressed bytes
    simply make this optional diagnostic unavailable.
    """
    import struct
    import zlib
    if not isinstance(encoded,str) or not 1<=len(encoded)<=87384:
        return None
    try:
        raw=base64.b64decode(encoded,validate=True)
    except (ValueError,TypeError):
        return None
    if not (len(raw)<=65536 and raw[:8]==b"\x89PNG\r\n\x1a\n"):
        return None
    offset=8; kept=[raw[:8]]; tags=[]; compressed=[]; depth=channels=None
    metadata=(b"sRGB",b"gAMA",b"cHRM",b"pHYs",b"iCCP")
    while offset+12<=len(raw):
        size=struct.unpack(">I",raw[offset:offset+4])[0]
        tag=raw[offset+4:offset+8];end=offset+12+size
        if end>len(raw) or tag not in (b"IHDR",b"IDAT",b"IEND",*metadata):
            return None
        if zlib.crc32(raw[offset+4:end-4])!=struct.unpack(">I",raw[end-4:end])[0]:
            return None
        payload=raw[offset+8:end-4]
        if not tags:
            if tag!=b"IHDR" or size!=13:
                return None
            w,h,depth,color,compression,filtering,interlace=struct.unpack(">IIBBBBB",payload)
            if (w,h)!=(width,height) or depth!=8 or color not in (2,6) or any((compression,filtering,interlace)):
                return None
            channels=3 if color==2 else 4
        elif tag==b"IHDR" or tag==b"IEND" and size!=0:
            return None
        if tag in metadata and b"IDAT" in tags: return None
        if tag==b"IDAT": compressed.append(payload)
        if tag not in metadata: kept.append(raw[offset:end])
        tags.append(tag);offset=end
        if tag==b"IEND": break
    if offset!=len(raw) or not tags or tags[-1]!=b"IEND" or not compressed or channels is None:
        return None
    expected=height*(1+width*channels)
    try:
        decoder=zlib.decompressobj()
        pixels=decoder.decompress(b"".join(compressed),expected+1)
    except zlib.error:
        return None
    if len(pixels)!=expected or not decoder.eof or decoder.unused_data or decoder.unconsumed_tail:
        return None
    if any(pixels[i]>4 for i in range(0,expected,1+width*channels)):
        return None
    return base64.b64encode(b"".join(kept)).decode("ascii")


def selected_glyph_diagnostic(evidence, refusal, stages=None):
    """Optional pixels from a strictly scoped fixture glyph; never acceptance.

    The actual refusal remains unchanged. The strong-only projection is
    exclusively a disclosure boundary: no other credible/unknown/malformed
    label, shifted box, same view or independent chooser veto may be present.
    """
    # Fixed stage names are a diagnostic side channel only. They cannot
    # authorize disclosure or change any independent selection predicate.
    def note(stage):
        if stages is not None: stages.append(stage)
    if refusal!="band-local-filename-invalid-or-weak-other" or selected_long_file_refusal(evidence)!=refusal:
        note("scope")
        return None
    candidates=[]
    for band in evidence.get("bands",[]):
        if not isinstance(band,dict): return None
        note("name-pair")
        names=band.get("names")
        fields={"text","left","right","bottom","top","confidence","view","blue","modalBlue"}
        if not isinstance(names,list) or len(names)!=2:
            continue
        note("field-shape")
        if not all(isinstance(n,dict) and set(n)==fields for n in names):
            continue
        note("exact-weak-pair")
        exact=[n for n in names if n["text"]=="HUGEDATA.txt"]
        weak=[n for n in names if n["text"]=="other-visible-text"]
        if len(exact)!=1 or len(weak)!=1: continue
        x,y=exact[0],weak[0]
        note("finite-fields")
        if not all(type(n[k]) in (int,float) and math.isfinite(n[k]) and 0<=n[k]<=1
                   for n in (x,y) for k in ("left","right","bottom","top","confidence","blue","modalBlue")):
            continue
        note("exact-confidence")
        if not .65<=x["confidence"]:
            continue
        note("other-confidence")
        if not y["confidence"]<.65:
            continue
        note("distinct-view")
        if type(x["view"]) is not int or type(y["view"]) is not int or {x["view"],y["view"]}!={0,1}:
            continue
        note("weak-contained")
        if not (x["left"]<=y["left"]<y["right"]<=x["right"] and x["bottom"]<=y["bottom"]<y["top"]<=x["top"]):
            continue
        note("exact-contained")
        if not (band["left"]<=x["left"]<x["right"]<=band["right"] and band["bottom"]<=x["bottom"]<x["top"]<=band["top"]):
            continue
        note("scope")
        projected=dict(evidence,bands=[dict(b,names=[x]) if b is band else b for b in evidence["bands"]])
        if selected_long_file_refusal(projected) is not None:
            continue
        note("crop-metadata")
        d=band.get("diagnostic")
        if not isinstance(d,dict) or set(d)!={"frameWidth","frameHeight","png"}:continue
        fw,fh=d["frameWidth"],d["frameHeight"]
        if type(fw) is not int or type(fh) is not int or not 1<=fw<=8192 or not 1<=fh<=8192:continue
        note("crop-dimensions")
        width=math.floor(x["right"]*fw)-math.ceil(x["left"]*fw)
        height=math.floor((1-x["bottom"])*fh)-math.ceil((1-x["top"])*fh)
        if not (1<=width<=512 and 1<=height<=128 and width*height<=32768):continue
        note("pixel-png")
        diagnostic=_pixel_only_png(d["png"],width,height)
        if diagnostic: candidates.append(diagnostic)
    if len(candidates)>1: note("ambiguous")
    return candidates[0] if len(candidates)==1 else None

def glyph_refusal_stage(stages):
    """Summarize only internal fixed stages, never observer values."""
    order=("name-pair","field-shape","exact-weak-pair","finite-fields",
           "exact-confidence","other-confidence","distinct-view","weak-contained","exact-contained",
           "scope","crop-metadata","crop-dimensions",
           "pixel-png","ambiguous")
    return next((stage for stage in reversed(order) if stage in stages),"scope")


class Mac:
    """The desktop the app runs on, through packaged_keys_macos.py. An app's window is known by the app's process id."""
    why = ""  # What System Events complained of when it was last asked for windows.
    agreed = False  # Whether, in this run, what draws the windows has told of one that System Events named too.

    def __init__(self, *, maximized=False):
        self.maximized = maximized

    def launch(self, app, env, log):
        # Work and Busy native visual regressions use the application's real
        # supported maximized presentation. No synthetic viewport, focus
        # action, repeated launch, or fallback if macOS ignores the flag.
        args = [app, "--audio-driver", "Dummy"]
        if self.maximized:
            args.append("--maximized")
        with log.open("ab") as out:
            return subprocess.Popen(args, env=env, stdout=out, stderr=subprocess.STDOUT)

    def window(self, process):
        names, self.why = base.windows_of(process.pid, ANSWER)
        if names is not None:
            if base.TITLE not in names:
                return None
            if not Mac.agreed:
                seen = base.drawn(process.pid)
                Mac.agreed = shows_the_app(seen)
                print("PACKAGED_JOURNEYS_WINDOWS " + json.dumps({"system_events": names, "drawn": seen, "agree": Mac.agreed}))
            return process.pid
        # macOS sometimes refuses only this process's AX window query,
        # including the first start of the whole suite. CoreGraphics lists
        # the *actual launched PID's* ordinary on-screen windows. Before
        # an AX+CG calibration, require the exact own title AND a separate
        # frontmost-PID observation. Nameless windows still need calibration;
        # an unanswered (rather than explicitly refused) AX query never
        # enters this fallback. Desk.start independently requires the lease
        # and Desk.forward/press still verify the native keyboard recipient.
        if REFUSED in self.why:
            seen = base.drawn(process.pid)
            cold_named_front = (not Mac.agreed
                                and any(name == base.TITLE and width >= ROOM and height >= ROOM
                                        for name, width, height in seen)
                                and base.front(patience=ANSWER)[0] == process.pid)
            if (cold_named_front or Mac.agreed and shows_the_app(seen)) and process.poll() is None:
                print("PACKAGED_JOURNEYS_WINDOW_REFUSED " + json.dumps({"system_events": self.why, "drawn": seen, "cold_named_front": cold_named_front, "of_another_app": base.osascript(OTHER, patience=ANSWER)}))
                return process.pid if process.poll() is None else None
        return None

    def with_app(self, process):
        return base.front()[0] == process.pid

    def bring(self, window, _nudge):
        base.osascript(f'tell application "System Events" to set frontmost of (first process whose unix id is {window}) to true')

    def front(self, patience=30):
        return base.front(patience=patience)

    def held(self):
        return base.held_now()

    def press(self, window, commands, gap):
        """Press these keys in order. Returns (who was in front at the end, or None; how many were pressed; what System Events said)."""
        code, out, error = base.osascript(*script(window, commands, gap))
        if code == 0:
            return (int(out) if out.isdigit() else None), len(commands), out
        stopped = re.search(r"(?:^|: )execution error: " + base.NOT_FRONT + r" (\d+) \(-2700\)\s*$", error)
        count = int(stopped[1]) if stopped else None
        return None, count if count is not None and 0 <= count < len(commands) else None, error

    def windows(self, window):
        """The app's windows now, by name, and every sheet they have open; None where they cannot be asked, with the reason in `why`."""
        names, self.why = base.windows_of(window)
        if names is None:
            return None
        code, sheets, self.why = base.osascript(f'tell application "System Events" to get role of every sheet of every window of (first process whose unix id is {int(window)})')
        return f"{names} | {sheets}" if code == 0 else None

    def baseline_windows(self, window):
        """Observe the main window before its chooser-opening key, read-only.

        An intermittent AX refusal is not a chooser baseline. Retry only that
        explicit refusal, under one short total budget and the same foreground
        PID. Persistent denial stops without a key or a permission change.
        CoreGraphics cannot tell us the AX sheet structure and is not a substitute.
        """
        deadline = time.monotonic() + 20.0

        def patience():
            return max(0.0, min(5.0, deadline - time.monotonic()))

        def foreground():
            left = patience()
            if not left or base.front(patience=left)[0] != window or not patience():
                self.why = "The exact foreground app could not be confirmed during the chooser baseline observation."
                return False
            return True

        for attempt in range(12):
            if not foreground():
                return None
            names, self.why = base.windows_of(window, patience())
            if names is not None:
                if names != base.TITLE:
                    self.why = "The native baseline did not show exactly the expected main window."
                    return None
                left = patience()
                if not left:
                    break
                code, sheets, self.why = base.osascript(
                    f'tell application "System Events" to get role of every sheet of every window of (first process whose unix id is {int(window)})',
                    patience=left)
                if code == 0:
                    if sheets:
                        self.why = "The native baseline already contains a sheet."
                        return None
                    if not foreground():
                        return None
                    if attempt:
                        print(f"PACKAGED_CHOOSER_BASELINE recovered native AX observation after {attempt} refused read(s)")
                    return f"{names} | {sheets}"
            # Do not interpret an unavailable/ambiguous read or a different
            # permission error as a transient refusal. No key has been sent.
            if REFUSED not in self.why or not re.search(r"\(-1728\)\s*$", self.why):
                return None
            if not foreground():
                return None
            left = deadline - time.monotonic()
            if attempt < 11 and left > 0:
                time.sleep(min(1.5, left))
        self.why = "The native chooser baseline remained unavailable; the runner must allow System Events accessibility observation. No chooser-opening key was sent."
        return None

    def sheet_shape(self, window):
        # An explicit count of child sheets, including sheets on sheets. This
        # is a native observation, separate from the focused element query.
        code, out, _ = base.osascript(
            'tell application "System Events"',
            f'set targetProcess to first process whose unix id is {int(window)}',
            'set shape to ""',
            'repeat with w in every window of targetProcess',
            'set shape to shape & ":" & ((count of sheets of w) as text)',
            'repeat with s in every sheet of w',
            'set shape to shape & "." & ((count of sheets of s) as text)',
            'end repeat', 'end repeat', 'return shape', 'end tell', patience=5)
        return out if code == 0 and re.fullmatch(r"(?::[0-9]+(?:\.[0-9]+)*)+", out) else None

    def vision(self, path):
        """Actual full-resolution screenshot OCR via Apple's Vision framework."""
        try:
            script = Path(__file__).resolve().with_name("observe_chooser_macos.swift")
            seen = subprocess.run(["/usr/bin/swift", str(script), str(path)],
                                  capture_output=True, timeout=30, check=False)
            rows = json.loads(seen.stdout) if seen.returncode == 0 else None
            return rows if isinstance(rows,list) and len(rows) <= 500 else None
        except (OSError, subprocess.TimeoutExpired, UnicodeDecodeError, ValueError):
            return None

    def work_vision(self, path, pid):
        """Independent full-frame and enlarged right-pane OCR, Work and Busy only."""
        try:
            script = Path(__file__).resolve().with_name("observe_work_macos.swift")
            seen = subprocess.run(["/usr/bin/swift", str(script), str(path), str(int(pid))],
                                  capture_output=True, timeout=30, check=False)
            result = json.loads(seen.stdout) if seen.returncode == 0 else None
            return result if isinstance(result, dict) else None
        except (OSError, subprocess.TimeoutExpired, UnicodeDecodeError, ValueError):
            return None

    def selection_vision(self, before, modal, after):
        """Fixed-label OCR and blue-state evidence from the three screenshots."""
        try:
            script = Path(__file__).resolve().with_name("observe_chooser_macos.swift")
            seen = subprocess.run(["/usr/bin/swift", str(script), "--selected-long-file",
                                  str(before), str(modal), str(after)],
                                  capture_output=True, timeout=30, check=False)
            evidence = json.loads(seen.stdout) if seen.returncode == 0 else None
            if seen.returncode != 0: print("PACKAGED_CHOOSER_SELECTION_OBSERVER process-refused")
            return evidence if isinstance(evidence, dict) else None
        except subprocess.TimeoutExpired:
            print("PACKAGED_CHOOSER_SELECTION_OBSERVER timeout")
            return None
        except (OSError, UnicodeDecodeError, ValueError):
            print("PACKAGED_CHOOSER_SELECTION_OBSERVER unavailable")
            return None

    def selection_band_vision(self, modal, after):
        """Independent localized fixed-label OCR of actual contiguous blue areas."""
        try:
            script=Path(__file__).resolve().with_name("observe_chooser_macos.swift")
            seen=subprocess.run(["/usr/bin/swift",str(script),"--selected-long-band",
                                 str(modal),str(after)],capture_output=True,timeout=30,check=False)
            if seen.returncode != 0:
                print("PACKAGED_CHOOSER_BAND_OBSERVER process-refused")
                return None
            bands=json.loads(seen.stdout)
            return bands if isinstance(bands,list) and len(bands)<=16 else None
        except subprocess.TimeoutExpired:
            print("PACKAGED_CHOOSER_BAND_OBSERVER timeout")
            return None
        except (OSError,UnicodeDecodeError,ValueError):
            print("PACKAGED_CHOOSER_BAND_OBSERVER unavailable")
            return None

    def work_picture(self, picture):
        """Bounded reduction of the exact disposable OCR screenshot only."""
        small=picture.with_suffix(".jpg")
        try:
            if base.shrink(picture,small) and 0 < small.stat().st_size <= 1_000_000:
                return small.read_bytes()
        except OSError:
            pass
        return None

    def screenshot(self, window, path):
        return self.front()[0] == window and base.screen(path) and self.front()[0] == window

    def copy_sentinel(self, sentinel):
        board = clipboard.MacDesk()
        board.board("pbcopy", sentinel.encode("ascii"))
        return board.text() == sentinel

    def copy_text(self, patience=30):
        # Raw UTF-8 clipboard bytes; no trimming, normalization or guess.
        return clipboard.MacDesk().board("pbpaste", patience=patience)

    def focused_field(self, window):
        """Read a native focused path field, not a Godot control or the clipboard."""
        code, value, _ = base.osascript(
            'tell application "System Events"',
            f'set targetProcess to first process whose unix id is {int(window)}',
            'set focusedItem to value of attribute "AXFocusedUIElement" of targetProcess',
            'set focusedRole to value of attribute "AXRole" of focusedItem',
            'if focusedRole is not "AXTextField" and focusedRole is not "AXComboBox" then return ""',
            'return "field:" & (value of attribute "AXValue" of focusedItem as text)',
            'end tell', patience=5)
        return value if code == 0 else None

    def ask_to_close(self, window):
        return base.osascript(*base.guarded(window, base.QUIT))[0] == 0

    def read(self, path):
        try:
            return path.read_bytes()
        except FileNotFoundError:
            return None  # Between the old file going and the new one arriving.


class Desk(journeys.Desk):
    """The Windows desk, with a Mac's folders, keys and pictures."""
    system = "MACOS"
    interrupted = 0
    # As long as the lights rehearsal gives the same app on the same Mac. System Events can leave a question
    # unanswered: twice half a minute was once all the time an app had, though its window was on the screen.
    opening = 90
    named = False  # Whether a step asks for the app's windows by name.
    refusing = 20  # How long an app whose windows must be named is asked for them again before it is started once more, in seconds.
    ignored = 10  # How long an app may go on running after Command+Q before it is pressed once more, in seconds.

    def folders(self):
        # The data folder follows the home folder on macOS.
        library = self.home / "Library"
        return library / "Application Support", library / "Caches", dict(os.environ, HOME=str(self.home), CFFIXED_USER_HOME=str(self.home))

    def launched(self):
        super().launched()
        if REFUSED not in self.desktop.why or self.window and not self.named:
            return
        deadline = time.monotonic() + self.refusing
        while self.window and time.monotonic() < deadline:  # Without a window it was asked for all the time it had to start.
            if self.desktop.windows(self.window):
                return
            time.sleep(self.turn)
        if self.process.poll() is not None or not self.leased() or not shows_the_app(base.drawn(self.process.pid)):
            return
        print(f"PACKAGED_JOURNEY_STARTED_AGAIN {self.word}, {self.at}: {self.desktop.why}")
        at, self.window = self.at, self.process.pid
        self.forward()
        self.close()
        self.at = at
        super().launched()

    def back_in_front(self, front, when):
        """macOS may put a question of its own over the app, such as whether a program may use the local
        network, and take the keyboard. It is left unanswered. Every press went to the app; one that did not
        arrive shows in what the journey reads after its step."""
        if front == self.window:
            return
        self.interrupted += 1
        print(f"PACKAGED_JOURNEY_INTERRUPTED {self.word}, {when}: process {front} had the keyboard after the press.")
        self.need(self.interrupted <= INTERRUPTIONS, journeys.NOT_SENT + f"the app was no longer in front: {front}.")
        self.forward()

    def check_pasted_board(self, when):
        # Read what TextEdit copied at the actual native keystroke, not only at
        # setup. Do not write the board or replay an already-delivered paste.
        try:
            actual = ended(clipboard.MacDesk().text() or "")
        except (clipboard.Trouble, OSError, UnicodeDecodeError, subprocess.TimeoutExpired) as error:
            self.need(False, f"Could not observe the test clipboard {when}: {error}")
            return
        self.need(actual == pasted.pasted.BODY,
                  f"TextEdit fixture not on the clipboard {when} (observed {len(actual)} characters).")
        print(f"PACKAGED_PASTED_CLIPBOARD {when}: fixture matched ({len(actual)} characters).")

    def press_all(self, commands, gap, when, *, chooser=False):
        """Press these in order; returns who was in front after the last. A press goes out only while the app is in
        front, so one that finds another process there was not sent: the app is brought back and the rest follow."""
        front, tries = self.window, 0
        while commands:
            self.alive()
            if chooser:
                self.forward()
                self.need(self.dialog(), journeys.NOT_SENT + "the app no longer has an open chooser.")
            held = self.desktop.held()
            self.need(not held, journeys.NOT_SENT + f"held on this desktop before the press: {held}.")
            front, pressed, said = self.desktop.press(self.window, commands[:AT_ONCE], gap)
            self.need(pressed is not None, journeys.NOT_SENT + f"System Events did not press the key: {said}")
            # Only the guarded, integer prefix is known to have arrived.
            # Refuse an ambiguous result before offering any remaining key.
            self.need(type(pressed) is int and 0 <= pressed <= min(AT_ONCE, len(commands)),
                      journeys.NOT_SENT + "invalid number of keys pressed.")
            if chooser and pressed < min(AT_ONCE, len(commands)):
                self.need(front is None and re.search(r"(?:^|: )execution error: " + base.NOT_FRONT
                          + rf" {pressed} \(-2700\)\s*$", said),
                          journeys.NOT_SENT + "the chooser did not get its keys.")
            self.keys += pressed
            commands = commands[pressed:]
            if front is None and commands:
                tries += 1
                self.need(tries < 3, journeys.NOT_SENT + "the app did not stay in front.")
                print(f"PACKAGED_JOURNEY_RESUMED {self.word}, {when}: another process was in front before {len(commands)} of the presses.")
                if chooser:
                    self.back_in_front(front, "in the chooser before unsent keys")
                else:
                    self.forward()
        return front

    def send(self, step):
        commands = [command(events) for events in self.presses(self.rule, step)]
        observed_paste = commands == [PASTE] and self.word == "pasted"
        if observed_paste:
            self.check_pasted_board("before Command+V")
        front = self.press_all(commands, self.gap, step["name"])
        self.sent.append(f"run {self.starts}, {step['name']}: {journeys.named(step)}; in front then: {front}")
        if observed_paste:
            self.check_pasted_board("after Command+V")
        self.back_in_front(front, step["name"])
        if self.word == "pasted" and step["name"] in ("to the button", "preview the import"):
            # Keep a focus move and an ensuing activation on separate UI turns.
            # No action is repeated; the same exact save and profile checks follow.
            time.sleep(0.75)
            if step["name"] == "preview the import":
                self.shot("after preview activation")
        self.alive()

    def told_again(self, what):
        """Say in the log that a press had no effect in its time and has been made once more."""
        print(f"PACKAGED_JOURNEY_PRESSED_AGAIN {self.word}, {self.at}: {what}")

    def ended(self, seconds):
        """The second press is part of the time the app has, so an app that is only slow to quit fails as it does elsewhere."""
        deadline = time.monotonic() + seconds
        code = super().ended(self.ignored)
        if code is None:
            self.quit_again(deadline)
            code = super().ended(max(0, deadline - time.monotonic()))
        return code

    def quit_again(self, deadline):
        """Command+Q once more. It goes out only while the app is in front, so the app is brought there until it has."""
        while self.process.poll() is None:
            if self.desktop.ask_to_close(self.window):
                self.told_again("Command+Q")
                return
            self.need(time.monotonic() < deadline, "The app went on running after Command+Q, and a second one could not be sent.")
            self.desktop.bring(self.window, True)
            time.sleep(self.turn)

    def beside(self, when):
        super().beside(when)
        names = (journeys.work.PROFILE, self.kind.split("/")[1])
        stray = sorted(str(path.relative_to(self.home)) for path in self.home.rglob("*") if path.name in names and self.data not in path.parents)
        self.need(not stray, f"{when}: the app's own files are outside its data folder: {stray}")

    def shot(self, name):
        if journeys.SHOTS and (name == "failed" or not self.riding()):
            self.shots += 1
            slug = "".join(letter if letter.isalnum() else "-" for letter in name.lower())
            base.screen(Path(journeys.SHOTS) / f"{self.word}-{self.shots:02d}-{slug}.png")

    def picture(self):
        with tempfile.TemporaryDirectory() as tmp:
            whole, small = Path(tmp) / "failed.png", Path(tmp) / "failed.jpg"
            if not (base.screen(whole) and base.shrink(whole, small)):
                print(f"PACKAGED_WORK_PICTURE {self.word}-failed.jpg unavailable")
                return
            text = base64.b64encode(small.read_bytes()).decode("ascii")
        for index in range(0, len(text), 3000):
            print(f"PACKAGED_WORK_PICTURE {self.word}-failed.jpg {index // 3000:04d} {text[index:index + 3000]}")


def fixture_spelling(path):
    """Classify only the fixed spelling of a disposable path, never print it."""
    for prefix in ("/private/var/", "/private/tmp/", "/var/", "/tmp/"):
        if path.startswith(prefix):
            return {"/private/var/":"private-var", "/private/tmp/":"private-tmp",
                    "/var/":"var", "/tmp/":"tmp"}[prefix]
    return "other"


def copy_observation(copied, expected, old):
    """Diagnostic only: classify exact known alternatives, print no bytes/hash.

    A different value is NOT an acceptable copy, even if it denotes the
    same fixture through a platform path alias.
    """
    if not isinstance(copied, bytes):
        return "unavailable"
    if copied == expected:
        return "exact"
    if copied == old:
        return "sentinel"
    if not copied:
        return "empty"
    alias = None
    if expected.startswith((b"/private/var/", b"/private/tmp/")):
        alias = expected[len(b"/private"):]
    elif expected.startswith((b"/var/", b"/tmp/")):
        alias = b"/private" + expected
    if alias is not None and copied == alias:
        return "private-prefix-alias"
    if copied in (expected+b"\n", expected+b"\r", expected+b"\r\n"):
        return "exact-plus-line-ending"
    if copied == b"file://" + expected:
        return "file-url"
    if alias is not None and copied == b"file://" + alias:
        return "file-url-private-prefix-alias"
    if copied == expected.rsplit(b"/", 1)[-1]:
        return "basename-only"
    if copied.startswith(b"/"):
        return "different-absolute-path"
    if not copied.isascii():
        return "other-non-ascii"
    return "other"


def focus_observation(value, path):
    if value is None:
        return "unavailable"
    if not isinstance(value, str) or not value.startswith("field:"):
        return "not-text-field"
    field = value[len("field:"):]
    try:
        observation = copy_observation(field.encode("ascii"), path.encode("ascii"), None)
    except UnicodeEncodeError:
        observation = "other-non-ascii"
    return "field-" + observation


class Chooser:
    """The Mac's own file chooser, for a desk whose steps ask for one."""
    named = True
    alone = None  # The app's windows while no chooser is open.

    def __init__(self, app, folder, word, rule, desktop):
        super().__init__(app, folder, word, rule, desktop)
        if self.word == "chosen":
            # The disposable directory is already created by the fixture.
            # macOS may present /var or /tmp as their /private aliases.
            # Resolve the folder ONCE before any input so the typed bytes
            # and expected copy remain one exact canonical fixture path.
            # Do not normalize the returned clipboard text or accept aliases.
            original = self.files
            try:
                resolved = original.resolve(strict=True)
                same = resolved.is_dir() and original.samefile(resolved)
            except (OSError, RuntimeError):
                same = False
            # No app is launched yet; fail the fixture without exposing the
            # temporary path or attempting any desktop actions on failure.
            if not same:
                raise AssertionError("The canonical chooser fixture directory is not the original directory.")
            self.files = resolved
            print("PACKAGED_CHOOSER_FIXTURE_SPELLING "
                  + fixture_spelling(str(original)) + " -> " + fixture_spelling(str(resolved)))

    def dialog(self):
        now = self.desktop.windows(self.window)
        return now if now and now != self.alone else None

    def gone(self):
        return self.desktop.windows(self.window) == self.alone

    def hand(self, commands):
        """Send these to the chooser. It belongs to the app, so the app stays the frontmost process."""
        self.back_in_front(self.press_all(commands, 1, "in the chooser", chooser=True), "in the chooser")

    def finish(self, key):
        """The key that ends the chooser. A question of the system's own can swallow it, and so can a chooser that is
        on the screen but does not listen yet. A chooser that is still open gets one more."""
        self.hand([key])
        if not self.until(self.again, self.gone) and self.dialog():
            self.hand([key])
            self.told_again(key)

    def answer(self, path, name):
        if path is None:
            self.finish("key code 53")
            return
        self.need(re.fullmatch(r"[A-Za-z0-9_./-]+", path), f"This path cannot be typed as it stands: {path}")
        if self.word != "chosen" or name != "choose HUGEDATA.txt":
            self.hand([GO_TO, f'keystroke "{path}"', "key code 36"])
            self.shot(name)
            self.finish("key code 36")
            return
        self.confirm_long_path(path, name)

    def settled_copy(self, path, sentinel):
        """Observe one previously sent native copy, never resend its keys.

        Only the exact old unrelated sentinel or an empty clipboard can mean
        that native copy publication has not yet settled. Any other wrong
        bytes, foreground loss, unavailable observation or expired budget
        are terminal, not reasons to keep polling or to replay that copy.
        """
        deadline = time.monotonic() + 3.0
        expected, old = path.encode("ascii"), sentinel.encode("ascii")

        def remaining():
            left = deadline - time.monotonic()
            self.need(left > 0, "The Go To Folder field did not contain the exact fixture path within the copy settlement budget.")
            return left

        for attempt in range(12):
            self.need(self.desktop.front(patience=remaining())[0] == self.window,
                      "The native test clipboard no longer belongs to the foreground app.")
            copied = self.desktop.copy_text(patience=remaining())
            self.need(self.desktop.front(patience=remaining())[0] == self.window,
                      "The native test clipboard changed foreground app during the read.")
            remaining()
            if copied == expected:
                return
            if copied not in (b"", old):
                # Fail immediately as before. Only closed categories and
                # relative length, never copied text, path bytes or hashes.
                size = ("unavailable" if not isinstance(copied, bytes) else
                        "shorter" if len(copied) < len(expected) else
                        "longer" if len(copied) > len(expected) else "equal")
                print("PACKAGED_CHOOSER_COPY_REFUSAL "
                      + copy_observation(copied, expected, old)
                      + " length=" + size + " read=" + str(attempt + 1))
                self.need(False, "The Go To Folder field did not contain the exact fixture path.")
            if attempt < 11:
                time.sleep(min(.25,remaining()))
        self.need(False, "The Go To Folder field did not contain the exact fixture path within the copy settlement read limit.")

    def exact_long_fixture(self, path):
        """Only the known, canonical synthetic file, unchanged byte-for-byte."""
        try:
            file = Path(path)
            if file != self.files / chosen.chosen.LONG or file.resolve(strict=True) != file:
                return False
            expected = chosen.chosen.FILES[chosen.chosen.LONG].encode("utf-8")
            with os.fdopen(os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
                before = os.fstat(stream.fileno())
                if not stat.S_ISREG(before.st_mode) or before.st_size != len(expected) or before.st_nlink != 1:
                    return False
                if stream.read(len(expected)+1) != expected:
                    return False
                after = os.fstat(stream.fileno())
                current = file.lstat()
                identity = lambda s: (s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns,s.st_nlink)
                return identity(before) == identity(after) == identity(current)
        except (OSError, RuntimeError, AttributeError):
            return False

    def selected_long_transition(self, baseline, modal, after, path):
        # This is a read-only observation of the one Return already sent.
        # Do not re-focus the modal, replay Return, or use its absence alone.
        self.need(self.desktop.front(patience=5)[0] == self.window,
                  "The selected file lost foreground before visual confirmation.")
        if not self.exact_long_fixture(path):
            print("PACKAGED_CHOOSER_SELECTION_REFUSAL fixture path or bytes changed")
            return False
        # Earlier OCR may have taken time. Observe one fresh screenshot,
        # not a stale image from the failed dimming comparison.
        def observe(fresh):
            if not self.dialog() or not self.desktop.screenshot(self.window, fresh):
                return "fresh-dialog-or-capture-unavailable"
            evidence = self.desktop.selection_vision(baseline, modal, fresh)
            self.need(self.desktop.front(patience=5)[0] == self.window,
                      "The selected file lost foreground during visual confirmation.")
            refusal = selected_long_file_refusal(evidence)
            if refusal=="selected-row-or-folder-not-unique" and hasattr(self.desktop,"selection_band_vision"):
                # The footer/Open proof has already passed. Use the SAME
                # captured screenshot, not another path input or Return.
                bands=self.desktop.selection_band_vision(modal,fresh)
                self.need(self.desktop.front(patience=5)[0]==self.window,
                          "The selected file lost foreground during localized visual confirmation.")
                if isinstance(bands,list) and bands:
                    evidence=dict(evidence,bands=bands)
                    refusal=selected_long_file_refusal(evidence)
                    if refusal is None: print("PACKAGED_CHOOSER_SELECTION_BAND exact localized row and folder")
                    if refusal=="band-local-filename-invalid-or-weak-other":
                        # A fixed synthetic name's glyph crop may help
                        # diagnose the refusal, never authorize action. Use
                        # only this exact observed frame and recheck scope.
                        stages=[]
                        try:
                            diagnostic=selected_glyph_diagnostic(evidence,refusal,stages)
                            # Preserve the original scope observations exactly,
                            # including short-circuiting and foreground check.
                            if (diagnostic and os.environ.get("LIMINAL_DISPOSABLE_DESKTOP")=="1"
                                    and self.dialog() and self.exact_long_fixture(path)
                                    and self.desktop.front(patience=5)[0]==self.window):
                                print("PACKAGED_CHOOSER_GLYPH_DIAGNOSTIC refused selection; synthetic glyph only")
                                for index in range(0,len(diagnostic),3000):
                                    print(f"PACKAGED_CHOOSER_GLYPH_PNG {index//3000:04d} {diagnostic[index:index+3000]}")
                            else:
                                stage="binding-refused" if diagnostic else glyph_refusal_stage(stages)
                                print("PACKAGED_CHOOSER_GLYPH_DIAGNOSTIC unavailable or scope refused stage="+stage)
                        except Exception:
                            # Optional diagnosis or log failure does not
                            # replace the original selected-row refusal.
                            try: print("PACKAGED_CHOOSER_GLYPH_DIAGNOSTIC unavailable or scope refused stage=diagnostic-error")
                            except Exception: pass
                else:
                    print("PACKAGED_CHOOSER_SELECTION_BAND unavailable")
            return refusal

        refusal=observe(after.with_name("selected.png"))
        # A completely absent local glyph witness, with every other
        # selection gate clean, permits one read-only recapture. Never
        # discard a weak, conflicting or duplicate witness; never replay
        # Go To, typing, or either Return. Each frame proves all gates.
        if refusal=="band-local-filename-absent":
            if not (self.dialog() and self.exact_long_fixture(path)
                    and self.desktop.front(patience=5)[0]==self.window):
                print("PACKAGED_CHOOSER_SELECTION_REFUSAL second-binding-changed")
                return False
            print("PACKAGED_CHOOSER_SELECTION_REOBSERVE one read-only capture after absent local glyph")
            refusal=observe(after.with_name("selected-again.png"))
        if refusal is not None:
            print("PACKAGED_CHOOSER_SELECTION_REFUSAL " + refusal)
            return False
        unchanged = bool(self.dialog() and self.exact_long_fixture(path)
                         and self.desktop.front(patience=5)[0] == self.window)
        if not unchanged: print("PACKAGED_CHOOSER_SELECTION_REFUSAL final-binding-changed")
        return unchanged

    def confirm_long_path(self, path, name):
        # Keep the original AX positive path where supported. If focused AX
        # data is unavailable, only positive visible evidence and an exact
        # native copy roundtrip can establish readiness/input.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            baseline_file = root / "chooser.png"
            baseline_captured = self.desktop.screenshot(self.window, baseline_file)
            before_windows = self.desktop.windows(self.window)
            before_shape = self.desktop.sheet_shape(self.window)
            before = self.desktop.focused_field(self.window)
            self.hand([GO_TO])
            observed = self.desktop.focused_field(self.window)
            modal_windows = self.desktop.windows(self.window)
            modal_shape = self.desktop.sheet_shape(self.window)
            # A real nested-sheet increment can establish native readiness
            # without an unsupported focused-field query. It is followed by
            # exact clipboard path confirmation, not assumed to be focus.
            sheet_ready = bool(before_shape and modal_shape and
                               sum(map(int,re.findall(r"\d+", modal_shape))) == sum(map(int,re.findall(r"\d+", before_shape))) + 1)
            ax_ready = bool(observed and observed.startswith("field:") and observed != before)
            modal_file = root / "go-to.png"
            modal_captured = self.desktop.screenshot(self.window, modal_file)
            visual_ready = False
            modal_rows = None
            readiness_rows = []  # At most the two existing foreground-checked OCR frames.
            if not ax_ready and not sheet_ready and modal_captured:
                # The Go To shortcut has already been sent exactly once.
                # One additional read-only screenshot may settle an empty
                # placeholder; do not recapture after foreground loss, and
                # never send the path when neither frame has exact evidence.
                for attempt in range(2):
                    self.need(self.desktop.front(patience=5)[0] == self.window,
                              "The Go To Folder field lost foreground before OCR.")
                    modal_rows = self.desktop.vision(modal_file)
                    self.need(self.desktop.front(patience=5)[0] == self.window,
                              "The Go To Folder field lost foreground during OCR.")
                    readiness_rows.append(modal_rows)
                    if go_to_visible(modal_rows):
                        visual_ready = True
                        break
                    if attempt == 0:
                        time.sleep(.25)
                        self.need(self.desktop.front(patience=5)[0] == self.window,
                                  "The Go To Folder field lost foreground before recapture.")
                        modal_captured = self.desktop.screenshot(self.window, modal_file)
                        if not modal_captured:
                            break
            if not (ax_ready or sheet_ready or visual_ready):
                # Refusal remains the original gate below. Do not query the
                # desktop, recapture, replay a key, or print any raw value.
                # Optional diagnostics (including a failed log sink) cannot
                # replace or alter an acceptance/refusal decision.
                try:
                    first = readiness_summary(readiness_rows[0]) if readiness_rows else "unavailable"
                    recapture = readiness_summary(readiness_rows[1]) if len(readiness_rows) == 2 else "unavailable"
                    print("PACKAGED_CHOOSER_READINESS_REFUSAL first=" + first +
                          " recapture=" + recapture + " " + readiness_refusal_flags(
                              before, observed, before_shape, modal_shape, before_windows,
                              modal_windows, baseline_captured, modal_captured, ax_ready, sheet_ready))
                except Exception:
                    pass
            self.need(ax_ready or sheet_ready or visual_ready, "The Go To Folder field did not take focus or show its exact placeholder.")
            self.need(self.desktop.front(patience=5)[0] == self.window,
                      "The Go To Folder field lost foreground before typing the fixture path.")
            print("PACKAGED_CHOOSER_READINESS " + ("AX field" if ax_ready else "native sheet increment" if sheet_ready else "actual screenshot OCR"))
            self.hand([f'keystroke "{path}"'])
            value = self.desktop.focused_field(self.window)
            exact_ax = value == "field:" + path
            print("PACKAGED_CHOOSER_FOCUS_AFTER_INPUT " + focus_observation(value, path))
            if not exact_ax:
                # A unique sentinel is written only to the disposable
                # clipboard, never to the chooser. Real keyboard copy must
                # replace it with the exact typed fixture path.
                sentinel = "liminal-chooser-" + uuid.uuid4().hex
                try:
                    self.need(self.desktop.copy_sentinel(sentinel), "The native test clipboard sentinel did not arrive.")
                    self.hand([SELECT_ALL, COPY])
                    self.settled_copy(path, sentinel)
                except (clipboard.Trouble, OSError, UnicodeDecodeError, subprocess.TimeoutExpired) as error:
                    self.need(False, f"Native test clipboard unavailable: {error}")
                print("PACKAGED_CHOOSER_PATH verified exact copied fixture path")
            else:
                print("PACKAGED_CHOOSER_PATH verified exact AX fixture path")
            self.shot(f"{name} - before path confirmation")
            self.hand(["key code 36"])
            # No replay of the first Return. Field focus moving is not proof
            # that a sheet closed. Require real window/sheet structure
            # returning to that of the original chooser or positive visuals.
            def accepted():
                if self.gone():
                    return True  # App accepted without requiring a second Return.
                now = self.desktop.windows(self.window)
                shape = self.desktop.sheet_shape(self.window)
                reverted = ((before_windows and modal_windows and before_windows != modal_windows and now == before_windows)
                            or (before_shape and modal_shape and before_shape != modal_shape and shape == before_shape))
                return bool(reverted and self.dialog())

            if not self.until(self.again, accepted):
                # Visual fallback only if modal was positively observed, the
                # actual chooser is still open, and the same control has
                # demonstrably lost modal dimming with filename/Open visible.
                after_file = root / "accepted.png"
                modal_rows = modal_rows if visual_ready else self.desktop.vision(modal_file) if modal_captured else None
                captured = (baseline_captured and go_to_visible(modal_rows) and self.dialog()
                            and self.desktop.screenshot(self.window, after_file))
                visual = (captured and visual_sheet_gone(self.desktop.vision(baseline_file),
                                                         modal_rows,
                                                         self.desktop.vision(after_file), Path(path).name))
                selected = False
                if not captured:
                    print("PACKAGED_CHOOSER_SELECTION_REFUSAL precondition-unavailable"
                          + " baseline=" + str(bool(baseline_captured)).lower()
                          + " modal=" + str(bool(go_to_visible(modal_rows))).lower())
                if captured and not visual:
                    selected = self.selected_long_transition(baseline_file, modal_file, after_file, path)
                self.need(visual or selected, "Go To Folder did not accept the exact fixture path (no positive sheet transition).")
                print("PACKAGED_CHOOSER_ACCEPTED " + ("actual screenshot selected long file" if selected
                                                     else "actual screenshot modal transition"))
                if selected:
                    # A freshly confirmed active Open is acted on once. The
                    # outer chosen journey still requires the chooser to close
                    # and the exact persisted profile; do not repeat this key.
                    self.shot(name)
                    self.need(self.desktop.front(patience=5)[0] == self.window
                              and self.dialog() and self.exact_long_fixture(path),
                              "The selected file changed before its final Return.")
                    self.hand(["key code 36"])
                    return
            else:
                print("PACKAGED_CHOOSER_ACCEPTED native transition")
            if not self.gone():
                self.shot(name)
                self.finish("key code 36")

    def back(self):
        self.forward()

    def send(self, step):
        if "asks" in step and self.chooser is None:
            self.alone = self.desktop.baseline_windows(self.window)
            self.need(self.alone, f"System Events did not say what windows the app has: {self.desktop.why}")
        super().send(step)


def on_mac(kind):
    """A Windows desk on a Mac: its own way with a step first, then this file's keys and folders."""
    if kind is journeys.Desk:
        return Desk
    return type(kind.__name__, ((Chooser,) if issubclass(kind, chosen.Chooser) else ()) + (kind, Desk), {"__doc__": kind.__doc__})


def table():
    """Every journey: its rule, how many of its steps save, what its last line tells, its desk on a Mac and its runs."""
    made = {}
    # The ones that work the Mac's own chooser go first, so that a chooser they do not know shows early.
    for module in (chosen, several, folder, wide, full, sought, brought, rooms, journeys, clock, traveler, handoff, busy, silent, evidence, story, lab, factions, case, guides, nights, flows, life, wings, teams, costs, pasted):
        for word, (rule, saves, told, *own) in module.JOURNEYS.items():
            kind, parts = own or (journeys.Desk, ("first", "restart", ""))
            native = on_mac(kind)
            guarded = work_desk(native) if word == "work" else busy_desk(native) if word == "busy" else native
            made[word] = (rule, saves, told, guarded, parts)
    return made


JOURNEYS = table()


@contextlib.contextmanager
def model(kind):
    """The stand-in model of a journey that has one, up from the start unless the journey starts it itself."""
    if not issubclass(kind, traveler.Quarters):
        yield
        return
    kind.model = stand_in = StandIn(hold=True)
    if issubclass(kind, silence.Alone):
        stand_in.alone()
    else:
        stand_in.start()
    try:
        yield
    finally:
        stand_in.stop()


def may_be_a_slip(wrong):
    """Whether a failed journey may be carried once more: not where the app was at fault whatever keys arrived."""
    return not any(words in wrong for words in APP_FAULTS) and not re.search(r"^exit code (?!None)", wrong, re.MULTILINE)


def carried(app, word):
    """Carry one journey. Returns what went wrong, told in the log, or ""."""
    try:
        with model(JOURNEYS[word][3]):
            journeys.carry(app, word, Mac(maximized=word in ("work", "busy")), JOURNEYS)
    except AssertionError as wrong:
        print(f"PACKAGED_JOURNEY_FAILED {word}: {wrong}")
        sys.stdout.flush()
        return str(wrong) or "It did not say what."
    return ""


def keep_pictures(word):
    """The first try's pictures under a name of their own, since the second one numbers its own from one again."""
    for path in sorted(Path(journeys.SHOTS).glob(f"{word}-*.png")) if journeys.SHOTS else []:
        path.rename(path.with_name(f"first-try-{path.name}"))


def main():
    stopped = refusal(sys.platform, os.environ.get("LIMINAL_DISPOSABLE_DESKTOP"), sys.argv[1:], time.localtime().tm_gmtoff, JOURNEYS)
    if stopped:
        raise SystemExit(stopped)
    words = sys.argv[2:] or list(JOURNEYS)
    for word in words:
        rule, _saves, _told, kind, _parts = JOURNEYS[word]
        for step in rule.FIXTURE["first"] + rule.FIXTURE["restart"]:
            for events in kind.presses(rule, step):
                command(events)  # A key this run cannot press stops it before the app starts.
    if journeys.SHOTS:
        Path(journeys.SHOTS).mkdir(parents=True, exist_ok=True)
    app = str(Path(sys.argv[1]).resolve())
    failed, again = [], []
    for word in words:
        wrong = carried(app, word)
        if wrong and may_be_a_slip(wrong) and len(again) < SECOND_TRIES:
            again.append(word)
            print(f"PACKAGED_JOURNEY_SECOND_TRY {word}: {len(again)} of at most {SECOND_TRIES} in this run")
            keep_pictures(word)
            wrong = carried(app, word)
        if wrong:
            failed.append(word)
    slipped = [word for word in again if word not in failed]
    if slipped:
        # GitHub shows such a line on the run's own page, so that a run is not taken for one without a fault.
        print("::warning title=Mac key journeys::Passed only at the second try: " + ", ".join(slipped) + ". What went wrong the first time is in the log.")
        sys.stdout.flush()
    if failed:
        raise SystemExit("These journeys failed: " + ", ".join(failed))


if __name__ == "__main__":
    main()
