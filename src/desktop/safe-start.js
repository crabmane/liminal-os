'use strict';
// Safe mode and the marks that say whether a start finished, and what to do when a window or the
// graphics process dies. No Electron here; main.js keeps the listeners thin.
const nodeFs = require('node:fs'), path = require('node:path');

const FILE = 'start.json', LIMIT = 4096, KEEP = 3;
const SAFE_WORDS = 'Safe mode is on. Restart the app to run agents.';
const wanted = ({ argv = [], env = {} }) => argv.includes('--safe-mode') || env.LIMINAL_SAFE_MODE === '1';

// A damaged mark file is left as it is (the settings check reports it) and counts as no history.
function read(dir, fs = nodeFs) {
  try {
    const file = path.join(dir, FILE), info = fs.lstatSync(file);
    if (!info.isFile() || info.size > LIMIT) return { starts: [], damaged: true };
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(saved?.starts) || !saved.starts.every((s) => Number.isFinite(s?.at) && typeof s.finished === 'boolean')) return { starts: [], damaged: true };
    return { starts: saved.starts.slice(-KEEP).map(({ at, finished }) => ({ at, finished })), damaged: false };
  } catch (error) { return { starts: [], damaged: error.code !== 'ENOENT' }; }
}
function write(dir, starts, fs) {
  const file = path.join(dir, FILE), tmp = `${file}.${process.pid}.tmp`;
  try { fs.writeFileSync(tmp, JSON.stringify({ starts }) + '\n', { mode: 0o600 }); fs.renameSync(tmp, file); }
  finally { fs.rmSync(tmp, { force: true }); }
}
// True when the last two starts both did not finish: the owner is then asked how to start.
const unfinished = (starts) => starts.length >= 2 && starts.slice(-2).every((s) => !s.finished);
// Called once per start that goes on (never by a second instance that quits at once).
function startMarks(dir, { fs = nodeFs, now = Date.now } = {}) {
  const before = read(dir, fs), at = now();
  const save = (finished) => {
    if (before.damaged) return;
    try { write(dir, [...before.starts, { at, finished }].slice(-KEEP), fs); } catch { /* a full disk must not stop the app */ }
  };
  return { ask: unfinished(before.starts), begin: () => save(false), finish: () => save(true) };
}

// What to do when a window or the graphics process is gone.
function crashRules({ now = Date.now } = {}) {
  let last = -Infinity;
  const gpu = [];
  return {
    renderer(reason, quitting) {
      if (reason === 'clean-exit' || (quitting && reason === 'killed')) return 'ignore';
      const at = now(), again = at - last < 120000;
      last = at;
      return again ? 'ask' : 'reload';
    },
    gpu(reason, quitting) {
      if (reason === 'clean-exit' || (quitting && reason === 'killed')) return 'ignore';
      const at = now();
      gpu.push(at);
      while (at - gpu[0] > 300000) gpu.shift();
      if (gpu.length < 3) return 'note';
      gpu.length = 0;
      return 'suggest';
    },
  };
}
module.exports = { FILE, SAFE_WORDS, wanted, read, unfinished, startMarks, crashRules };
