'use strict';
// The city view's choices (graphics, camera, comfort, keys) for this computer. Like the display
// choices they belong to the app, not to a world, so they live beside the worlds in the profile
// folder as one small file. Every field is checked by src/core/city/controls.mjs.
const fs = require('node:fs');
const path = require('node:path');
const { normalizePrefs, mergePrefs, VIEW_DEFAULTS } = require('./city/index.mjs');

const FILE = 'city-view.json';
// A file from before the city could choose its look by the device has no "made" number. Enhanced PS2
// was what every such file said unless its owner had picked another look, so it is read as "auto".
// A version from before drops the number when it saves, so Enhanced PS2 chosen here and then saved
// once by an older version is read as "auto" again.
const MADE = 2;
function load(dir) {
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8'));
    if (saved && saved.made === undefined && saved.preset === 'ps2') saved.preset = 'auto';
    return normalizePrefs(saved);
  } catch { return normalizePrefs(); }
}
// Written to a temporary file and renamed, so a crash never leaves half a file.
function save(dir, prefs) {
  const value = normalizePrefs(prefs);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, FILE), tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ made: MADE, ...value }, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  return value;
}
module.exports = { FILE, load, save, merge: mergePrefs, DEFAULTS: VIEW_DEFAULTS };
