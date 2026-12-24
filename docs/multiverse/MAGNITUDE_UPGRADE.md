### Magnitude and the pinned earlier-package upgrade rehearsal (2026-12-24)

Post-merge CI for b23c9a8 (#212) exported Godot successfully. The Linux x64,
Linux ARM64 and Windows x64 keyboard upgrade rehearsals then failed at crew
step 13: the pinned earlier package f3c0f1e writes the original eight control
switches; the new expected-profile rule required a ninth, `magnitude: false`.
This is an exact comparison mismatch, not evidence that the earlier app granted
a Magnitude permission. The pinned earlier source was inspected; it has no
Magnitude control. The updated test rule selects the complete known schema
by the executable which did the save, independently of the saved bytes.
Current-package writes still require `magnitude: false` for these custom-crew
fixtures. No profile fields are stripped or ignored, no app behavior or
threshold changed, and no permission is newly granted. The full-profile
comparison and read-only restarts remain required.

96 focused Python tests passed, including explicit old/new schema selection
and actual Windows launch-order routing in unit tests. Native upgrade jobs
must pass again on the exact proposed head; the earlier Apple Silicon
cancellation remains separate.
The current source journeys also passed on a disposable local profile: Crew
(302 key presses, 12 writes) and Staff (310 presses, 14 writes). An initial
local attempt was blocked by Fontconfig adding caches in the disposable
profile; rerunning with its cache outside that profile passed without changing
the tests or their expected profile. These are source runs, not native packages.
