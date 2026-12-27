# Intel macOS chosen-file test-only candidate

Exact base: 80e468121d92d59c02b735e5decbb234b211ad28.
GitHub Actions Intel macOS job 160100838642, 25 Dec 2026:
chosen, run 1, step 8, choose long.txt: The Go To Folder field did not take focus.
The saved synthetic screenshot shows the native open chooser and nested Go To
Folder field visibly presented, empty, while the app had been frontmost.
Later log entries show System Events refusing a window query with assistive
access error -1728. No valid focus or path-entry evidence was returned for this
specific step, so this does not establish a product selection failure.
Other journeys (including pasted) passed in that job. Earlier f73c25f failure
showed an entered path still in the Go To Folder sheet; exact cause of
intermittent native key delivery is unproved.

Candidate changes only the test driver for chosen/choose long.txt. It records
the ordinary chooser's actual native structure and screen first, sends Go To
once, requires positive evidence (focused path field, native nested-sheet
increment, or full-resolution screenshot with a confident centered Go to
Folder OCR line). It types the exact fixture path. If exact AX field value
cannot be observed, it seeds the disposable clipboard with a unique unrelated
sentinel and uses actual Cmd+A/C keypresses, requiring an exact native path
readback replacing that sentinel. It does not paste the path or retry an
ambiguous keystroke. The first Return is separate and never replayed. Return
of native window/sheet structure to that of the ordinary chooser is positive
evidence. Alternatively, actual screenshot OCR must show exact filename and
Open, the same positional Cancel control must lose observed modal dimming
compared against the original and modal snapshots, and the original native
chooser must still be open. Missing OCR, duplicate control, uncertain visual
comparison or unsupported native queries are not success. Only then is a
final Return sent under existing chooser-close rules. Existing full profile,
file bytes, focus/story source fixture and refusal assertions are unchanged.
If the chooser closes on the first Return, normal exact profile/fixture rules
still apply.

The visual helper uses Apple's documented Vision VNRecognizeTextRequest and
CoreGraphics on screenshots already supported by the disposable test desktop:
https://developer.apple.com/documentation/vision/vnrecognizetextrequest
It is a test-only Swift script, no settings changes or additional services.
Native OCR, actual sheet-shape availability and luminance thresholds are
unverified on this Linux development machine. The recorded downsampled
failure image was visually inspected; there is no actual positive post-Return
screenshot in this evidence, and no claim that its reduced resolution is
adequate for OCR. Mocked native observations test refusal for unavailable,
wrong, stale sentinel, modal still present, dimmed control, wrong geometry
and missing filename evidence. They cannot prove the Swift helper compiles or
recognizes the live Mac screen, or that Cmd+A/C works in its picker. A targeted
real Mac run is required before relying on this candidate; if it cannot
establish positive observations, do not weaken the gate or claim success.

Local verification: existing and added macOS-driver/expected fixture tests,
headless Godot chosen and pasted source journeys. No real Mac, installer,
physical input, screen reader, signing, Gatekeeper, or native inference was
tested by these local tests.

## Bounded fresh clipboard observation (follow-up to exact 29cd75e)

Intel macOS packaged-smoke job 160202215325, exact candidate
`29cd75ecfcc85d06019137ddc90a3045c065719f`, failed chosen/run 1/step 8
(`choose long.txt`) with "The Go To Folder field did not contain the exact
fixture path." The actual synthetic fixture screenshot showed a visible
Go To Folder field, horizontally clipped, and a highlighted suggestion.
It does not demonstrate the exact path bytes, who received the prior copy,
or publication of the clipboard value. Other native journeys and the
clipboard rehearsal passed on that job. We do not know whether it was a
settlement delay, a focus issue, an incorrectly entered path, or another
native cause.

