# Reversible low-power presentation (NF-057)

## Use it locally

Open **Comfort and display** from the Atrium’s Station tools or the existing Station desktop application launcher. Finder and the conventional keyboard settings access remain available. In **Low-power presentation profile**, choose **Preview low-power profile**. The exact current settings, proposed settings, and original tuple to be stored are shown before **Confirm reviewed presentation change** becomes available. No settings change during the preview.

The preset chooses only:

- Motion: Reduce.
- Effects: Low.
- Automatic Palm Court idle: Off.

Existing reduced-motion and low-effects rendering behavior remains in effect. Palm Court no longer starts automatically; the existing manual **Preview Palm Court** remains usable and uses a still view while these settings stay selected. This is a presentation configuration, not an operating-system power plan. It changes no hardware clocks, voltage, firmware, GPU preference, font scale, sound, other aesthetic choices, agent dispatch, scheduling, permissions, project files or operational state.

While a profile is active, ordinary manual edits remain allowed and retain the originally reviewed tuple. The panel identifies edited current choices separately from the original. **Preview original presentation restore** reviews restoration of those exact three original choices, without resetting unrelated preferences. **Preview keep current presentation** reviews removal of the restore snapshot alone. Confirm either operation separately. A new profile may be applied only after restoring or explicitly keeping the current choices. Existing display settings remain the default; nothing runs automatically.

## Persistence and scope

There is no new service or database. The existing selected organization's local `display.json` has optional version-1 `powerProfile.previous` metadata containing the three exact original choices. The local display settings apply across that organization's worlds. Source tests exercise actual writes, manual edits, closing/recreating the controller, and restoration in the same profile. Other organizations and operational data are not read or modified by this action.

Legacy canonical files without a snapshot and fresh profiles with no display file are accepted without migration writes during preview. A malformed snapshot leaves restore unavailable rather than guessing an original. The ordinary application's preexisting choice-merging behavior remains separate. Older binaries may drop an unrecognized optional field if they later save the display settings; this is not a rollback/backup format. Restore or keep before downgrading if you need to preserve the original tuple. Existing selected-world backup/recovery does not include `display.json`. Cross-organization, exported world backup, Godot and Raspberry Pi device recovery of this presentation preference are not established by these tests.

## Scope checks and storage safety

The existing native main-frame bridge requires the current world for profile operations. A bounded, exact canonical UTF-8 disk inspection checks a regular single-link file of at most 256 KiB or genuine initial absence, and the selected physical profile root. A fresh one-use review expires after 60 seconds and is bound to the current organization, world, window, dispatch epoch and saved-state fingerprint. The controller is initialized only after the actual profile directory exists. Preview cancellation, ordinary setting writes, major lifecycle changes, world changes, Stop/Resume and renderer replacement invalidate the review. The renderer checks current mounted route/operation and cleans up stale late tickets, preserving an active typed draft if a passive redraw is discarded rather than actually replacing the section. A write you already deliberately confirmed may complete before a route change; leaving the panel cannot roll back a committed preference.

The shared ordinary display writer now creates a unique exclusive private temporary file instead of a predictable process-ID temp name. It checks exact normalized bytes after writer close with a bounded read, verifies owned physical identity and destination before atomic rename, refuses symlinks, hardlinks and FIFO substitution in the new bounded inspection/read paths where the host supports these flags, and only removes a temporary path still identified as its own. Parent path aliases such as macOS system mappings can resolve to the same pinned profile; a substituted profile directory cannot. A disposable fixture proves old predictable temp links do not modify synthetic targets. These checks do not guarantee defense against a hostile same-user process racing filesystem syscalls, nor do they provide a cryptographic recovery protocol. On an unsupported filesystem with unavailable identity checks, the reviewed change refuses rather than guessing. Native Windows and macOS file-system behavior is still unverified; a source fixture simulates close-time timestamp finalization and checks actual expected bytes independent of that timestamp.

## Source verification

Exact corrected source `6cd4472f4458ccf36bd124358a51f9ac39e4c090`, tree `01131beb3ffd19564762e36bd03772cc54ba26a5`.

- 69/69 focused source tests (10 new tests plus existing settings, cinematic, idle, Finder and native broadcast cleanup regressions). Actual first legacy launch with no profile directory invokes real Multiverse creation before the new controller; restored persisted original tuple, kept manual edits, rejected malformed snapshot/stale scope/disk/expiry, protected dummy files from old aliases, safely handled substituted temp name and simulated close-time timestamp, and refused real FIFO replacement before read without changing destination. Actual source native main/preload guard and mounted Comfort application exercised canonical preview, apply/restore, ordinary edits, malformed plan, discarded passive typed-field redraw, held same-route review/display, Finder, Stop/Resume, and world transition.
- On Linux x86_64, Node v24.24.0, a controlled-clock production idle controller test recorded one initial animation frame request with full settings, no new frame request after preset application during 10 simulated idle minutes, one manual still render without a new animation frame request, and resumed scheduling after restoring original settings. This is measured source-level scheduling behavior, not a GPU benchmark, native frame-rate result, or measured electrical power/energy saving.

- Independent final exact review: 56/56 related tests, plus actual missing legacy profile startup, actual Apply with old symlink target unchanged, separate Node process restore, mounted discarded passive redraw/held stale controls and actual FIFO/post-close corruption negatives.
- Exact full source: 1,596 total / 1,549 passed / 28 skipped / 19 unchanged restricted-host Discord AF_UNIX listen EPERM failures. CORE rehearsal exit 0. Restricted-host full suite is not green.
- One narrow criterion NF-057-1 verified; standalone 59/400 (14.75%) narrow criteria and 0/100 fully verified features. Actual electrical power/energy measurements, resource/performance benchmarks, broad power management/scheduling, Godot integration, native macOS/Windows/Linux package validation, Pi device tests, and stable release remain open.
