'use strict';
// Persistent arrival/departure and orientation state. This file contains preferences only;
// fictional presentation never becomes operational state and tutorial completion is validated
// by the renderer against the live summary before it is recorded.
const fs = require('node:fs');
const path = require('node:path');

const FILE = 'cinematic.json';
const DEFAULTS = Object.freeze({
  opening: true,
  closing: true,
  shortened: false,
  tutorial: true,
  reducedMotion: false,
  narration: false,
  musicVolume: 50,
  subtitleSize: 'medium',
  orientationVersion: 1,
  openingSeen: false,
  tutorialCompleted: false,
  tutorialChapter: 0,
});
const CHAPTERS = 8;
const SUBTITLE_SIZES = ['small', 'medium', 'large'];
const integer = (value, min, max, fallback) => Number.isInteger(value) && value >= min && value <= max ? value : fallback;

function normalize(input = {}, base = DEFAULTS) {
  const src = input && typeof input === 'object' ? input : {};
  const old = base && typeof base === 'object' ? base : DEFAULTS;
  const out = {
    opening: typeof src.opening === 'boolean' ? src.opening : old.opening !== false,
    closing: typeof src.closing === 'boolean' ? src.closing : old.closing !== false,
    shortened: typeof src.shortened === 'boolean' ? src.shortened : !!old.shortened,
    tutorial: typeof src.tutorial === 'boolean' ? src.tutorial : old.tutorial !== false,
    reducedMotion: typeof src.reducedMotion === 'boolean' ? src.reducedMotion : !!old.reducedMotion,
    narration: typeof src.narration === 'boolean' ? src.narration : !!old.narration,
    musicVolume: integer(Number(src.musicVolume), 0, 100, integer(old.musicVolume, 0, 100, DEFAULTS.musicVolume)),
    subtitleSize: SUBTITLE_SIZES.includes(src.subtitleSize) ? src.subtitleSize : SUBTITLE_SIZES.includes(old.subtitleSize) ? old.subtitleSize : DEFAULTS.subtitleSize,
    orientationVersion: integer(src.orientationVersion, 1, 999, integer(old.orientationVersion, 1, 999, DEFAULTS.orientationVersion)),
    openingSeen: typeof src.openingSeen === 'boolean' ? src.openingSeen : !!old.openingSeen,
    tutorialCompleted: typeof src.tutorialCompleted === 'boolean' ? src.tutorialCompleted : !!old.tutorialCompleted,
    tutorialChapter: integer(src.tutorialChapter, 0, CHAPTERS, integer(old.tutorialChapter, 0, CHAPTERS, 0)),
  };
  if (out.tutorialCompleted) out.tutorialChapter = CHAPTERS;
  return out;
}
function merge(current, change) {
  return normalize({ ...normalize(current), ...(change && typeof change === 'object' ? change : {}) }, normalize(current));
}
function load(dir) {
  try { return normalize(JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8'))); }
  catch { return normalize(); }
}
function save(dir, prefs) {
  const value = normalize(prefs);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, FILE), tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  return value;
}
module.exports = { FILE, CHAPTERS, DEFAULTS, normalize, merge, load, save };
