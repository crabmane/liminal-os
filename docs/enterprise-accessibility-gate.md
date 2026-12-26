# Enterprise Phase 9 source accessibility and capacity gate

Scope: the existing Electron Executive Headquarters, its Sales pipeline, and the
Engineering district's Evidence/Website Studio. This is a source-validation
slice, not a complete accessibility or performance certification.

## Reproduced issues and corrections

- The HQ holder was regenerated on unsolicited world updates whenever its
  active element was not a form field. This destroyed opened nested desks and
  unsaved drafts, unlike the direct Engineering/Website overlays. Preserve the
  HQ on passive redraws and remount after an explicit organization action
  completes. Close it on a world switch, and bind its calls to the world at
  mounting (the existing main-process scopes still apply). No organization
  state, task, permission, or backend API changed.
- Arrow and map shortcut keys on the focusable exact HTML source and native
  details summary were interpreted as map navigation. These controls now keep
  their ordinary keyboard events.
- CRM's replaced record section previously discarded focus from View/New and
  successful mutations; focus moves to the newly rendered record heading.
- The new Enterprise desk CSS allows long bounded names to wrap, controls to
  shrink to desk width and form labels to form separate rows. Text inputs,
  textareas and details summaries have explicit focus-visible outlines.

## Evidence

The existing real-app DOM tests use Linkedom with disposable Harness/Multiverse
profiles, not a simulated CRM backend. The extended tests open HQ through the
actual map/launcher, persist and read 100 scoped CRM records (the configured
capacity), view the final 120-character company label, confirm a passive refresh
preserves an unsaved field and world switch closes the old panel, and record
programmatic focus. Repeated local load + last-selection observations ranged
from 7–35 ms (single host, not a latency threshold, native layout or FPS).
Engineering district tests verify the exact HTML source/summary and form fields
do not trigger map shortcuts, and prior real draft-export and read-only evidence
behavior remains intact. Focused 11/11 actual UI source tests passed.

Added a native acceptance check for CRM controls, keyboard selection, scrollable
desk and reduced-motion preference at 960×600, restoring the previous bounds
and media preference afterwards. This is an **unexecuted native test** here:
the local Electron executable is absent, Xvfb is unavailable, and the available
Chromium launch wrapper points to a missing binary. No security controls were
disabled to work around this. Linkedom cannot prove computed layout, native
Tab order, screen reader announcements, contrast or device performance. Native
Electron on all supported platforms, 125/150% text zoom and actual assistive
technology checks remain open. No claim of full Enterprise Phase 9 completion.

Full Node source suite: 630 tests, 610 pass, one designed skip and 19 existing
Discord AF_UNIX EPERM sandbox failures. Offline rehearsal completed. Native
acceptance script syntax and git diff checks passed; native run not performed.
