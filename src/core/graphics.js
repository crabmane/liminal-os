'use strict';
// The graphics cards of this computer and, where a driver reports it, their memory and load.
// Every number is read from the driver when asked. A card whose driver offers no number here is
// listed with null, never with a guess from its name.
const path = require('node:path');
const { scrubbedEnv } = require('../harness/devtools');
const VENDORS = { 0x10de: 'NVIDIA', 0x1002: 'AMD', 0x1022: 'AMD', 0x8086: 'Intel', 0x106b: 'Apple', 0x5143: 'Qualcomm', 0x14e4: 'Broadcom' };
const MB = 1048576;
const number = (v) => /^\d{1,15}$/.test(String(v).trim()) ? Number(v) : null;

// AMD's Linux driver keeps these three files for each card.
function amdCards(fs) {
  const base = '/sys/class/drm';
  let names = [];
  try { names = fs.readdirSync(base).filter(n => /^card\d{1,3}$/.test(n)).sort(); } catch { return []; }
  const read = (card, file) => { try { return number(fs.readFileSync(path.posix.join(base, card, 'device', file), 'utf8')); } catch { return null; } };
  return names.map(card => ({ card, total: read(card, 'mem_info_vram_total') })).filter(c => c.total).map(({ card, total }) => {
    const used = read(card, 'mem_info_vram_used');
    return { vendor: 'AMD', name: null, totalMB: Math.round(total / MB), usedMB: used == null ? null : Math.round(used / MB), busy: read(card, 'gpu_busy_percent') };
  });
}

// NVIDIA installs this program with its driver. One fixed path, fixed arguments, no shell.
const SMI_ARGS = Object.freeze(['--query-gpu=name,memory.total,memory.used,utilization.gpu', '--format=csv,noheader,nounits']);
function smiPath(platform, env) {
  if (platform === 'linux') return '/usr/bin/nvidia-smi';
  return platform === 'win32' && /^[A-Za-z]:\\[\w\\]{1,60}$/.test(env.SystemRoot ?? '') ? path.win32.join(env.SystemRoot, 'System32', 'nvidia-smi.exe') : null;
}
function readSmi(text) {
  return String(text).split(/\r?\n/).filter(Boolean).slice(0, 16).map(line => {
    const [name, total, used, busy] = line.split(',').map(v => v.trim());
    return { vendor: 'NVIDIA', name: name.replace(/[^\x20-\x7e]/g, '').slice(0, 60) || null, totalMB: number(total), usedMB: number(used), busy: number(busy) };
  });
}
function nvidiaCards({ fs, execFile, platform, env }) {
  const file = smiPath(platform, env);
  if (!file || !fs.existsSync(file)) return Promise.resolve([]);
  return new Promise(resolve => execFile(file, SMI_ARGS, { timeout: 4000, windowsHide: true, maxBuffer: 65536, shell: false, env: scrubbedEnv(env) },
    (error, stdout) => resolve(error ? [] : readSmi(stdout))));
}

// `gpuInfo` is Electron's app.getGPUInfo('basic'): it names every card's maker but no memory.
async function graphicsCards({ fs, execFile, platform, env, gpuInfo }) {
  const [nvidia, listed] = await Promise.all([nvidiaCards({ fs, execFile, platform, env }),
    Promise.resolve().then(gpuInfo).then(i => Array.isArray(i?.gpuDevice) ? i.gpuDevice : [], () => [])]);
  const measured = [...nvidia, ...(platform === 'linux' ? amdCards(fs) : [])];
  const others = listed.map(d => VENDORS[d?.vendorId]).filter(v => v && !measured.some(c => c.vendor === v));
  return [...measured, ...others.map(vendor => ({ vendor, name: null, totalMB: null, usedMB: null, busy: null }))];
}
module.exports = { graphicsCards, amdCards, readSmi, smiPath, SMI_ARGS };
