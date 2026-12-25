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
