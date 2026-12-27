# Technology District / Server Room: explicit Linux AMDGPU utilization

**Measure AMDGPU utilization** is an optional, deliberate local read in
the existing Electron Server Room. Merely opening the room does not read
GPU attributes. The other CPU, RAM, storage, Docker and native-review
tools are unchanged. The new control is unavailable outside Linux and
while Stop All is active. This is not a GPU inventory, cross-device
average, real-time graph, driver installation, model execution, GPU
control interface, or an estimate from CPU/load numbers.

The [Linux kernel AMDGPU documentation](https://docs.kernel.org/gpu/amdgpu/thermal.html#busy-percent)
describes `gpu_busy_percent` as the firmware-reported activity percentage
across the GPU's IP cores. The utilization action reads only that read-only
attribute for supported visible AMDGPU devices. A separate explicit VRAM
action, described below, reuses its validated scope and resource lease. It exposes each measured
integer 0–100 percentage independently and a UTC completion timestamp.
Zero is a reported reading, not a fallback. It never exposes card
numbers, PCI/device paths, GPU names, serials, firmware details, model or
other identity data. Unsupported/absent devices may have no reading;
the output does not claim the number of installed GPUs, instantaneous
simultaneous samples, or physical host hardware inventory. Reading a
driver attribute may wake a device; there is no setting alteration.

## Read boundary

- Fixed `/sys/class/drm` only, never a renderer-supplied path or command.
  The canonical `/sys` root and resolved directories/files must have
  the kernel's sysfs filesystem type (`SYSFS_MAGIC` in
  [Linux UAPI magic.h](https://github.com/torvalds/linux/blob/master/include/uapi/linux/magic.h))
  and matching device metadata.
- Bounded directory iteration, one entry at a time; refuse rather than
  truncate if there are more than 64 entries or eight canonical
  `cardN` names (N=0–999). Compare the complete capped card list again
  after reading to catch obvious enumeration changes.
- Check each kernel class card link resolves to a canonical
  `/sys/devices/.../drm/cardN`, its device link resolves to its exact
  parent device, and its driver link resolves exactly to
  `/sys/bus/pci/drivers/amdgpu` before attempting an attribute read.
  Other verified driver paths do not authorize a read. Missing
  unsupported links/attributes are not interpreted as zero.
- Require the exact canonical read-only regular attribute file;
  refuse symbolic or hardlinked final files, writable files, malformed
  links, incorrect filesystem types, changed path/identity or unknown
  state. Open the canonical path read-only with Linux no-follow and
  nonblocking flags, compare the opened descriptor and path
  device/inode/mode/link count before and after reading, then close it.
- Read at most five bytes, accept only canonical ASCII decimal 0–100
  with a newline, and verify EOF with a one-byte check. No other
  attribute data is read. Any malformed/denied/inconsistent attempted
  read refuses the entire result rather than presenting a partial
  report as complete. No arbitrary file picker, shell, privilege,
  daemon, network, or background polling.

These userspace checks reduce ordinary wrong-path/alias mistakes; this
is **not** an atomic mount-namespace sandbox or a defense against a
privileged process replacing mounts/path components mid-operation.
Readings belong to the OS-visible devices, not necessarily a physical
machine behind a VM/container. The test adapter maps only the fixed
`/sys` namespace into disposable fixture files and symlinks; real
AMDGPU availability and physical hardware remain unverified.

## Scope, deadline and cleanup

The native action accepts zero arguments and checks the exact active
organization, opened world instance and owner window before/after each
awaited operation. A single in-flight lease remains held through
actual descriptor/iterator cleanup. The 1500 ms monotonic response
deadline includes initial native scope resolution; subsequent checks
refuse expired work before each filesystem operation. Deadline or
native cancellation (changed world/organization, Stop All, quit)
answers unavailable as soon as the event loop can run and stops new
reads. Leaving the Server Room within the same world discards pending
results in the UI without a native cancellation request; an already
explicitly requested sample may finish. An already-issued kernel
sysfs operation **cannot be forcibly aborted** by Node's asynchronous
filesystem API, even with O_NONBLOCK. Neither a blocked JavaScript
event loop nor a kernel syscall has a hard wall-clock bound. Only
required handle cleanup may continue after native cancellation or
deadline. No new sample can overlap unresolved I/O. Quit uses the
existing observed native cleanup barrier, not a claimed forced
cancellation. Failure to verify closure stays failed, and does not
release a new read authority.

Tests run real disposable filesystem lookups and descriptor reads,
with synthetic sysfs magic and fixture values, under the fixed path
adapter. They verify canonical/alias/path/size/malformed/permission,
card/enumeration bounds, no hardware identities, zero/100, stale
scope, real response timer, pending cleanup and actual Station
explicit-button, stale-response and Stop All behavior. No test reads
this machine's actual GPU, and no native graphical or physical GPU
validation is claimed.

## Next Frontier / Power Grid: explicit VRAM measurement

On supported Electron/Linux devices choose **Technology District → Server
Room → Measure AMDGPU VRAM** (also accessible from the conventional desktop
launcher). Opening the room and passive refreshes never read these counters.
This button requests a separate, zero-argument, active-world-scoped native
action. The existing utilization action and response are unchanged. Both
share a single native in-flight lease, deadline and cleanup barrier with
the separate [local network counter action](LOCAL_NETWORK_COUNTERS.md); one
cannot start while the other has unresolved kernel I/O.

The [Linux kernel driver documentation](https://docs.kernel.org/gpu/amdgpu/driver-misc.html#gpu-memory-usage-information)
defines `mem_info_vram_total` and `mem_info_vram_used` as byte counters.
The VRAM action reads exactly those two regular read-only sysfs files
on each supported AMDGPU device, sequentially, through the same fixed
namespace, descriptors, exact driver and device checks as utilization.
A different GPU driver is not authorized. Different device/card directory
identity on either side of the reads fails closed. No GPU names, paths,
driver details, PIDs, serials or identities are returned. The action does
not enumerate every GPU, read memory content, alter GPU configuration,
benchmark hardware, start inference, write files, or perform any network
operation.

Each counter must contain a canonical unsigned decimal integer followed
by exactly one newline, fit within 64 bits, and pass the 22-byte cap then
one-byte EOF check. The total must be positive, used cannot exceed total.
Two absent attributes mean that this supported-device pair is unavailable;
one missing attribute, malformed data, a denied operation or incompatible
identity refuses the whole measurement. No missing value becomes zero.
The result carries exact decimal byte strings, avoiding JavaScript
floating-point loss, with a UTC completion timestamp; the UI shows
the byte values and a truncated GiB representation. The two counter
reads are not an atomic simultaneous sample. The list represents
supported OS-visible devices and should not be interpreted as known
physical inventory or correlated to another independent reading's row
number. The same 1500 ms response deadline, per-operation scope checks,
actual pending-cleanup retention, native Stop All/organization/world/quit
barriers and UI detached-result refusal apply. No background polling,
persistence, cloud request, or additional permission.

Evidence: focused source tests include real disposable descriptor/alias
fixtures (only filesystem magic is synthetic); exact u64 values beyond
JavaScript's safe integer bound, zero, missing/malformed/overflow/denied
counters, device replacement, scope loss, deadline, lease and cleanup
failure; the actual registered IPC and preload source verifies trusted
frame, active world and zero arguments; the actual Station DOM verifies
explicit click, no passive refresh, stale detached world, Stop All and
unsupported platform. The prior busy, storage, and shutdown tests remain
green. These are fixture/source tests, not measurements of a physical GPU.
Windows, macOS, other GPU drivers, hardware availability, native graphical
behavior, power grid spatial effects, GPU memory health, and inference
scheduling remain unverified or unimplemented.
