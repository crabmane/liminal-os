'use strict';
// Comfort and display choices for this computer: motion, effects, light, size, sound and the
// graphics card. They belong to the app, not to a world, so they live beside the worlds in the
// profile folder. Every field is checked; anything unknown falls back to its default.
const fs = require('node:fs');
const path = require('node:path');

const FILE = 'display.json';
const CHOICES = Object.freeze({
  motion: ['system', 'reduce', 'full'],
  effects: ['full', 'balanced', 'low'],
  lighting: ['local', 'night', 'dusk', 'day'],
  scale: [100, 125, 150],
  oledMinutes: [0, 1, 3, 5],
  idleMinutes: [0, 1, 3, 5, 10, 15, 30],
  gpu: ['on', 'off'],
  map: ['flat', '3d'],
});
const CUES = Object.freeze(['approval', 'done', 'failed']);
// A pin is just a name of one existing operator panel. Never a command, URL,
// project ID or script. An older client's display file still loads with no pins.
// The renderer's catalog is checked against this list by the launcher tests.
const DESKTOP_APP_IDS = Object.freeze([
  'command', 'office', 'automation', 'workflows', 'graphs', 'lab',
  'memory', 'research', 'hr', 'staff', 'crew',
  'server', 'market', 'relay', 'settings', 'maintenance',
  'worlds', 'layout', 'ecosystem', 'colony', 'case',
]);
const validPins = value => Array.isArray(value) && value.length <= DESKTOP_APP_IDS.length
  && Array.from(value).every(id => DESKTOP_APP_IDS.includes(id)) && new Set(value).size === value.length;
const DEFAULTS = Object.freeze({
  motion: 'system', effects: 'full', lighting: 'local', scale: 100, gpu: 'on', idleMinutes: 5, map: 'flat', oledMinutes: 0,
  desktopPins: Object.freeze([]),
  sound: Object.freeze({ on: false, volume: 50, approval: true, done: true, failed: true }),
});

const ok = (value, field) => CHOICES[field].includes(value);
// A bad value keeps what was there before (base), and the default only if that is bad too.
const pick = (value, field, base) => (ok(value, field) ? value : ok(base[field], field) ? base[field] : DEFAULTS[field]);
const okVolume = (v) => Number.isInteger(v) && v >= 0 && v <= 100;

// A whole, valid set of choices from anything (a saved file, a renderer request, nothing).
function normalize(input = {}, base = DEFAULTS) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const field of Object.keys(CHOICES)) out[field] = pick(field in src ? src[field] : base[field], field, base);
  const s = src.sound && typeof src.sound === 'object' ? src.sound : {};
  const was = base.sound || DEFAULTS.sound;
  const volume = 'volume' in s ? Number(s.volume) : was.volume;
  out.sound = {
    on: typeof s.on === 'boolean' ? s.on : !!was.on,
    volume: okVolume(volume) ? volume : okVolume(was.volume) ? was.volume : DEFAULTS.sound.volume,
  };
  for (const cue of CUES) out.sound[cue] = typeof s[cue] === 'boolean' ? s[cue] : was[cue] !== false;
  // Invalid updates retain the last valid list, malformed saved lists fall back
  // to no pins. Copy the list rather than keeping a renderer-owned reference.
  const pins = Object.hasOwn(src, 'desktopPins') ? src.desktopPins : base.desktopPins;
  out.desktopPins = [...(validPins(pins) ? pins : validPins(base.desktopPins) ? base.desktopPins : DEFAULTS.desktopPins)];
  return out;
}

// A launch override, never a new saved preference. Keep the operator's choices
// for normal launches even if a client sends the entire effective view back.
const LOW_POWER = Object.freeze({ motion: 'reduce', effects: 'low', lighting: 'night', map: 'flat' });
function forSession(saved, lowPower) {
  return lowPower ? { ...saved, ...LOW_POWER, lowPower: true } : saved;
}

function merge(current, change, lowPower = false) {
  const c = change && typeof change === 'object' ? change : {};
  const next = normalize({ ...current, ...c, sound: { ...current.sound, ...(c.sound && typeof c.sound === 'object' ? c.sound : {}) } }, current);
  if (lowPower) for (const key of Object.keys(LOW_POWER)) next[key] = current[key];
  return next;
}

function load(dir) {
  try { return normalize(JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8'))); }
  catch { return normalize(); }
}

// Written to a temporary file and renamed, so a crash never leaves half a file.
function save(dir, prefs) {
  const value = normalize(prefs);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, FILE), tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  return value;
}

module.exports = { FILE, CHOICES, CUES, DEFAULTS, DESKTOP_APP_IDS, normalize, forSession, merge, load, save };
