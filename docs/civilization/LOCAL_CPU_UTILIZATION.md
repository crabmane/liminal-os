# Technology District / Server Room: explicit local CPU utilization

The existing Server Room still shows OS thread count, RAM, load average and
Electron's own process metrics. **Measure local CPU utilization** is a
separate, deliberate read of the aggregate busy share of the CPU time the
operating system reports to this app. Merely opening the room does not
start a utilization sample. No poll, background service, model, daemon,
subprocess, file, network discovery, process enumeration or new dependency
is added. It is not a measure of clock speed, temperature, GPU, physical
hardware inventory, workload capacity, CPU quota, or the app's own CPU
usage. In a VM/container the OS-visible logical CPU counters may differ
from the physical machine's available resources.

The main process samples the five cumulative millisecond counters
`user`, `nice`, `sys`, `idle` and `irq` from `os.cpus().times`,
requests a 250 ms timer, then takes one further reading. The actual
monotonic interval between snapshot completions is reported (accepted
200–2000 ms; otherwise unavailable). Deltas must be safe nonnegative
integers for each logical CPU index, the nonempty logical CPU count
must agree, and total delta must be positive. An aggregate BigInt sum
avoids crossing JavaScript's safe integer limit. Busy time is the
sum of user/nice/system/interrupt deltas divided by total busy plus
idle deltas, rounded to the nearest tenth of a percent; zero is a
valid measured result, not a missing-reading placeholder. Invalid,
reset or unavailable counters, changed CPU count, invalid clocks and
nonpositive total time produce **unavailable**. Same-count CPU
reordering/hotplug cannot necessarily be detected through this
portable OS API; no hardware identifiers are read from the returned
rows to try to infer topology.

Only the aggregate integer tenths-of-percent, measured interval and
UTC timestamp (or an unavailable status) go back through IPC. CPU
model, speed, per-thread data and raw counters are not copied to the
renderer or logged. The app-owned action takes no caller arguments
and allows one in-flight sample. It checks active organization,
world, owner window and opened instance before/after readings, and
refuses sampling while dispatch is stopped or shutdown is pending.
Stop All, world changes, organization selection and window/quit
cleanup cancel the owned timer and settle pending work as unavailable.
A navigation-away within the same scope discards a late UI result;
an already explicitly requested read may finish. The Server Room is
not an OS sandbox or native attestation of a renderer click.

Actual source tests cover local OS measurement where available,
exact integer arithmetic including a large aggregate, malformed/reset
counter and topology refusal, early/late/invalid clocks, overlap,
scope changes and timer cleanup, and the running Station Server Room
button, stale responses, Stop All and independent renderer refusal.
No external service or credentials are involved. Native OS installer
and graphical accessibility certification remain separate.
