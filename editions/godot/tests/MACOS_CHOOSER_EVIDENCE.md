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
