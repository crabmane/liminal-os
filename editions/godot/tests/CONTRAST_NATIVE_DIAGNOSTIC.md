# Native contrast frame-change evidence (unresolved)

On PR #227 head `98bdef1734a62f48caa874eb62321d68c97ba78d`,
[macOS Intel other-system job 160152738245](https://github.com/crabmane/liminal-os/actions/jobs/160152738245)
reported all four cross-machine archives byte-identical, 20 comparison tests
and 11 contrast display unit tests passing. The source desktop contrast test
then rejected the first Comfort and display screen, whose record was
`{"name":"comfort and display","rewrapped":true,"texts":47}`. No subsequent
screen was flagged. This is not a passed contrast gate.

The existing flag means the first ordinary frame and the frame after the
transparent-text/full-text theme round trip differ by at least one byte.
The next round trip agreed, so the stage could perform its existing
contrast measurement, but the driver correctly rejected the first difference.
The log does not say where those pixels changed or whether any Control
changed geometry. The prior Comfort/Update Center reserved scrollbar gutter
fix is already in this exact tree, with an existing headless geometry
rehearsal. The application's native focus-in notification also updates the
clock independently of the timer stopped by the test. A late focus event,
a real reflow, and changed first-time rasterization remain distinct
hypotheses; none is confirmed by this log.

The diagnostic fixture now reproduces the focus/clock mechanism on the real
Station: stop the Station Timer, capture its real formatted system-clock
label, wait up to three seconds for the system-clock second to change,
confirm the stopped timer left the old label in place, then deliver the
application-focus-in notification. The label immediately updates to the
current system clock. That proves a separate label-update path exists; it
does not prove that a native focus notification occurred between either of
the recorded Intel captures, nor that any particular rendered pixel changed.
The fixture supplies two synthetic images only for the changed-pixel math.
There is no existing injectable time source in `Station._set_time()`;
it directly calls `Time.get_time_dict_from_system()` and updates the
formatted label and map phase. No clock source or production clock behavior
is modified, and the contrast stage is not changed to freeze or replace the
label. The other time-dependent settings and all native checks remain intact.

The diagnostic candidate retains the original byte-exact stability,
screen/text coverage, and contrast assertions. It does not warm the screen,
retry a failed check or excuse a difference. On the original mismatch it
reports changed-pixel count and bounding rectangle, actual visible Control
rectangles and scroll state (up to eight changed controls plus total count),
window/GUI focus, clock text and page index. It retains up to four mismatch
records per screen in the existing JSON report, also logging each retained
record so a later stage failure cannot discard the only explanation. The
diagnostics do not prove text reflow, focus or rasterization. A change wholly
inside one unchanged Control rectangle may still be real. The driver must
continue rejecting this screen if any difference occurs.

Validation: source import and the diagnostic test on Godot 4.8 headless
Linux, and all 11 contrast display Python tests. The diagnostic fixture uses
real Image buffers and actual headless Control geometry, including a changed
clock and a new visible Control; it is not a native screenshot/contrast pass.
Run it in a disposable profile:

```sh
profile=$(mktemp -d)
XDG_DATA_HOME="$profile" XDG_CONFIG_HOME="$profile" XDG_CACHE_HOME="$profile" \
  godot --headless --path editions/godot --script res://tests/contrast_diagnostic_smoke.gd
python3 -m unittest discover -s editions/godot/tests -p test_contrast_displays.py
```

No native Mac display or Xvfb was available in this environment. No hosted
rerun, merge, package or release is authorized by this diagnostic. Use a
separately agreed exact candidate check on actual native rendering to gather
the evidence before changing product layout or the gate.

## Test fixture is source-only

All four existing 2D export presets explicitly exclude just
`tests/contrast_diagnostic_smoke.gd`. The historic packaged rehearsals,
including the original contrast stage/fill and screen-reader stage, are
unchanged. No workflow invokes the new diagnostic fixture in a packaged
application. It remains runnable against the source project as above.

Verified with the installed Godot 4.8 editor against a fresh tracked-source
archive: a Linux x64 baseline resource ZIP without the exclusion contained
479 members, including the new fixture's compiled `.gdc` and `.gd.remap`.
After adding the exact exclusion, each of Linux x64, Linux ARM64, Windows
x64 and macOS resource ZIP exports contained 477 members: just those two
fixture members were absent, all 288 historic test members were retained
byte-for-byte, all other members were unchanged except the UID cache, and
all ZIP CRC checks passed. A separate actual PCK export and mount for each
preset confirmed the fixture was unavailable even via ResourceLoader
remapping while the three historic contrast/fill/screen-reader scripts were
still present. This used local editor resource-pack exports, not platform
application templates, native packages or cross-machine verification.
The source diagnostic fixture was then rerun successfully. The contrast
display Python suite now has 12 passing tests including the exact preset
exclusion check. Native contrast is still unresolved.
