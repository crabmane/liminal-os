# NF-060 · App graphics capabilities (Electron source slice)

Open **Observatory → Server Room**, or **Station desktop → Server Room**.
Choose **Read graphics capabilities**. This reads the currently reported
Chromium graphics feature status, not the startup graphics preference and
not an actual GPU benchmark. The feature is optional; opening the panel,
passive refresh, startup and GPU updates do not query feature status.

LIMINAL OS's package and lockfile pin Electron **45.6.1**. Its versioned
[app API documentation](https://github.com/electron/electron/blob/v45.6.1/docs/api/app.md#getgpufeaturestatus)
requires the native `gpu-info-update` event before using
`app.getGPUFeatureStatus()`. The corresponding
[GPUFeatureStatus contract](https://github.com/electron/electron/blob/v45.6.1/docs/api/structures/gpu-feature-status.md)
documents the fixed feature names and status strings. A main-process event
listener is installed before app readiness; it records only readiness, not
feature data. If the event has not arrived, the app reports unavailable
rather than attempting a measurement. A GPU child-process exit conservatively
invalidates readiness until another native GPU info update occurs. Subsequent
updates never reread data automatically; select Read again for a new report.

Only the following seven feature states are projected: 2D canvas,
compositing, rasterization, WebGL, WebGL 2, video decoding and video encoding.
Each uses a closed list of known Chromium status values, or explicitly
not reported. Distinguish documented acceleration, reduced-performance
acceleration, software fallback, disabled/unavailable and enabled with
unspecified acceleration. Unknown or missing fields are not evidence of
support; all unknowns yield unavailable. The UTC timestamp records when
the report was **read**, not when the underlying driver state changed.
No live status/capability change is inferred from the graphics preference.

## Scope and safeguards

- Fixed native zero-argument operation, using the existing current
  organization, world, owner-window, instance, main-frame and Stop All
  guards. Scope checked before and after the synchronous read; the current
  report is discarded if scope/readiness changes. A reentrant request is
  refused. Existing Stop All, handoff and normal shutdown cleanup revokes
  an in-progress report and the mounted panel clears its old output.
- No `getGPUInfo` call, adapter model, vendor/device ID, driver or serial
  access, no render test, OS shell/commands, files, network discovery,
  credentials, persistent store, new permission, external transfer or
  change to graphics/hardware settings. Only a bounded seven-value
  projection and timestamp cross IPC. Unexpected native status strings,
  inherited/accessor fields and proxy reports are not trusted.
- This is a synchronous read of the existing native feature report. It
  does not initiate asynchronous driver/filesystem I/O or a new device
  sampling lease, and does not change the existing CPU and GPU/VRAM/network
  measurement leases, native consent or other resource controls. No
  guaranteed time bound for a native library call is claimed.
- The existing AMDGPU busy/VRAM readings remain separate Linux-only
  driver counters. No inference of GPU identity, physical acceleration,
  AI accelerator compatibility, VRAM, capacity, thermal state, energy
  savings, supported video codecs, benchmark FPS, or actual Godot
  renderer behavior follows from this report.

The explicit read works through the shared Electron route; missing/native
unsupported APIs or denied scope return unavailable. The existing readiness
event is process-local and may not arrive in headless/software/unusual
environments. This source slice does not demonstrate native graphical
Windows, macOS Intel/Apple Silicon, Linux, or Godot. It covers only the
bounded NF-060-1 graphics feature-status operation, not general hardware
inventory or hardware-aware inference scheduling.

## Validation

```sh
node --test test/graphics-capabilities.test.mjs test/machine-telemetry.test.js \
  test/amd-gpu-busy-ui.test.mjs test/amd-gpu-vram-ui.test.mjs \
  test/network-counters-ui.test.mjs test/cpu-utilization-ui.test.mjs \
  test/profile-storage-ui.test.mjs test/kick-native-consent.test.js
```

Tests exercise the source native startup registration and actual main IPC
and preload handlers with an EventEmitter fixture and version-documented
feature reports. They verify no startup/passive request, readiness missing
and GPU exit refusal, native current-world/window/organization/instance
and paused controls, malformed report and clock handling, no identity
fields, closed enums, attached/detached Station interactions, and existing
resource panels. The exact main cleanup fixture requires the graphics revocation in both the world/owner cleanup and organization handoff order, and tests every individual cleanup failure without weakening existing service assertions. These are synthetic native producer fixtures, actual
Node source execution and mounted Station DOM tests with Linkedom, not a
graphical Electron process with physical Chromium hardware status.
