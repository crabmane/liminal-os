'use strict';
// Server Room samples local OS counters and Electron's reported process metrics.
// Missing, invalid or unsafe values remain null; zero is retained where the API
// gives it an unambiguous meaning.
const LIMIT = Number.MAX_SAFE_INTEGER;
const MAX_PROCESSES = 10000;
// Electron may report usage above 100% on a multicore device; bound extreme values
// without pretending that utilization is always a single-core percentage.
const MAX_CPU_PERCENT = 100 * MAX_PROCESSES;
const safe = (n, max = LIMIT) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max;
const rounded = (n, digits = 1) => safe(n, LIMIT / digits) ? Math.round(n * digits) / digits : null;
const integer = n => safe(n) && Number.isSafeInteger(n);
const mb = (bytes) => integer(bytes) ? Math.round(bytes / 1048576) : null;
const get = fn => { try { return fn(); } catch { return null; } };
// A native Electron metrics failure is not a failure to read the OS counters.
// Scope/harness operations remain outside this catch.
const readAppMetrics = app => get(() => app.getAppMetrics());
const name = value => typeof value === 'string' && value.trim() && value.length <= 40 && !/[\x00-\x1f\x7f]/.test(value) ? value : null;
function machineTelemetry({ os, metrics = null, harness = null, now = Date.now(), runtime = process }) {
  // An unavailable process list is different from a successfully measured empty list.
  const processes = Array.isArray(metrics) && metrics.length <= MAX_PROCESSES ? Array.from(metrics, m => ({
    type: name(m?.type) ?? '?',
    cpu: safe(m?.cpu?.percentCPUUsage, MAX_CPU_PERCENT) ? rounded(m.cpu.percentCPUUsage, 10) : null,
    memoryMB: integer(m?.memory?.workingSetSize) ? Math.round(m.memory.workingSetSize / 1024) : null, // Electron reports kilobytes
  })) : null;
  // A working-set total is measured only when every process reported a usable reading.
  let memoryMB = processes === null ? null : 0;
  if (processes) for (const p of processes) {
    if (memoryMB === null || p.memoryMB === null || memoryMB > LIMIT - p.memoryMB) { memoryMB = null; break; }
    memoryMB += p.memoryMB;
  }
  const platform = name(get(() => os.platform()));
  const arch = name(get(() => os.arch()));
  const cpus = get(() => os.cpus());
  // As in Local AI Setup, this is a separate OS estimate, not the
  // logical CPU count or an application execution limit.
  const parallelism = get(() => os.availableParallelism?.());
  const total = get(() => os.totalmem()), free = get(() => os.freemem());
  // Node/libuv reports this separately for the current main process. On
  // some platforms zero may mean unknown; never infer memory exhaustion.
  const runtimeAvailable = get(() => runtime?.availableMemory?.());
  const load = platform === 'win32' ? null : get(() => os.loadavg());
  const uptime = get(() => os.uptime());
  return {
    measuredAt: typeof now === "number" && Number.isFinite(now) ? get(() => new Date(now).toISOString()) : null,
    system: {
      platform, arch, cpus: Array.isArray(cpus) && cpus.length > 0 && cpus.length <= MAX_PROCESSES ? cpus.length : null,
      availableParallelism: integer(parallelism) && parallelism > 0 ? parallelism : null,
      totalMB: integer(total) && total > 0 ? mb(total) : null,
      freeMB: integer(total) && total > 0 && integer(free) && free <= total ? mb(free) : null,
      runtimeAvailableBytes: integer(runtimeAvailable) && runtimeAvailable > 0 ? runtimeAvailable : null,
      load: Array.isArray(load) && load.length === 3 && Array.from(load).every(n => rounded(n, 100) !== null) ? load.map(n => rounded(n, 100)) : null,
      uptimeHours: safe(uptime) ? rounded(uptime / 3600, 10) : null,
    },
    app: { processes, memoryMB },
    harness,
  };
}
module.exports = { machineTelemetry, readAppMetrics };