The existing candidate required one immediate clipboard read after sending
the actual Cmd+A/C pair once. This follow-up keeps every positive-readiness,
exact path, native transition, chooser-close, file-content and saved-profile
assertion. The only new observation is bounded settlement of the native
copy already sent. For **at most 3 seconds and 12 reads**, the driver's
native frontmost process query must positively identify the same launched
app PID immediately before and after each read. Each native query and
pbpaste call receives only the remaining monotonic budget. A read of the
exact unique test sentinel or zero bytes may be followed by another
observation; no other value may. A wrong nonempty value (including a suffix,
case, whitespace, different sentinel or non-UTF-8 bytes) fails immediately.
The exact fixture ASCII bytes must match without trimming, decoding guesses
or normalization, before the same deadline. Unavailable native access,
foreground loss, exhausted time or read count cannot pass. No path key,
select-all, copy or paste is sent again by this new observation. A Return
is still prohibited without exact confirmation; the existing positive
native sheet transition and actual end-of-chooser/profile rules remain.

The source tests explicitly model delayed publication of the exact native
copy (old sentinel, zero bytes, then exact path), refuse every wrong byte
sequence immediately even if an exact value would follow, refuse PID changes
on either side of a read, refuse an exact value returned after the deadline,
and cap even a frozen test-clock at 12 reads. The whole visual fallback
fixture proves that the delayed observation sends the same one key sequence
as a first-read match. The original single-read implementation did not permit
this fixture to settle. These are synthetic native-observation regressions,
not evidence of actual hosted Mac clipboard timing. The local headless
chosen/pasted source scene runs are separate from native evidence. A fresh
exact-head native run remains required; no accessibility permission,
Gatekeeper setting, Product code, measurement, native criteria or fixture
bytes were changed.

## Centered placeholder observation (a024d8c follow-up)

Intel macOS job 160533142413 on PR227 exact a024d8c failed only
chosen/run 1/step 8 (choose long.txt), reporting that the Go To Folder field
did not take focus or show its exact placeholder. Its actual 800×450
diagnostic screenshot visually shows the empty nested Go To Folder field in
front of the dimmed chooser. The faint placeholder begins around x310/y176
in that reduced frame. This is evidence that the modal appeared, not that
native OCR recognized it, that the intended field held focus, or that any
path was copied. The other 21 checks, later POOLNET and clipboard rehearsal
passed in that job. The earlier exact-copy and post-Return gates remain.

For a full-resolution screenshot with no existing exact, confident, centered
placeholder, the test-only Vision helper performs one additional accurate
recognition pass on its central half, enlarged by at most 3× and capped at
2400 pixels along an axis. It contributes only an exact Go to Folder label,
using the original crop's geometry to map the coordinates back to the original
frame. It does not contribute Cancel, Open, filename or brightness evidence.
The existing exact text, 0.65 confidence and strict centered coordinate tests
are unchanged. No OCR confidence, luminance or path equality thresholds are
lowered. This is a second reading of actual screenshot pixels, not a fabricated
native result.

If the first captured modal screenshot still does not positively identify the
placeholder and native AX/sheet positives are absent, the driver may wait
0.25 seconds and capture one fresh screenshot. It requires positive same-app
foreground observations before/after OCR, before recapture and before any
path typing. A failed screenshot or foreground check terminates the visual
fallback; the driver never sends another Go To shortcut, retypes, or sends
Return until the existing exact path confirmation allows it. Each native
screenshot and OCR operation retains its existing subprocess timeout, and
the additional foreground observations use five-second bounds. The same
positive modal rows are retained for any later visual acceptance check.

The source driver suite passes all 59 tests, including the late-readiness
fixture and refusal of wrong, missing, weak, off-center, unavailable and
foreground-lost observations. These tests use synthetic native observations;
they do not prove the Swift helper compiles or that the live Intel Mac
recognizes the tiny placeholder. The actual downsampled diagnostic was
visually inspected only. A new exact-head native run is necessary.
No app implementation, fixture path, AX eligibility, test threshold, native
settings, or expected saved-profile/file evidence was relaxed.

