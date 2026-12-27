'use strict';
// Local aggregate filesystem metadata only. No filenames, mount names or paths
// leave this module. This is the active profile's containing filesystem, not a
// whole-machine drive inventory or an estimate of the profile's own file size.
const fs = require('node:fs');
const path = require('node:path');
const MAX_BYTES = (1n << 64n) - 1n;
const unavailable = () => ({ status: 'unavailable' });
const valid = n => typeof n === 'bigint' && n >= 0n && n <= MAX_BYTES;
function storageTotals(info) {
  const { bsize, frsize, blocks, bfree, bavail } = info ?? {};
  if (!valid(bsize) || bsize === 0n || (frsize !== undefined && !valid(frsize))) return null;
  // Modern Node reports the fundamental block size separately; older Node 24
  // releases expose only bsize. Use the former where present and positive.
  const size = frsize > 0n ? frsize : bsize;
  if (!valid(blocks) || blocks === 0n || !valid(bfree) || !valid(bavail) || bfree > blocks || bavail > bfree) return null;
  const total = blocks * size, free = bfree * size, available = bavail * size;
  if (total > MAX_BYTES) return null;
  // Decimal strings retain exact byte counts across JSON and Electron IPC.
  return { totalBytes: total.toString(), freeBytes: free.toString(), availableBytes: available.toString() };
}
function measureProfileStorage(root, { fileSystem = fs, now = Date.now } = {}) {
  try {
    if (typeof root !== 'string' || !path.isAbsolute(root) || path.normalize(root) !== root) return unavailable();
    const checked = () => {
      const st = fileSystem.lstatSync(root, { bigint: true });
      if (!st.isDirectory() || st.isSymbolicLink() || fileSystem.realpathSync(root) !== root) throw Error('unavailable');
      return st;
    };
    const before = checked();
    const totals = storageTotals(fileSystem.statfsSync(root, { bigint: true }));
    const after = checked();
    if (!totals || before.dev !== after.dev || before.ino !== after.ino) return unavailable();
    return { status: 'measured', measuredAt: new Date(now()).toISOString(), ...totals };
  } catch { return unavailable(); } // never reveal an underlying path or OS error
}
// Callers supply an internal resolver, never a renderer-provided path or options.
function profileStorageAction(resolveRoot) {
  return (...args) => {
    if (args.length !== 0) throw Error('Storage measurement accepts no arguments.');
    try { return measureProfileStorage(resolveRoot()); } catch { return unavailable(); }
  };
}
module.exports = { measureProfileStorage, profileStorageAction, storageTotals };
