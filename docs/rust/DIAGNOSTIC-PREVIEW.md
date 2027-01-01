# Diagnostic report review (native Rust)

R4: port the newer Maintenance diagnostic preview from main (#287). Use the already-sanitized report builder; present inert native text, require the same reviewed bytes before saving, refuse stale scope or changed content, discard the preview after close, leaving the panel, replacing it or attempting the save. This uses an in-process non-serializable preview capability, session-specific nonce, profile/world path and current mutation stamp. No new file chooser, network access, automatic export or additional data collection. Existing no-overwrite local save helper retained. A local report is not a promise that arbitrary tampered historical records are completely redacted. Review before sharing.

Added direct tests for no preview, exact-byte save, existing-file refusal, changed scope/content and supersession, plus mounted accessibility-tree UI preview/close/leave tests. Look-only refusal retained. Native validation pending; no local compiler or real user data tested.

Separately, PR #306 exact head b79baa5b passed all six checks and merged; reclassify the longer transit source file from partial to ported, 233/376 original files (62.0%), not overall release progress. Other health/maintenance parity omissions remain partial; no new gate claimed.

## Validation refresh
The prior exact diagnostic candidate `0928e18c` passed all six checks ([run 52931405248](https://github.com/crabmane/liminal-os/actions/runs/52931405248)). Reconciled with integration `064cdf57` after the verified Godot recovery merge #311, with no changed-path overlaps. Fresh exact-head validation is required before merging. Tests use disposable profiles; no real report was exported or shared. The R4 gate remains partial.
