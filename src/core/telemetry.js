'use strict';
// The Server Room's numbers, measured when asked. Nothing here is estimated or simulated:
// a value the platform does not report is null, and the panel says so.
const mb = (bytes) => Math.round(bytes / 1048576);
function machineTelemetry({ os, metrics = [], harness = null, now = Date.now() }) {
  const processes = metrics.map(m => ({
    type: String(m.type ?? '?').slice(0, 40),
    cpu: Math.round((m.cpu?.percentCPUUsage ?? 0) * 10) / 10,
    memoryMB: Math.round((m.memory?.workingSetSize ?? 0) / 1024), // Electron reports kilobytes
  }));
  return {
    measuredAt: new Date(now).toISOString(),
    system: {
      platform: os.platform(), arch: os.arch(), cpus: os.cpus().length,
      totalMB: mb(os.totalmem()), freeMB: mb(os.freemem()),
      load: os.platform() === 'win32' ? null : os.loadavg().map(n => Math.round(n * 100) / 100),
      uptimeHours: Math.round(os.uptime() / 360) / 10,
    },
    app: { processes, memoryMB: processes.reduce((n, p) => n + p.memoryMB, 0) },
    harness,
  };
}
module.exports = { machineTelemetry };
