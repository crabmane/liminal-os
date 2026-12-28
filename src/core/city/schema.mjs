// The city contract, format "liminal-city/1": what may be saved, exported and imported.
// Everything that crosses a boundary (the window's IPC call, a file the owner picks, the Godot
// edition) goes through these validators. Unknown fields and unknown versions are refused.
import { STYLES, PLUGIN_TYPE, typeOf } from './types.mjs';
import { PANELS } from './looks.mjs';
import { CHUNK } from './districts.mjs';

export const FORMAT = 'liminal-city/1';
export const DEFAULT_SEED = 'liminal-city';
export const LIMITS = Object.freeze({
  buildings: 512, overrides: 2048, removed: 2048, importBytes: 512 * 1024,
  coord: 4096 * CHUNK, floors: 60, side: 52, name: 60,
});
const seedFormat = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,31}$/;
const ID = /^(g_-?\d{1,5}_-?\d{1,5}_\d{1,2}|u_[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-z]{3,16}\.[a-z0-9-]{2,40})$/;
const PANEL = /^[a-z][a-z0-9-]{1,23}$/;
const ARG = /^[A-Za-z0-9_-]{1,24}$/;
const ACTIONS = Object.freeze(['finder', 'map', 'travel', 'room']);
// Control characters and the bidi overrides never belong in a name shown on a sign.
const UNSAFE = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/;

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const int = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
function only(v, keys, what) {
  if (!plain(v)) throw Error(what + ' must be an object.');
  for (const k of Object.keys(v)) if (!keys.includes(k)) throw Error(`${what} has an unknown field "${String(k).slice(0, 40)}".`);
  return v;
}
export function validSeed(v) {
  if (typeof v !== 'string' || !seedFormat.test(v) || v.trim() !== v) throw Error('Use 1 to 32 letters, numbers, spaces, underscores or hyphens for the city seed.');
  return v;
}
export function validId(v) {
  if (typeof v !== 'string' || !ID.test(v)) throw Error('That is not a city building id.');
  return v;
}
export function validName(v) {
  if (typeof v !== 'string') throw Error('A name must be text.');
  const s = v.trim();
  if (!s || [...s].length > LIMITS.name || UNSAFE.test(s)) throw Error(`A name is 1 to ${LIMITS.name} visible characters.`);
  return s;
}
// What a building opens: null (nothing), { panel } or { action, arg }.
export function validApp(v) {
  if (v === null) return null;
  if (!plain(v)) throw Error('An assigned app must be a panel or an action.');
  if (Object.hasOwn(v, 'panel')) {
    only(v, ['panel', 'arg'], 'An assigned app');
    if (typeof v.panel !== 'string' || !PANEL.test(v.panel)) throw Error('That is not a panel id.');
    if (v.arg === undefined || v.arg === null) return { panel: v.panel };
    if (typeof v.arg !== 'string' || !ARG.test(v.arg)) throw Error('That panel argument is not valid.');
    return { panel: v.panel, arg: v.arg };
  }
  only(v, ['action', 'arg'], 'An assigned app');
  if (!ACTIONS.includes(v.action)) throw Error('That is not a city action.');
  const arg = v.arg ?? null;
  if (arg !== null && (typeof arg !== 'string' || !PANEL.test(arg))) throw Error('That action argument is not valid.');
  return { action: v.action, arg };
}
const look = (v, out) => {
  if (v.name !== undefined) out.name = validName(v.name);
  // A plugin's type stays valid in a saved city while its plugin is off: the building is kept and says why it opens nothing.
  if (v.type !== undefined) { if (typeof v.type !== 'string' || (!typeOf(v.type) && !PLUGIN_TYPE.test(v.type))) throw Error('Unknown building type.'); out.type = v.type; }
  if (v.style !== undefined) { if (!STYLES.includes(v.style)) throw Error('Unknown building style.'); out.style = v.style; }
  if (v.tint !== undefined) { if (!int(v.tint, 0, 3)) throw Error('A tint is 0 to 3.'); out.tint = v.tint; }
  if (v.floors !== undefined) { if (!int(v.floors, 1, LIMITS.floors)) throw Error(`A building has 1 to ${LIMITS.floors} floors.`); out.floors = v.floors; }
  if (v.app !== undefined) out.app = validApp(v.app);
  return out;
};
// A change to a generated or named building. Position and size of those never change.
export function validOverride(v) {
  only(v, ['name', 'type', 'style', 'tint', 'floors', 'app'], 'A building change');
  const out = look(v, {});
  if (!Object.keys(out).length) throw Error('A building change must change something.');
  return out;
}
// A building the owner placed. x, z is its north-west corner in metres; rot is the door side.
export function validBuilding(v) {
  only(v, ['id', 'name', 'type', 'style', 'tint', 'floors', 'app', 'x', 'z', 'w', 'd', 'rot'], 'A building');
  const out = { id: validId(v.id) };
  if (!out.id.startsWith('u_')) throw Error('A placed building needs an id that starts with u_.');
  for (const k of ['name', 'type', 'style', 'floors']) if (v[k] === undefined) throw Error(`A placed building needs "${k}".`);
  look({ tint: 0, ...v }, out);
  for (const k of ['x', 'z']) { if (!int(v[k], -LIMITS.coord, LIMITS.coord)) throw Error('That place is outside the city.'); out[k] = v[k]; }
  for (const k of ['w', 'd']) { if (!int(v[k], 4, LIMITS.side)) throw Error(`A building is 4 to ${LIMITS.side} metres on a side.`); out[k] = v[k]; }
  if (!int(v.rot ?? 0, 0, 3)) throw Error('A door faces south (0), west (1), north (2) or east (3).');
  out.rot = v.rot ?? 0;
  return out;
}
export const emptyEdits = () => ({ buildings: [], overrides: {}, removed: [] });
export function validEdits(v) {
  only(v, ['buildings', 'overrides', 'removed'], 'City edits');
  if (!Array.isArray(v.buildings) || v.buildings.length > LIMITS.buildings) throw Error(`A city keeps at most ${LIMITS.buildings} placed buildings.`);
  if (!plain(v.overrides) || Object.keys(v.overrides).length > LIMITS.overrides) throw Error('Too many building changes.');
  if (!Array.isArray(v.removed) || v.removed.length > LIMITS.removed) throw Error('Too many removed buildings.');
  const buildings = v.buildings.map(validBuilding), ids = new Set(buildings.map((b) => b.id));
  if (ids.size !== buildings.length) throw Error('Two placed buildings share an id.');
  const overrides = {};
  for (const [id, o] of Object.entries(v.overrides)) { if (validId(id).startsWith('u_')) throw Error('Change a placed building directly.'); overrides[id] = validOverride(o); }
  const removed = [...new Set(v.removed.map(validId))];
  if (removed.some((id) => id.startsWith('u_'))) throw Error('A placed building is deleted, not listed as removed.');
  return { buildings, overrides, removed };
}
// A whole saved layout, as exported to a file and read by either edition.
export function validLayout(v) {
  only(v, ['format', 'seed', 'name', 'edits'], 'A city layout');
  if (v.format !== FORMAT) throw Error(`This is not a ${FORMAT} layout.`);
  return { format: FORMAT, seed: validSeed(v.seed), name: v.name === undefined ? 'City layout' : validName(v.name), edits: validEdits(v.edits) };
}
export function parseLayout(text) {
  if (typeof text !== 'string' || text.length > LIMITS.importBytes) throw Error('A city layout file is at most 512 KB of text.');
  let v;
  try { v = JSON.parse(text); } catch { throw Error('That file is not valid JSON. Nothing was changed.'); }
  return validLayout(v);
}

