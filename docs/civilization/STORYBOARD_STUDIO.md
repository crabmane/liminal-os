# Phase 7 — Local Media storyboard planning

CROSSROADS already has its own Godot universe and versioned canon notebook,
with explicit approval and current-canon JSON copy. It has no shared writable
authority with Electron. This slice does not read, modify, or claim to approve
that canon; an owner can manually enter scene material they are entitled to use.

## How to use the working Electron path

Open an existing project in the current world's runtime, then Executive
Headquarters → Media Production Studio · Storyboard → Open Storyboard Studio.
Choose the project and enter an episode title. For each ordered scene specify
a whole positive duration in milliseconds, a shot label, action/dialogue,
and optional sound note. Add or remove scenes before review. The application
calculates cumulative start/end milliseconds from the supplied durations. It
does not infer timing from footage. Preview the exact JSON including calculated
timeline, byte count, and SHA-256, then choose Create new storyboard file…
and explicitly confirm the native cancel-default prompt. Cancelling writes
nothing. Edits invalidate the displayed preview; a new preview replaces the
held ticket, so approval requires another review.

The approved output is a real UTF-8 `storyboard.json`, new-file only, in
the selected existing project workspace. This versioned data-only JSON is
for manual production hand-off, with schema `liminal-storyboard/1`,
kind `owner-authored-planning-draft`, episode title, total duration,
and ordered scenes with number, startMs, endMs, durationMs, shot, action,
sound. It is not a rendered video, automatic episode generator, imported
canon, or evidence of an AI task. It remains available in the same workspace
after restart. One fixed file per project is intentionally supported;
existing files are never overwritten or removed by this desk.

## Boundaries

- Existing Harness project roster, exact active-world/Harness instance
  ticket, canonical workspace identity, and the shared project-export writer
  are reused. No parallel database or unrestricted file paths; the new fixed
  filename is explicitly allowlisted. The list does not open a Harness or
  dispatch queued tasks. The organization is still process-selected; the
  renderer cannot name a root or another organization's project.
- Strict input keys, 1–50 scenes, 24-hour total, bounded plain single-line
  strings, 128 KiB encoded cap, no markup/control characters or detected
  credential patterns. Pattern detection is not a general secret/DLP
  guarantee; do not enter private or credential data.
- A one-attempt preview ticket holds exact bytes/project identity in the
  privileged process; native confirmation displays project, scene count,
  duration, size and hash. A cancelled/failed save consumes its ticket.
  Revalidation follows confirmation; existing filenames (including links),
  redirected/replaced workspace identity and incomplete writes refuse.
  The three local file export confirmation prompts cannot overlap.
- The existing shared writer creates only a new exclusive file, verifies
  identity and readback, and does not delete a possibly substituted file
  after error. On Linux it anchors the opened directory identity using
  /proc/self/fd when available. Other platforms retain the existing
  canonical-path and identity checks; no guarantee against an adversary
  controlling the same OS account is made. A failed write may leave an
  incomplete new file for manual inspection and never reports success.
- No model/provider invocation, task or approval dispatch, external network,
  canon changes, publishing, audio generation or permissions changes.

## Source evidence and open gates

The actual tests populate disposable Harness projects and use real disk files.
They assert deterministic Unicode bytes, timing and SHA, exclusive write and
restart, malformed fields/oversize/credential refusal, stale preview and
scope, cross-world project refusal and no runtime opening, cross-export modal
single-flight in both directions, project rename/replaced directory,
hard links/symlinks/existing names and failed write, no task/approval/event
changes, actual HQ renderer route with cancellation/edit/preview/export.
Native acceptance script now drives the same HQ route via Electron's
existing controlled native dialog stand-in, but that native script has
not been run on this host. It is not actual native human consent evidence.

The focused source group (new Storyboard tests plus existing website, SRT
and recovery security tests) passed 20/20. Offline core rehearsal exited 0.
Full check results and independent review are reported separately in the
integration status. Native graphical/platform verification, actual local
production/rendering integration, direct shared canon interoperability,
audio/video tools, approval of canon and publication remain separate
unverified or unimplemented features. This is a narrow useful Phase 7
slice, not completion of the creative ecosystem.
