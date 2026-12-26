# Phase 7 — Storyboard print/contact sheet

Executive Headquarters → Media Production Studio · Contact sheet → Open
Contact Sheet Desk uses the existing project workspace. First use Storyboard
Studio to create the project's owner-authored `storyboard.json`. Select that
project in Contact Sheet Desk and preview the derived shot cards. Every card
shows supplied shot/action/sound notes, calculated timeline and a clearly
labeled planning frame (no image or footage). The renderer uses safe DOM
text nodes for the visual approximation; inspect exact static HTML using
the literal source disclosure. Both source and output byte counts and
SHA-256 digests are displayed. Choose Create new contact sheet… and confirm
the native cancel-default prompt explicitly.

The result is a real `storyboard-contact-sheet.html` in the same existing
workspace. Open it locally in a browser or print using browser print controls.
It contains self-contained styles, semantic cards, print rules and the source
SHA-256. Nothing is published or sent to a third party. This is a text-based
creative planning layout, not rendered footage, generated images, an actual
video edit, a canon approval or evidence of AI execution. It does not
automatically open any file or print dialog. The source remains unchanged.
Only one fixed contact sheet per project is supported; existing files are
never overwritten or removed.

## Boundaries

- No new database, renderer paths, model/tool execution, publishing, or
  external communications. The selected organization/world/project scope,
  existing open Harness and private one-use review ticket are retained.
  Listing cannot open a missing Harness or start queued work.
- A shared internal fixed-name artifact reader was extracted from the
  campaign draft reviewer. The former campaign API retains its three
  original filenames, 64 KiB input limit, receipt schema and behavior. Only
  the new desk can read the additionally fixed `storyboard.json` (128 KiB).
  The reader refuses links, changed descriptors, unsafe text, invalid UTF-8
  and non-ordinary files. On Linux where available it pins each relative
  directory with a held descriptor; portable fallback keeps prior identity
  checks. File identity is kept privately (device, inode, modification and
  change timestamps).
- Canonical source schema validation reuses the existing storyboard producer:
  exact input keys, bounds, control/markup/detected-secret checks, 1–50 scenes,
  maximum 24 hours, recomputed timeline and exact canonical byte comparison,
  including schema, kind, keys, order and formatting. Extra or duplicate keys
  are refused by exact reserialization. Do not enter credentials or private
  information; detection is not a complete DLP guarantee.
- The output is deterministic escaped HTML, no JavaScript, links, external
  assets, fonts or active form, and an offline CSP. Both source and output
  are strictly capped at 128 KiB; a valid source whose escaped layout is
  larger is rejected rather than truncated.
- Native confirmation binds source digest, byte count, output digest, size
  and project. After confirmation the current world/Harness and workspace
  identities are rechecked and the source read again, with digest, identity
  and output bytes compared. Observed replacement/deletion/change refuses,
  including a different same-byte inode. No guarantee of atomicity with a
  concurrent adversary controlling the same OS account is made.
- The established shared exclusive project writer creates only the fixed
  new name, verifies readback and refuses existing names/links. No automatic
  cleanup after failed writes; a partial new file may remain, with no success
  recorded. All four native file-export confirmation prompts are mutually
  exclusive. Any attempted contact sheet save consumes its held ticket
  after the single-flight gate; cancellation requires a new preview.

## Evidence

Actual disposable project tests verify deterministic escaped printable HTML,
literal Unicode and markup escaping, canonical source integrity and timing,
invalid/oversize input and output, link/destination refusal, source unchanged,
exact source and output hashes, real workspace file and restart, native
confirmation callback cancellation, source mutation/deletion/replacement
after consent including same-byte replacement, cross-world rejection, no
opening missing runtime, ticket expiry on same-profile close/reopen,
all cross-export modal guards, no task/approval/event writes, actual rendered
HQ DOM route using safe text and file export. Existing campaign reader
substitution/race tests, caption, website, storyboard and recovery security
regressions pass. The focused group passed 33/33; offline core rehearsal
exited 0. Full source suite: 676 tests, 656 passed, 1 intended skip and 19 unchanged Discord AF_UNIX socket permission failures (host EPERM). This is not a full green result.

The existing native Electron acceptance rehearsal now exercises the actual
export route with its controlled dialog stand-in; this has not been run on
this host. No actual native/physical print, browser visual/accessibility
or live provider/media/rendering evidence is claimed. Complete creative
pipeline, external integration, shared canon and production packaging
remain outside this slice. See the integrated feature inventory and CI
status for release readiness.
