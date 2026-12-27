# Next Frontier NF-055 / Power Grid: one-shot local network counters

On the Electron/Linux edition, choose **Technology District → Server Room →
Measure local network counters**, or launch Server Room from the desktop.
Merely opening the room, passive event updates, background running, or another
device sample never reads these counters. The control is disabled on other
platforms and while Stop All is active.

The [Linux kernel interface statistics guide](https://docs.kernel.org/networking/statistics.html#procfs)
describes the historical procfs network-device statistics interface. This
implementation reads the current native process's exact
`/proc/<this process pid>/net/dev` file, which reports interfaces visible in
that process's network namespace. The process identity is determined inside
native code and never accepted as an IPC argument. No caller-selected path,
interface list, IP/MAC address, packet contents, per-process traffic,
interface identity, network discovery, socket, outbound request or device
control is exposed.

The panel reports only two exact decimal-byte sums, received and transmitted,
and the UTC completion time. It includes all visible supported rows, including
loopback and virtual links. The same underlying traffic can be counted on
more than one interface; interface counter lifetimes and resets differ. This
is not a physical adapter inventory, Internet-only activity, user/application
usage, network bill, uptime total, bandwidth or a transfer rate. A single
snapshot cannot infer a rate. There is no extra snapshot, background poll,
history, persistent record, task, inferred missing value, or spatial activity
claim.

## Native boundary

- The native scope is the same current organization/world/owner window
  and exact instance already used by the explicit AMDGPU sampler. The
  zero-argument network action shares its one in-flight device-read lease
  with GPU utilization and VRAM. No new service, store or authority is
  introduced. Stop All, organization/world replacement, native frame
  navigation and normal quit use the existing clear and observed-cleanup
  barriers. The UI discards detached or stale scene results.
- Only the fixed canonical `/proc` root, exact process and `net`
  directories, and `dev` regular read-only file are accessed. Procfs magic
  and matching filesystem/device metadata are checked; misleading
  symlinks/hardlinks/writable file, wrong filesystem type, changed realpath
  and changed directory/file identity refuse the measurement. Use Linux
  read-only, no-follow and nonblocking flags, inspect the opened descriptor
  and compare fixed path identity before and after reading. The reader
  does not enumerate directories or follow user-specified links.
- Each I/O step is gated before and after await. The same 1500 ms monotonic
  deadline includes admission and later scope resolution; cancellation
  reports unavailable when the event loop permits, and no new measurement
  runs until all already-issued I/O and actual descriptor cleanup settle.
  A cleanup failure remains sticky. Nonabortable kernel operations and
  event-loop blocking cannot be guaranteed hard wall-clock bounded.
- The parser caps input at 65,536 bytes, checks EOF, consumes at most
  64 bounded reads (8 KiB requests), and accepts only the known two ASCII
  header rows and 1–128 distinct conventional visible Linux interface rows.
  Each row has exactly sixteen unsigned canonical decimal u64 counters.
  Unusual names, incomplete/malformed rows, duplicates, invalid counters
  (including fields not displayed), bad headers, oversized input and a
  denied operation refuse the entire measurement. Interface names exist
  transiently only to validate unique rows; none are returned. A legitimate
  zero remains zero, not an unavailable fallback. Each aggregate uses exact
  BigInt addition (up to 128 × u64 max) and crosses IPC as a decimal string;
  the UI displays exact bytes and truncated GiB. No floating-point byte
  rounding or numeric saturation.

These userspace checks are conservative alias/identity protections, not a
mount-namespace sandbox or defense against a privileged process replacing
mounts/path components. Concurrent interface changes or driver accounting
can affect the kernel snapshot; the rows are not promised atomic or
simultaneous. No interface-level identity or raw body is logged, persisted,
or rendered. Unknown/exotic environments fail closed instead of presenting
partial success.

## Evidence

Local focused tests cover bounded strict parser, large exact aggregation
beyond u64, valid zero, corruption/duplicate/missing/oversized data,
real disposable procfs-shaped descriptor/path/alias/close fixtures (only
procfs magic is simulated), cancellation, stale organization/world/window
scope and the shared GPU/VRAM lease. Actual registered preload/main IPC
handler and mounted Station DOM checks cover the explicit desktop control,
trusted frame/current world, no caller arguments, no passive read,
exact counter display, old CPU/GPU/VRAM/storage, detached stale response,
Stop All, unavailable and malformed replies. The local development host also
returned a measured decimal-counter aggregate through the native source
action, with only response-shape and cleanup booleans examined/printed
(no interface names or actual byte counts); this is an OS-visible Linux
container/namespace source probe, not physical hardware or graphical testing.

Windows/macOS native metrics, Godot equivalents, rate measurement, specific
interfaces, spatial signals, packaged/native graphical interactions and
physical-device validation are unimplemented/unverified. The NF-055 gate
remains partial pending its broader acceptance evidence. No external
network access or credentials are required by this feature.
