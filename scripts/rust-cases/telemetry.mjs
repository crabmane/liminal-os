import { createRequire } from 'node:module';
const { machineTelemetry } = createRequire(import.meta.url)('../../src/core/telemetry.js');
const T = 1_767_000_000_000, GB = 1024 ** 3;
const linux = { platform: 'linux', arch: 'x64', cpus: 16, total: 32 * GB, free: 8 * GB, load: [1.234, 0.5, 0.245], uptime: 7200 };
const os = (r) => ({ platform: () => r.platform, arch: () => r.arch, cpus: () => Array(r.cpus).fill({}), totalmem: () => r.total, freemem: () => r.free, loadavg: () => r.load, uptime: () => r.uptime });
export default {
  open: () => ({}),
  call(_, op, a) { if (op === 'measure') return machineTelemetry({ os: os(a[0]), metrics: a[1], harness: a[2], now: a[3] }); throw Error('No such call ' + op); },
  cases: [{ name: 'the numbers as they are shown', steps: [
    [linux, [{ type: 'Browser', cpu: { percentCPUUsage: 1.26 }, memory: { workingSetSize: 102400 } }, { type: 'GPU', memory: { workingSetSize: 51200 } }], { tasks: 1 }, 0],
    [linux, [], null, T], [{ ...linux, platform: 'win32', uptime: 179.9 }, [{}], null, T], [{ ...linux, platform: 'darwin', arch: 'arm64', cpus: 1, total: 1.5 * 1048576, free: 1048575, load: [0, 0.005, 12.999], uptime: 180 }, [{ type: 'x'.repeat(41), cpu: {}, memory: {} }, { type: '🌃'.repeat(21) }, { type: 7, cpu: { percentCPUUsage: 0.05 }, memory: { workingSetSize: 512 } }, { type: null, cpu: null, memory: null }, { type: '', cpu: { percentCPUUsage: 99.95 }, memory: { workingSetSize: 511 } }], { more: [1] }, T + 7],
  ].map((x) => ['measure', x]) }],
};