## Canonical disposable fixture spelling and refusal diagnostics (fb54309 follow-up)

Actual Intel macOS PR227 job [160579646778](https://github.com/crabmane/liminal-os/actions/runs/51933865457/job/160579646778)
checked out test head fb54309bfbaa43e803de0647bdcd473fbb4365ac under synthetic merge 1cffb5a.
The log reached `PACKAGED_CHOOSER_READINESS actual screenshot OCR` before
chosen/run 1/step 8 (`choose long.txt`) refused the exact fixture path.
The 13 actual `chosen-failed.jpg` log chunks reconstruct an 800×450 JPEG,
SHA-256 `ce4028581ed3a0048112f7765e1e177ebdbcb6cae397f00da7262a13cda1c049`.
The screenshot shows a populated, horizontally clipped Go To Folder field
ending in `/files/long.txt`, and a blue-highlighted autocomplete breadcrumb
beginning with the system's private-var directory; the underlying chooser
is still dimmed. This confirms neither the exact input nor what received
Cmd+A/C. It could reflect focus on the suggestion, an OS path alias, or
another cause. The old failure message did not classify the returned bytes;
actual copied bytes and focused AX state are unknown. Other 21 CI checks
passed; this is not a proven product failure or successful native selection.

The old shared journey creates a temporary directory with
`tempfile.mkdtemp`, passes `Path(tmp)` to the desk without resolving it,
then creates `files` and sends the literal `str(self.files / step["file"])`.
On macOS the original directory may use the `/var` or `/tmp` spelling,
while a chooser suggestion displays its `/private` spelling. We know
the suggestion's displayed prefix from the image; the prior runner's
literal typed prefix was not recorded. For the Mac's **chosen** journey
only, the test desk now resolves the already-created fixture directory
strictly, checks that it is the same directory, and uses this canonical
folder for the same generated filenames. This is a deterministic input
preparation change, not normalization or alias acceptance of a returned
clipboard value. It does not change fixture bytes or the requested file,
and it may not fix a focus problem. Other journeys are unchanged.

The same existing one Go To keystroke, positive readiness, one deliberate
typed path, exact AX or clipboard comparison, process-ID checks, monotonic
3-second/12-read settlement, no repeated key, positive transition,
chooser-close and profile/file assertions remain. Canonical path bytes
are the requested and only accepted bytes. A wrong nonempty value still
fails immediately, even if it is a private-prefix alias, basename, file
URL or exact path followed by a newline. The newly added fixed-category
diagnostic reports original and resolved fixture spelling category,
focused AX observation category after typing, and terminal clipboard
mismatch category, relative length and read number. It logs no returned
clipboard bytes, hashes, path, file content, or unknown string. It does
not poll a mismatch or send additional keys. These observations help
distinguish a path spelling issue from a potentially misfocused copy in
a future exact-head authorized native run.

The source regression constructs the real dynamic Mac desk and fixture
using a disposable directory alias, verifies identical generated file
identity and bytes, and exercises exact readback plus immediate refusal of
alias/URL/basename/newline/wrong clipboard values. These are local source
tests on Linux, not a hosted Mac rerun or proof that the revised path
solves the native chooser failure. The remaining native release gate
remains unsuccessful until directly demonstrated.

## Active selected-file observation (72b194f follow-up)

Actual Intel macOS PR227 job [160619762355](https://github.com/crabmane/liminal-os/actions/runs/51946770859/job/160619762355) at exact head
`72b194f40518463c4c34c12e82e369c53d6edc5d` reached actual screenshot
readiness, unavailable focused AX, and **verified exact copied fixture path**.
It failed chosen/run 1/step 8, `choose long.txt`, with "Go To Folder did not
accept the exact fixture path (no positive sheet transition)." Its 14
`chosen-failed.jpg` log chunks reconstruct the 800×450, 29,689-byte JPEG,
SHA-256 `ca3035cc681be6e0b26719eccf1a4ef2e33991c4402c06e1cae8901696595f0b`.
The nested Go To Folder field is no longer visible; the actual Files
chooser displays long.txt as a blue selected list row, its preview and a
blue Open button. The screenshot cannot itself establish that the expected
native path was selected, that a subsequent Return would have closed it,
or which native/OCR transition observation was unavailable. The existing
exact-copy log independently proves only the preceding typed path. The
other 21 checks and subsequent native journeys passed.

The original native structure transition and luminance proof paths remain
unchanged. If both fail after the one exact typed/copied path and one first
Return, and there is already positive modal readiness, the test may now
observe one fresh screenshot of the same foreground PID. The existing
test-only Vision helper's separate fixed-label mode reads the original
baseline, modal and fresh screenshots with identical dimensions. The
center 70% crop is enlarged at most 3× with a 2400-pixel cap, actual OCR
boxes remapped to original coordinates. This mode recognizes only exact
Cancel/Open, Files/files, long.txt and Go to Folder labels; minimum
confidence remains 0.65. Exact baseline and post Cancel/Open rectangle
positions must agree within 0.015 screen coordinates on all four bounds;
the controls must be adjacent and horizontally aligned. The exact Files
folder toolbar must be above the exact long.txt selected list row, which
must be above and left of the Open button in the same chooser geometry.
The long.txt *blue list row*, not a gray preview caption, must be unique.
Open and that row must have strong blue backgrounds (at least 0.55
fraction using a bounded, fixed sRGB blue definition); the same regions
in the positively observed modal snapshot must be at most 0.25 blue and
increase by at least 0.30. Cancel must be non-blue (at most 0.10).
Visible Go to Folder placeholder, wrong label, missing/duplicate,
ambiguous dimensions, unstable control geometry or gray/inactive state
cannot establish this alternate proof. A missing modal label alone is not
a transition. The helper never logs screen labels, raw pixels or paths.

Independent manual-box sampling of the **reduced diagnostic JPEG** above
using an analogous 16×16 bilinear RGB sample produced blue fractions
selected row 1.0, Open 1.0, Cancel 0.0. Applying the same boxes to the
earlier fb54309 reduced modal JPEG (`ce402858…a049`) produced 0.0 for
all three. These are separate jobs, not a matched three-image sequence;
manual boxes and Pillow resampling do not establish native Vision output
or the production helper's exact pixel sampling. The only positive native
admission will be the actual fresh screenshot triple on the runner.

The alternate path also revalidates the actual canonical synthetic
fixture (no symlink/hardlink, regular file, 8193 exact expected bytes and
same descriptor/path identity) before and after the fresh observation,
with native same-PID observations before/after screenshot OCR and before
the guarded final key. Only one final Return follows the separately
confirmed selected row; it is not replayed even if the chooser remains
open. The existing outer chooser-close, exact profile, bytes and report
assertions remain mandatory. Nothing modifies application behavior,
fixture bytes, accessibility settings, test thresholds, user data or
other journeys. Missing or uncertain native evidence fails closed.

Local tests model exact active selection and refusals for wrong file/folder,
weak/missing/duplicate/displaced labels, gray or still-blue modal regions,
moved controls, bad file bytes/path, unavailable/changed foreground and
stale chooser. They verify the exact key count and no final Return on an
invalid selection. Linux cannot compile Apple Vision/CoreGraphics or test
native chooser behavior; actual macOS verification remains required.

## Second active selected-file observation (1179665 follow-up)

Actual Intel Mac Godot PR 227 job
[160790332942](https://github.com/crabmane/liminal-os/actions/runs/51999851670/job/160790332942)
at exact head `117966526ec75b066886fb777c519de72b595d4d`
failed the same chosen/run 1/step 8 transition after the log verified the
exact copied fixture path. The 14 screenshot chunks reconstruct an
800×450 29,466-byte JPEG SHA-256
`0304ae37f562ccfcc1f7ea033353ac5b50fed4b699b71838fc0d1b6a6edf471f`.
The actual native Files dialog again displays the selected blue long.txt
row and preview with a blue Open button, and no visible nested Go To
Folder sheet. This indicates the former positive observer may have
refused a valid state, not which specific predicate failed. The
previous diagnostic did not expose the observer's rejection category.
Neither screenshot proves the next Return would succeed.

The selected-file observer now examines the original center and narrowly
bounded toolbar, file-list and footer crops, all independently enlarged
at most 3× with a 2400px maximum; the baseline uses only the center and
footer views. Only fixed exact labels (the former set plus New Folder and
Show Options) and actual same-screen remapped bounds are emitted.
Cross-view repeated OCR boxes may coalesce only when all four edges
match within 0.006 and every contributing view is different; conflicting
color observations, disjoint duplicates and same-view duplicates cannot
become an unambiguous positive witness. Existing confidence, geometry
and active-vs-modal blue thresholds are unchanged.

The original stable Cancel/Open geometry proof still works. When the
baseline Open is unrecognized, a separate stronger footer anchor is
required: all THREE distinct controls New Folder, Show Options and
Cancel must be confidently recognized exactly once in both original
and current frames, with the same four-edge geometry within 0.015 and
distinct ordered positions on the same horizontal footer. A confident
moved, contradictory or duplicate baseline Open cannot use the alternate
anchor. In both cases the exact current Files toolbar, unique blue
long.txt list row and blue Open remain mandatory, including the prior
modal pixel comparison, non-blue Cancel, positive modal readiness,
actual unchanged fixture bytes/path, native dialog and foreground PID.
The exact selected-file return is still sent once only. Categorical
refusal reasons now identify missing/ambiguous anchors, blue state,
frame/binding/process failures without logging coordinates, screenshot
content, paths, clipboard text or arbitrary OCR strings.

Independent manual-box sampling of the latest reduced JPEG using an
analogous Pillow bilinear RGB 16×16 sample produced blue fractions:
selected long.txt list row 1.0, Open 0.99609375, Cancel 0, gray
long.txt preview 0, New Folder and Show Options 0. Approximate
normalized centers were (.4875,.6122), (.6781,.3622),
(.6375,.3611), (.6013,.4711), (.4000,.3611), (.4569,.3611);
Files toolbar center (.5056,.7189). This is after-frame geometry/color
evidence, not native Vision recognition or the matched baseline/modal
images, which remain unverified. The local tests exercise the alternate
anchor and original route, refuse missing/moved/ambiguous footer/Open,
wrong filename/folder, inactive/unchanged modal, distinct and same-view
duplicate labels, wrong exact fixture bytes, and foreground loss. These
are Linux-hosted test driver checks, not native Apple Vision compilation
or evidence that the native gate has passed.

Independent source review of the first correction reproduced three
fail-closed omissions: a duplicate recognized long.txt list row could
be filtered out because it was gray/unknown, a nearly overlapping
cross-view duplicate just outside the deduplication tolerance could do
the same, and a confident but out-of-region baseline Open could be
mistaken for no Open observation. The corrective verifier first validates
credible screen-coordinate evidence; any confident baseline Open that
does not satisfy required chooser geometry is contradictory. All credible
long.txt observations must satisfy geometry and are deduplicated before
selection; another same-name observation is allowed only if positively
non-blue and clearly separated to the right and below the selected row,
above the footer and within its rightmost boundary, as in the actual
preview. Unknown, overlapping or wrongly positioned same-name evidence
cannot be concealed by color filtering. Regression probes preserve the
actual selected-row/preview geometry and also verify the end-to-end
driver sends no final Return on either ambiguity.

### Three corrections after Intel run 51999851670

Exact previous head 117966526ec75b066886fb777c519de72b595d4d,
Intel job 160790332942 step 44 failed three journeys; 19 of 22
applicable checks passed, two Apple Silicon jobs canceled before setup.
No canceled job counted as passed or retried on the obsolete head.

* Chosen, long.txt: exact copied fixture path proved, but positive sheet
  transition missing. Actual failed screenshot 29,466 bytes SHA256
  0304ae37f562ccfcc1f7ea033353ac5b50fed4b699b71838fc0d1b6a6edf471f
  visibly contains the selected row and active Open. The screenshot is
  not itself evidence of the complete three-frame transition. Correction
  54c8e0fec6012aff36313028f0e61743dcedf4ec tree
  5d4d6c13051e37ae8d0811672a5a139c08752317 (reviewed preserved
  4dccd3c8305a6c3b3d5ee1bb7568372ff5fc7a4b) uses bounded OCR views and
  requires positive stable dialog controls, exact fixture identity and
  active selection. Independent probes found and then verified refusal
  of contradictory overlapping filename witnesses and out-of-region
  affirmative baseline Open; disjoint positively gray preview allowed
  only at checked geometry. No repeated confirmation key; 95/95
  author and independent macOS source tests.
* Brought, ask for a file: native accessibility observation denied
  (-1728) before any ask key, screenshot 32,037 bytes SHA256
  e4254404665ad1c9545becfb4df8a3d82b7528e5556c8bb32b240640c5ab814e
  shows Crew Quarters, no native chooser. Correction
  5d8b9b92d7eaae5e4a0fea84f013b506a80ec3eb preserved
  69c1e7d4b8f9b15d91a42ce7a6d662955a20c422 re-observes only the
  specific denied read, bounded to 20s/12, exact same foreground PID,
  named main and no sheets. Persistent denial, ambiguity or different
  window stops before the ask. No permission changes or alternative
  unverified chooser proof. Author94, independent111/111 related mocked.
* Work, queue task: screenshot 31,836 bytes SHA256
  123a1d66050cc7fdae1c74bcaeb1672c22eaee23f8068a3c6375b350bb1dc060
  actually shows Crew Quarters Local Identities, not the task form.
  Deliberately omitting the initial F6 in the disposable actual source
  scene reproduced that wrong route/no save, a plausible mechanism not
  forensic proof of the specific native key loss. Correction
  38a105772e4d5a42eee638d375386a8416b923a0 preserved
  cc5082fd77dbe3757770677b39d99300c17d59be establishes positive
  directory/command/form evidence, adds a true nonfocusable actual
  keyboard focus caption, requires exact title/queue focus and the
  typed title before submitting once. One non-saving F6 recovery
  only in positively observed unchanged initial Nexus; no Return or
  typing replay. Original fixture and save assertions unchanged.
  Author68 and independent84/84 related mocked; actual fixed compact
  viewport and lost-F6 test passed.

Exact combined source de10f00e3d8686cda8135d632d539e73a862e4b9
(tree ca065f52d253983256134d312f5df4a454c3f74f) preserves all parent
feature-specific files and both shared driver/test AST unions. Independent
91/91 mocked, actual Work209 keys/8 saves/day3, Chosen169/2, Brought307/5.
Root driver75/75, macOS-related116/116; broad Python all922 tests:
916 pass, 2 skips, 4 errors in unchanged Wayland socket creation due to
host AF_UNIX EPERM. Initial local source rehearsals saw host Fontconfig
write system font caches into the disposable XDG profile. Using an
external temporary Fontconfig cache (same system font configuration,
no source/test changes or removed profile assertions) all nine actual
source rehearsals passed: Work (including lost-F6/compact), Chosen,
Brought, Keys, Staff310/14, Busy287/8, Handoff261/9,
Traveler506/16, Silent215/6. Native Swift Vision compilation and the
actual hosted macOS result remain unverified; this evidence justifies
fresh exact-head CI, not merge or stable release. No skipped journey,
weakened threshold, permission bypass or mutation replay.

## Selected blue band and localized exact OCR (f181585 follow-up)

Actual Intel Mac Godot PR 227 job
[160844492979](https://github.com/crabmane/liminal-os/actions/runs/52017384519/job/160844492979)
at exact head `f181585e4d9cfdb8f43b50f36fa068165401f907`
again failed chosen/run 1/step 8 after the exact copied fixture path.
The new categorical log is **selected-row-or-folder-not-unique**.
Therefore the earlier stable original chooser footer and active Open
checks passed; the evidence was not a unique exact blue filename and
folder title. The category does not reveal whether the original broad
OCR missed one of those small labels or returned ambiguous boxes.
The actual reduced 800×450 screenshot SHA-256
`1bb9d447e5b65cc05d3ae6dbd4840a3922e840f6a4bdd0f1bc636852932f0c49`
still shows long.txt highlighted blue in the file list, its separate
gray preview, the Files title, and the blue Open control. These facts
do not independently prove native OCR or the subsequent Return.

An independent four-connected-component scan of that reduced diagnostic
JPEG with the unchanged sRGB threshold found exactly one central
horizontal blue band that meets the new bounded shape check:
x=368..455, y=169..178, normalized bounds left .460, right .570,
bottom .602222, top .624444; blue occupancy .951136 and analogous
16×16 RGB band sample .9921875. Manually bounded after-frame
samples: filename 1.0, Open .99609375, gray preview 0. No matched
original modal frame or Apple Vision output exists in this diagnostic.

The original structure/brightness/selection proofs are unchanged.
Only when the localized selection uniqueness category is reached,
after exact path transfer, one Return, positive modal readiness and
stable chooser footer/active Open gates, a second bounded Vision
observer may read the SAME fresh screenshot and prior modal frame.
It finds actual connected blue regions in a bounded center raster
(maximum 1600 pixels per dimension, up to 16 bands), verifies those
rectangles against the unmodified source screenshot, and crops actual
band geometry for localized exact OCR. The second crop inverts only
the source red channel (blue background becomes light, white glyphs
become dark); it does not draw or guess any text. Crops are enlarged
at most 6×, capped at 2400 pixels. The actual row and toolbar labels
must still be recognized with at least .65 confidence; no inferred
path/text, blank label, color-only selection or unknown/conflicting
recognized text is accepted. Only the fixed expected strings or a
closed contradictory category may leave the helper.

An unambiguous selected band in the file-list geometry must exhibit
at least .55 current blue and at most .25 prior modal blue, an
increase of at least .30, with the same thresholds on the actual
localized filename box. Its exact long.txt label and exact Files
title are separate observations; overlapping broader observations
must substantially overlap the localized glyph and come from
distinct views. A conflicting/unknown or disjoint broad selected
row, duplicate same-view, non-blue row, duplicate plausible bands,
wrong/ambiguous filename or title, misplaced crop, or weak/no actual
transition refuses; a clearly separate right-hand gray preview
may remain. All original dialog, active PID, fixture path and exact
bytes are still required before and after observation and before
the single final Return. The outside profile assertions are unchanged.
The actual f181 screenshot geometry motivates this observer; it is not
a hardcoded image or a substitute for real native OCR. Unit tests
construct the measured after-frame geometry with hypothetical OCR
and prior-frame values, and verify the wrong cases and exact no-replay
driver path. Linux cannot compile or execute Apple Vision/CoreGraphics;
the native gate remains blocked until a fresh exact-head Mac run.


## Intel Chosen pre-input readiness refusal diagnostics (source only)

Exact PR #227 head `997ff5c36412746f3c1ab9c4566f073d267d3643`, tree
`612b6838c1ecb3d1170510d06d72498b21dbd30f`, Intel job `161154624708`
refused before fixture input: "The Go To Folder field did not take focus
or show its exact placeholder." The later failure JPEG is not the same
OCR frame and offline OCR cannot establish exact positive current-field
readiness. No acceptance repair is proven. Keep the existing AX-focus,
nested-sheet and exact centered OCR gates, foreground checks, capture
budget and no-replay input logic unchanged.

On that original final refusal only, the Python driver now categorizes
the first and optional recaptured OCR rows already read with the
existing foreground checks: `unavailable`, `empty`, `no-exact`,
`exact-centered`, `exact-outside-center`, or `exact-weak-or-invalid`.
These fixed categories are conservative diagnostics only (malformed
unrelated rows unavailable; exact weak/invalid takes precedence).
Fixed booleans summarize existing screenshot availability, AX field
and sheet observation availability, focus-change/sheet-increment,
and window observation availability/change. No raw OCR text, coordinates,
path, mutable window title, unrelated count, new screenshot, native query,
or keyboard/clipboard action is emitted. Diagnostic classification or
log sink failure cannot alter the original refusal. The later readiness
positive outcome still uses the existing separate acceptance code.

This is Linux Python source/mock-driver validation only; no native Swift,
Vision, AX or actual Intel Chosen rerun/fix is claimed.

### Chosen fixture legibility refinement (source-only)

Intel hosted job 161203952610 on da49c533 confirmed Go To Folder
readiness and the exact copied synthetic path, then refused selection at
`band-local-filename-invalid-or-weak-other`. The optional pixel diagnosis
was unavailable or outside its existing scope. Neither the original
Vision misrecognition nor a positive replacement witness is proven.

The fixed oversize Chosen fixture is now `HUGEDATA.txt` instead of
`long.txt`: still exactly 8,193 ASCII bytes of the same content, same
.txt filter, select/read/refuse/delete/restart path. The longer uppercase
synthetic basename is an attempt to improve native OCR legibility; it
is not an alias, normalization, lower threshold, new path or proof of
success. The observer and Python verifier require that exact case and
filename. Mac, Windows, Linux and source rehearsal consume the same
fixture and expectations. The existing three shorter filenames and
cancel journey remain unchanged. Separate folder-search fixtures retain
their names.

The existing *optional* glyph diagnosis can report its deepest fixed
refusal stage, not raw OCR, paths, titles or coordinates. Stages describe
only the already observed data and existing disclosure binding, not why
native Vision produced its observations. No additional capture, input,
replay, acceptance path, relaxed threshold or disclosure is introduced.
A diagnosis or logging exception cannot replace the independent refusal.

Actual Linux headless Godot 4.8 source Chosen rehearsal: 169 key presses,
2 saves, 4 choices, 1 cancellation and 2 refusals; adjacent Brought:
307 presses, 5 saves, 4 choices, 1 cancellation and 2 refusals.
Source rehearsals substitute the chooser callback and do not validate
native macOS, Windows or Linux chooser behavior. Hosted native Chosen
must pass on the new exact source; this is not a demonstrated native
repair or a stable release qualification.

Mac driver/helper synthetic suite: 125/125. Shared packaged expectation
suite: 579/579 (including 20 Chosen tests). Wrong-case/old-name/misspelled
row and canonical fixture paths refuse; diagnostic category and
exception/log-sink cases retain refusal with one original capture and
zero sent keys. Swift/Vision native compilation and actual Mac OCR are
not tested here.

Independent review identified an inherited case-folded filename match
in the separate modal-dimming proof. This is distinct from the exact
selected-row witness. The filename now requires exact case on every
credible case-fold-equivalent row in this original proof; credible
conflicting case refuses too. Native control matching remains
case-insensitive, and brightness/position thresholds are unchanged.
Wrong-case/mixed-case/old-name fixtures with otherwise strong modal
dimming fail the real mocked chooser before a second Return; exact
HUGEDATA.txt still succeeds through the unchanged gate. No new native
observations, actions or source-scene behavior.

Corrected Mac helper/driver suite: 126/126 actual synthetic tests.
