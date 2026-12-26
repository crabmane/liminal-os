# POOLNET packaged Linux drawing-counter readiness (source correction)

PR #227 exact head `29cd75ecfcc85d06019137ddc90a3045c065719f`,
[Linux x64 job 160202215338](https://github.com/crabmane/liminal-os/actions/jobs/160202215338),
25 December 2026. The counter passed its own real-X11 calibration:
30 full-window and 10 half-window draws, exactly 40 rectangles and 35
whole-window equivalents, then zero. The packaged app had started,
its process was alive, and no X error had been recorded, but the test
stopped at the original initial-visibility assertion
("The app's window was not wholly in view when the counting began.").
No packaged mall or POOLNET CPU/drawing reading was reported. This job
did not establish whether the actual app was partly obscured/outside
the screen or the observer saw a concurrent draw. Earlier route, keys,
clipboard and Wayland checks do not substitute for this failed gate.

The observer registers X DAMAGE with RawRectangles and immediately
drains its event queue. The previous condition required the complete
first drain to contain exactly one rectangle equivalent to a whole
window. On a live mall the server's initial visible-region report
could be followed by another client's drawing report before the
observer drained the queue. The actual initial event transcript is
not in the failure log; that race is plausible, not the confirmed
cause. The X server protocol permits an observer connection to grab
the server and temporarily prevent request processing for other
connections. See the official
[X DAMAGE protocol](https://www.x.org/releases/current/doc/damageproto/damageproto.txt)
and [X11 protocol](https://www.x.org/releases/current/doc/xproto/x11protocol.pdf)
(GrabServer/UngrabServer).

The source candidate isolates only observer registration: grab the
disposable X server, synchronize, capture drawable/root geometry and
the advertised PID, create DAMAGE, drain its initial report, then
ungrab and synchronize in a finally block. If registration fails,
close the observer connection too. The original exact one-rectangle,
one-full-window condition is unchanged. No grab or pause occurs in
any measured interval. A bounded premeasurement readiness loop (up
to five seconds / 51 probes on the responsive display) requires
multiple stable, whole-visible observations of the same actual
drawable, root bounds and PID. The test already obtained the window
using the launched process PID, and checks the real process remains
alive throughout readiness. Short readiness probes never contribute
a CPU/drawing result; the final counter is retained for the original
five-state route. Geometry and PID are checked before and after each
of the original three measured intervals per state and logged with
its state/reading count. A mismatch fails; no measurement is retried.
The advertised X PID is a fixture identity check, not security
attestation. The original initial visible-region check remains
necessary for coverage; geometry alone does not prove lack of
occlusion throughout a sample.

No product layout, render policy, fixture keys, state transitions,
sample length, calibration values, CPU/drawing threshold, saved
profile assertion or result arithmetic is altered. The existing
"under half the mall" criteria and zero-mall failures remain exact.

Local verification: deterministic source tests model an extra
interleaved rectangle and confirm grab/ungrab ordering, strict
initial-count refusal, exception cleanup and stable-bound/PID
readiness including permanent clipping. The existing cross-platform
POOLNET expectation and reading unit tests remain intact. The new
optional real-X11 fixture deliberately interleaves a separate
client's full-window drawing between the old registration and read,
then exercises partial cover, clipping, moving into view while
another client paints, exact initial report under the short grab and
actual subsequent paints. The existing calibrator still requires its
exact own full/half rectangle totals, including oversized-window
refusal.

Neither Xvfb nor xdotool was available locally. The attempt to start
a private cookie-authorized dummy Xorg with TCP disabled failed to
bind its local/Unix listener in the restricted environment. The two
real-display tests are unavailable locally, not passed, and the new
real-X11 fixture must run on the hosted candidate. The packaged Linux
x64 and ARM64 job now executes it as a required direct CLI command,
after the pinned X DAMAGE dependency fetch and library path setup,
immediately before the packaged POOLNET route. It does not depend on
the optional native unittest or skip if the library is missing.
A failing fixture stops the existing fail-closed shell step. No hosted
rerun or native performance result is asserted by this source correction.
