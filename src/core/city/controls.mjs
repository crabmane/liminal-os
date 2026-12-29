// The city view's choices for this computer: graphics, camera, comfort and the key for every action.
// Pure data and checks, shared by the window (which applies them) and the main process (which
// saves them in the profile). A saved file never breaks the view: a bad value falls back.
import { CLOCKS, WEATHERS, SEASON_CHOICES } from './atmosphere.mjs';

// 'auto' is the Cinematic look on a device with a graphics card and Enhanced PS2 on one without.
export const PRESET_IDS = Object.freeze(['auto', 'cine', 'modern', 'ps2', 'ps1', 'lite', 'flat']);
export const MODE_IDS = Object.freeze(['first', 'third', 'iso', 'top', 'free']);
export const ACTIONS_LIST = Object.freeze([
  ['forward', 'Walk forward'], ['back', 'Walk back'], ['left', 'Step left'], ['right', 'Step right'],
  ['turnLeft', 'Turn left'], ['turnRight', 'Turn right'], ['sprint', 'Sprint'], ['use', 'Use the nearest door'], ['enter', 'Go inside the nearest building'],
  ['camera', 'Next camera'], ['map', 'Map from above'], ['travel', 'Fast travel'], ['zoomIn', 'Zoom in'], ['zoomOut', 'Zoom out'],
  ['home', 'Back to the plaza'], ['rise', 'Rise (free camera)'], ['sink', 'Sink (free camera)'],
]);
export const ACTION_IDS = Object.freeze(ACTIONS_LIST.map((a) => a[0]));
export const DEFAULT_KEYS = Object.freeze({
  forward: ['w', 'ArrowUp'], back: ['s', 'ArrowDown'], left: ['a'], right: ['d'], turnLeft: ['ArrowLeft'], turnRight: ['ArrowRight'],
  sprint: ['Shift'], use: ['e', 'Enter'], enter: ['r'], camera: ['v'], map: ['m'], travel: ['t'], zoomIn: ['+', '='], zoomOut: ['-', '_'], home: ['Home'], rise: [' '], sink: ['x'],
});
// Keys that keep their meaning everywhere in the app and so cannot be given to a city action.
export const RESERVED_KEYS = Object.freeze(['Escape', 'Tab', 'F6', '?', 'Control', 'Alt', 'Meta']);
const NAMED = Object.freeze(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift', 'Enter', 'Home', 'End', 'PageUp', 'PageDown', 'Backspace', 'Delete', 'Insert', ' ']);
export const MAX_KEYS = 3;

// A key as the city stores it: a named key, or one printable character in lower case.
export function keyOf(key) {
  if (typeof key !== 'string') return null;
  if (NAMED.includes(key)) return key;
  if ([...key].length !== 1) return null;
  const k = key.toLowerCase();
  return /^[!-~]$/.test(k) && !RESERVED_KEYS.includes(k) ? k : null;
}
export const keyLabel = (k) => (k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k.replace(/^Arrow/, 'Arrow '));

// A whole key map or an error that says what is wrong with it. Every action keeps at least one key
// and no key does two things.
export function validKeys(map) {
  if (map === null || typeof map !== 'object' || Array.isArray(map)) throw Error('Controls must list the keys of every action.');
  const out = {}, seen = new Map();
  for (const [id, label] of ACTIONS_LIST) {
    const list = map[id];
    if (!Array.isArray(list) || !list.length || list.length > MAX_KEYS) throw Error(`“${label}” needs 1 to ${MAX_KEYS} keys.`);
    out[id] = list.map((k) => { const key = keyOf(k); if (!key || key !== k) throw Error(`“${label}” has a key that cannot be used.`); return key; });
    if (new Set(out[id]).size !== out[id].length) throw Error(`“${label}” lists a key twice.`);
    for (const k of out[id]) {
      if (seen.has(k)) throw Error(`${keyLabel(k)} is already used for “${seen.get(k)}”.`);
      seen.set(k, label);
    }
  }
  for (const id of Object.keys(map)) if (!ACTION_IDS.includes(id)) throw Error('Unknown city action.');
  return out;
}
export const VIEW_DEFAULTS = Object.freeze({
  preset: 'auto', mode: 'first', fov: 70, sensitivity: 5, invertY: false, toggleSprint: false, minimap: true, labels: true, gamepad: true, passersBy: true, reactions: true, traffic: true,
  clock: 'local', weather: 'auto', season: 'auto', ambience: true, strange: false, streetLife: 'usual', overlay: 'none',
  keys: DEFAULT_KEYS,
});
const RANGE = Object.freeze({ fov: [50, 100], sensitivity: [1, 10] });
const FLAGS = Object.freeze(['invertY', 'toggleSprint', 'minimap', 'labels', 'gamepad', 'passersBy', 'reactions', 'traffic', 'ambience', 'strange']);
// Choices with a fixed list: the hour the city is lit for, its weather and its season (atmosphere.mjs).
// How much scenery is on the streets: a factor on the passers-by and the traffic the seed gives.
export const STREET_LIFE = Object.freeze({ quiet: 0.5, usual: 1, busy: 2 });
// The question the map answers in colour (scenes.mjs has what each one reads). Listed here so this file needs nothing from the scenes.
export const OVERLAY_IDS = Object.freeze(['none', 'projects', 'infrastructure', 'usage']);
const CHOICES = Object.freeze({ clock: CLOCKS, weather: WEATHERS, season: SEASON_CHOICES, streetLife: Object.keys(STREET_LIFE), overlay: OVERLAY_IDS });
const copyKeys = (keys) => Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, [...v]]));

