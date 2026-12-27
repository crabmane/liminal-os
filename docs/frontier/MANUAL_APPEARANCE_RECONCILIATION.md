# Manual appearance reconciliation between profiles

In Comfort and display, use **Export appearance text** before changing either
profile. Keep that common baseline export. Change palettes independently on
two owner-controlled profiles, export the other profile's current appearance,
then open **Manual appearance reconciliation**. Paste the common baseline and
other profile export. Preview compares each of the thirteen fixed fields
(the global palette and the twelve district overrides, including absence
meaning inherit) with the actual current saved local appearance.

If only one side changed a field, keep that change; if both sides agree, keep
the shared value. Any different concurrent changes to the same field are a
conflict; no partial merge or write is offered. Resolve those differences on
the devices and export again. Review every base/local/incoming/merged row,
then explicitly select **Apply reviewed appearance reconciliation** if offered.
Already reconciled and conflict results do not produce a write ticket. After
a successful apply, export the resulting appearance and repeat on your other
profile using the same common baseline, then retain the agreed export as the
next baseline. Baseline provenance is your responsibility; the app does not
authenticate the other device or infer ancestry.

Only the existing supported palette IDs are transferable. The existing
canonical 4096-byte appearance JSON contract is retained for both inputs.
No source paths, user-defined names, credentials, private records, or other
preferences are transferred. A new main-side one-use review is tied to the
exact persisted local file and full live settings, active organization/world,
dispatch generation and current window; sixty-second monotonic lifetime.
The exact physical owned-file snapshot is checked before the existing writer
and again immediately before atomic replacement. Full canonical new bytes
are independently inspected after write before the in-memory appearance is
published. Noncanonical/malformed/unknown-field local files refuse rather
than lose unrelated values; a current canonical existing display file (or
new default profile with no file) is required. Normal settings changes
continue through the previous writer as before; no new store or service.
This is not an operating-system cross-process transaction, same-user
tamper-proof boundary or automatic recovery from an external writer.

Input/selection change, other display save, route/world change, modal cover,
Finder, idle Palm Court, Stop/Resume and explicit clear revoke the review;
a late preview response is cancelled by its exact ticket. A previously
authorized apply that already committed is not undone by leaving the panel.
The explicit action affects appearance only; preserved settings include
motion, lighting, sound, text size, GPU choice, desktop pins, named appearance
library, existing power tuple and all operational records.

This is opt-in offline **manual** synchronization of one safe state subset,
not background multi-device synchronization, encrypted file transfer,
physical-device testing, arbitrary profile synchronization, Godot parity or
native hardware/platform certification. No network, device discovery,
filesystem path supplied by the user, authority, provider or task execution.

Tests use two actual disposable saved profiles, reciprocal reconciliation
and reopen, malformed/conflicting/expiry/stale/ignored write refusals and
actual mounted Settings/IPC source fixtures. Native Windows/macOS/Linux
graphical receipt and physical Pi behavior remain unverified.