// One building type declared by a plugin, checked. A plugin building is data: a name, a look and,
// if it opens anything, a panel the app already has. It brings no screen and no code.
const PART = /^[a-z][a-z0-9-]{0,29}$/;
const TYPE_KEYS = Object.freeze(['id', 'name', 'style', 'floors', 'about', 'opens']);
export function validPluginType(pluginId, def) {
  if (typeof pluginId !== 'string' || !PART.test(pluginId)) throw Error('A plugin id is 1 to 30 lowercase letters, digits and hyphens.');
  if (!plain(def)) throw Error('A city building is an object.');
  for (const k of Object.keys(def)) if (!TYPE_KEYS.includes(k)) throw Error(`A city building has no "${String(k).slice(0, 30)}".`);
  if (typeof def.id !== 'string' || !PART.test(def.id)) throw Error('A city building id is 1 to 30 lowercase letters, digits and hyphens.');
  const label = validName(def.name);
  if (!STYLES.includes(def.style)) throw Error(`The city building ${def.id} needs a style: ${STYLES.join(', ')}.`);
  if (!Number.isInteger(def.floors) || def.floors < 1 || def.floors > LIMITS.floors) throw Error(`The city building ${def.id} has 1 to ${LIMITS.floors} floors.`);
  if (typeof def.about !== 'string' || !def.about.trim() || def.about.length > 200 || /[\u0000-\u001f\u007f]/.test(def.about)) throw Error(`The city building ${def.id} needs a line about it, up to 200 characters.`);
  let opens = null;
  if (def.opens !== undefined && def.opens !== null) {
    if (!plain(def.opens) || Object.keys(def.opens).length !== 1 || !Object.hasOwn(PANELS, def.opens.panel)) throw Error(`The city building ${def.id} may open one of the app's own panels: ${Object.keys(PANELS).join(', ')}.`);
    opens = { panel: def.opens.panel };
  }
  return { id: `plugin.${pluginId}.${def.id}`, label, style: def.style, floors: def.floors, opens, about: def.about.trim(), plugin: pluginId };
}