// Actions that came after the first saved key maps (0.49.1). A key map saved before an action
// existed gets that action's usual keys, where they are still free; anything else missing is an error.
const ADDED_LATER = Object.freeze(['enter']);
function withNewActions(map) {
  if (map === null || typeof map !== 'object' || Array.isArray(map)) return map;
  const used = new Set(Object.values(map).flat()), out = { ...map };
  for (const id of ADDED_LATER) {
    if (out[id] !== undefined) continue;
    const free = DEFAULT_KEYS[id].filter((k) => !used.has(k));
    if (free.length) { out[id] = free; for (const k of free) used.add(k); }
  }
  return out;
}
// A whole, valid set of choices from anything: a saved file, a request from the window, nothing.
// A bad value keeps what was there before (base).
export function normalizePrefs(input = {}, base = VIEW_DEFAULTS) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const out = {
    preset: PRESET_IDS.includes(src.preset) ? src.preset : base.preset,
    mode: MODE_IDS.includes(src.mode) ? src.mode : base.mode,
  };
  for (const [field, [lo, hi]] of Object.entries(RANGE)) out[field] = Number.isInteger(src[field]) && src[field] >= lo && src[field] <= hi ? src[field] : base[field];
  for (const flag of FLAGS) out[flag] = typeof src[flag] === 'boolean' ? src[flag] : base[flag];
  for (const [field, list] of Object.entries(CHOICES)) out[field] = list.includes(src[field]) ? src[field] : base[field];
  let keys = base.keys;
  if (src.keys !== undefined) { try { keys = validKeys(withNewActions(src.keys)); } catch { keys = base.keys; } }
  out.keys = copyKeys(keys);
  return out;
}
// A change asked for by the window. Unlike a saved file, a bad key map is an error the person sees.
export function mergePrefs(current, change) {
  const c = change && typeof change === 'object' && !Array.isArray(change) ? change : {};
  if (c.keys !== undefined) validKeys(c.keys);
  return normalizePrefs({ ...current, ...c }, current);
}
// The action a pressed key triggers under a key map, or null.
export function actionFor(keys, key) {
  const k = keyOf(key);
  if (!k) return null;
  for (const id of ACTION_IDS) if (keys[id]?.includes(k)) return id;
  return null;
}
