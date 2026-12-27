# Intel selected-long-file observation — 2026-12-27

PR #227 head b1a2d6eea26cc7ee58ba02820f04731f56b1df6d, job
160969569927, run 52056956418, Chosen run 1 step 8. The native log confirms
the copied fixture path, then records
`PACKAGED_CHOOSER_SELECTION_REFUSAL band-local-filename-not-unique`.
The reduced diagnostic JPEG (14 chunks, 800x450, SHA-256
6cb618361eb4c66e74fa90794f0bba5cb91d35298e91b293cab5ad2ec0fb93c0)
visibly shows selected long.txt and enabled Open. A simple sRGB blue mask
on the reduced JPEG located a single contiguous list-row band x368–456,
y169–179 (928/979 mask pixels); the Open button is separate. Offline
enlarged Tesseract crops did not return exact filename on these lossy pixels.
Neither original Vision results nor exact rejected witness counts were retained.
The old category combined an empty local list and multiple exact local
observations; this evidence does not establish which occurred.

The localized observer now preserves even low-confidence name observations
as refusal evidence, and distinguishes entirely absent, weak/conflicting,
and multiple name witnesses. Crop, context, image construction, provider, Vision and missing top candidate
failures are reported as unavailable (the Swift mode exits nonzero), never as
empty observations. Successful completion of both local filename passes and
the title pass is explicitly attested by the observer; missing, false or
non-boolean status never authorizes absent-only recapture. Only a completely
absent witness after the
original modal/footer/color/geometry and exact local toolbar gates, with no
contradictory broad name or title, permits one read-only recapture. Existing
credible gray preview evidence must be separated even from the whole
blue band. A second frame must independently satisfy every original positive
proof requirement with unchanged exact fixture bytes/path, same foreground
process and open native chooser. No extra chooser focus key, path typing,
Go To, Return or application action is permitted. Any weak/conflicting,
duplicate, malformed or displaced evidence refuses without the recapture;
a second absence also refuses. No threshold was reduced.

The synthetic driver tests exercise the absent/recovered path and negative
weak, duplicate, conflicting, out-of-band, broad conflict, modal, title,
fixture and foreground conditions; they assert exactly one recapture at
most and no key sent. The actual Linux headless Chosen source journey passed:
169 presses, two saves, four chosen and one cancelled. Native Vision/Swift
compilation, actual macOS screenshot results and any successful native
rehearsal remain unverified. This is a source candidate only.
