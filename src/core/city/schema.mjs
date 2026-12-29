// The city contract, format "liminal-city/1": what may be saved, exported and imported.
// Everything that crosses a boundary (the window's IPC call, a file the owner picks, the Godot
// edition) goes through these validators. Unknown fields and unknown versions are refused.
import { STYLES, PLUGIN_TYPE, typeOf } from './types.mjs';
import { PANELS, THEME_IDS } from './looks.mjs';
import { ROOM_KINDS } from './interior.mjs';
import { part, KIT } from './kit.mjs';
import { CHUNK, ZONE_IDS } from './districts.mjs';
import { WEAR, HAT_IDS } from './people.mjs';

export const FORMAT = 'liminal-city/1';
export const DEFAULT_SEED = 'liminal-city';
export const LIMITS = Object.freeze({
  buildings: 512, overrides: 2048, removed: 2048, importBytes: 512 * 1024, posts: 512, homes: 512, wear: 512, districts: 256, blocks: 1024, props: 512, models: 128, assets: 24, assetBytes: 2 * 1024 * 1024, assetTriangles: 20000, assetSide: 60,
  coord: 4096 * CHUNK, floors: 60, side: 52, name: 60,
  rooms: 256, furniture: 40, cleared: 60, templateBytes: 64 * 1024,
});
const seedFormat = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,31}$/;
const ID = /^(g_-?\d{1,5}_-?\d{1,5}_\d{1,2}|u_[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-z]{3,16}\.[a-z0-9-]{2,40})$/;
const PANEL = /^[a-z][a-z0-9-]{1,23}$/;
const ROOM_KEY = /^[a-f0-9]{8}$/;
const ARG = /^[A-Za-z0-9_-]{1,24}$/;
const ACTIONS = Object.freeze(['finder', 'map', 'travel', 'room']);
// Control characters and the bidi overrides never belong in a name shown on a sign.
const UNSAFE = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/;

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const int = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
// A field name from outside, as it may be quoted back in a refusal: short, and with anything that is
// not plain printable text replaced, so a file cannot write control or direction-changing characters
// into a message the owner reads.
const quoted = (k) => String(k).slice(0, 30).replace(/[^\x20-\x7e]/g, '?');
function only(v, keys, what) {
  if (!plain(v)) throw Error(what + ' must be an object.');
  for (const k of Object.keys(v)) if (!keys.includes(k)) throw Error(`${what} has an unknown field "${quoted(k)}".`);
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
  if (v.room !== undefined) { if (!ROOM_KINDS.includes(v.room)) throw Error('Unknown kind of room.'); out.room = v.room; }
  return out;
};
// A change to a generated or named building. Position and size of those never change.
export function validOverride(v) {
  only(v, ['name', 'type', 'style', 'tint', 'floors', 'app', 'room'], 'A building change');
  const out = look(v, {});
  if (!Object.keys(out).length) throw Error('A building change must change something.');
  return out;
}
// A building the owner placed. x, z is its north-west corner in metres; rot is the door side.
export function validBuilding(v) {
  only(v, ['id', 'name', 'type', 'style', 'tint', 'floors', 'app', 'room', 'roomKey', 'x', 'z', 'w', 'd', 'rot'], 'A building');
  const out = { id: validId(v.id) };
  if (!out.id.startsWith('u_')) throw Error('A placed building needs an id that starts with u_.');
  for (const k of ['name', 'type', 'style', 'floors']) if (v[k] === undefined) throw Error(`A placed building needs "${k}".`);
  look({ tint: 0, ...v }, out);
  for (const k of ['x', 'z']) { if (!int(v[k], -LIMITS.coord, LIMITS.coord)) throw Error('That place is outside the city.'); out[k] = v[k]; }
  for (const k of ['w', 'd']) { if (!int(v[k], 4, LIMITS.side)) throw Error(`A building is 4 to ${LIMITS.side} metres on a side.`); out[k] = v[k]; }
  if (!int(v.rot ?? 0, 0, 3)) throw Error('A door faces south (0), west (1), north (2) or east (3).');
  out.rot = v.rot ?? 0;
  // A building placed from a template keeps the template's room: the key its small differences are drawn from.
  if (v.roomKey !== undefined) { if (typeof v.roomKey !== 'string' || !ROOM_KEY.test(v.roomKey)) throw Error('That is not a room key.'); out.roomKey = v.roomKey; }
  return out;
}
// The rest of what an owner can arrange. All of it is optional in a saved city, so a city saved by
// an earlier version reads as one with none of it.
const AGENT = /^[A-Za-z0-9_-]{1,64}$/, OUTER = /^outer_-?\d{1,4}_-?\d{1,4}$/, BLOCK = /^-?\d{1,5},-?\d{1,5}$/, PROP = /^k_[a-f0-9]{8}$/, COLOR = /^#[0-9a-f]{6}$/;
export const BLOCK_PATTERNS = Object.freeze(['park', 'plaza']);
// A street part the owner stood somewhere: one of the kit's street, nature or vehicle parts.
export const PLACEABLE = Object.freeze(['street', 'nature', 'vehicle']);
export function validProp(v) {
  only(v, ['id', 'part', 'x', 'z', 'rot'], 'A placed part');
  if (typeof v.id !== 'string' || !PROP.test(v.id)) throw Error('A placed part needs an id.');
  const k = typeof v.part === 'string' ? part(v.part) : null;
  if (!k || !PLACEABLE.includes(k.category)) throw Error('That is not a part that can be placed in the street.');
  for (const c of ['x', 'z']) if (!int(v[c], -LIMITS.coord, LIMITS.coord)) throw Error('That place is outside the city.');
  if (!int(v.rot ?? 0, 0, 3)) throw Error('A part faces south (0), west (1), north (2) or east (3).');
  return { id: v.id, part: v.part, x: v.x, z: v.z, rot: v.rot ?? 0 };
}
export function validDistrict(v) {
  only(v, ['name', 'color', 'zone'], 'A district');
  const out = { name: validName(v.name) };
  if (v.zone !== undefined) { if (typeof v.zone !== 'string' || !ZONE_IDS.includes(v.zone)) throw Error('Unknown zoning for a district.'); out.zone = v.zone; }
  if (v.color !== undefined) { if (typeof v.color !== 'string' || !COLOR.test(v.color)) throw Error('A district colour is written like #7fe9ff.'); out.color = v.color; }
  return out;
}
export function validBlock(v) {
  only(v, ['pattern', 'street'], 'A block');
  const out = {};
  if (v.pattern !== undefined) { if (!BLOCK_PATTERNS.includes(v.pattern)) throw Error('A block can be laid out as a park or a plaza.'); out.pattern = v.pattern; }
  if (v.street !== undefined) { if (v.street !== 'walk') throw Error('A block\'s streets are roads, or "walk" for people only.'); out.street = 'walk'; }
  if (!Object.keys(out).length) throw Error('A block change must change something.');
  return out;
}
// A 3D model the owner imported, stood somewhere. The model itself is kept by the store, not in
// the city document; a placement names it by the id the store gave it.
const ASSET = /^m_[a-f0-9]{12}$/, MODEL = /^q_[a-f0-9]{8}$/;
export const validAssetId = (id) => { if (typeof id !== 'string' || !ASSET.test(id)) throw Error('That is not an imported model.'); return id; };
export function validModel(v) {
  only(v, ['id', 'asset', 'x', 'z', 'rot', 'scale'], 'A placed model');
  if (typeof v.id !== 'string' || !MODEL.test(v.id)) throw Error('A placed model needs an id.');
  for (const c of ['x', 'z']) if (!int(v[c], -LIMITS.coord, LIMITS.coord)) throw Error('That place is outside the city.');
  if (!int(v.rot ?? 0, 0, 3)) throw Error('A model faces south (0), west (1), north (2) or east (3).');
  if (!int(v.scale ?? 100, 10, 400)) throw Error('A model is shown at 10 to 400 percent of its size.');
  return { id: v.id, asset: validAssetId(v.asset), x: v.x, z: v.z, rot: v.rot ?? 0, scale: v.scale ?? 100 };
}
// ---- furniture in a room -----------------------------------------------------------------------------
// What an owner may stand in a building's room: the kit's furniture and the two floor-standing
// machines. A piece stands on the floor on a half-metre grid, in the room's own coordinates.
export const ROOM_PARTS = Object.freeze(KIT.filter((p) => p.category === 'furniture' || p.id === 'server_rack' || p.id === 'console_desk').map((p) => p.id));
const FURNITURE = /^f_[a-f0-9]{8}$/, GENERATED = /^[a-z][a-z0-9_]{1,23}@\d{1,2}(\.\d{1,2})?,\d{1,2}(\.\d{1,2})?$/;
const half = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi && Number.isInteger(v * 2);
export const validFurnitureId = (id) => { if (typeof id !== 'string' || !FURNITURE.test(id)) throw Error('That is not a piece of furniture you placed.'); return id; };
// The name a generated piece of a room goes by when it is taken out: its part and where it stood.
export const validGeneratedKey = (key) => { if (typeof key !== 'string' || !GENERATED.test(key)) throw Error('That is not a piece of this room.'); return key; };
export function validFurniture(v) {
  only(v, ['id', 'part', 'x', 'z', 'rot'], 'A piece of furniture');
  validFurnitureId(v.id);
  if (typeof v.part !== 'string' || !ROOM_PARTS.includes(v.part)) throw Error('That is not a part that can be stood in a room.');
  for (const c of ['x', 'z']) if (!half(v[c], 0.5, 23.5)) throw Error('A piece of furniture stands on a half-metre grid inside the room.');
  if (!int(v.rot ?? 0, 0, 3)) throw Error('A piece of furniture faces south (0), west (1), north (2) or east (3).');
  return { id: v.id, part: v.part, x: v.x, z: v.z, rot: v.rot ?? 0 };
}
// One room as its owner furnished it: pieces added, and generated pieces taken out.
export function validRoomEdit(v) {
  only(v, ['added', 'removed'], 'A furnished room');
  if (v.added !== undefined && (!Array.isArray(v.added) || v.added.length > LIMITS.furniture)) throw Error(`A room keeps at most ${LIMITS.furniture} pieces of your furniture.`);
  if (v.removed !== undefined && (!Array.isArray(v.removed) || v.removed.length > LIMITS.cleared)) throw Error('Too many pieces were taken out of one room.');
  const added = (v.added ?? []).map(validFurniture), removed = [...new Set((v.removed ?? []).map(validGeneratedKey))];
  if (new Set(added.map((f) => f.id)).size !== added.length) throw Error('Two pieces of furniture share an id.');
  if (!added.length && !removed.length) throw Error('A furnished room must change something.');
  return { added, removed };
}
export const validOuter = (id) => { if (typeof id !== 'string' || !OUTER.test(id)) throw Error('Only a district past the first twelve can be renamed.'); return id; };
export const validBlockKey = (key) => { if (typeof key !== 'string' || !BLOCK.test(key)) throw Error('That is not a block.'); return key; };
export const validAgentId = (id) => { if (typeof id !== 'string' || !AGENT.test(id)) throw Error('That is not an agent.'); return id; };
export const validTheme = (id) => { if (!THEME_IDS.includes(id)) throw Error('Unknown city theme.'); return id; };
// What an agent's character wears, by the owner's choice: an index into each palette and a hat.
// At least one of the three; what is left out stays as the agent's HR avatar has it.
export function validWear(v) {
  only(v, ['top', 'bottom', 'hat'], 'Clothing');
  const out = {};
  if (v.top !== undefined) { if (!int(v.top, 0, WEAR.tops.length - 1)) throw Error('That is not one of the tops.'); out.top = v.top; }
  if (v.bottom !== undefined) { if (!int(v.bottom, 0, WEAR.bottoms.length - 1)) throw Error('That is not one of the trousers.'); out.bottom = v.bottom; }
  if (v.hat !== undefined) { if (!HAT_IDS.includes(v.hat)) throw Error('That is not one of the hats.'); out.hat = v.hat; }
  if (!Object.keys(out).length) throw Error('Clothing names a top, trousers or a hat.');
  return out;
}
export const emptyEdits = () => ({ buildings: [], overrides: {}, removed: [], posts: {}, homes: {}, wear: {}, districts: {}, blocks: {}, props: [], models: [], rooms: {}, theme: 'standard' });
const table = (v, max, what, key, value) => {
  if (v === undefined) return {};
  if (!plain(v) || Object.keys(v).length > max) throw Error(`Too many ${what}.`);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [key(k), value(x)]));
};
export function validEdits(v) {
  only(v, ['buildings', 'overrides', 'removed', 'posts', 'homes', 'wear', 'districts', 'blocks', 'props', 'models', 'rooms', 'theme'], 'City edits');
  if (!Array.isArray(v.buildings) || v.buildings.length > LIMITS.buildings) throw Error(`A city keeps at most ${LIMITS.buildings} placed buildings.`);
  if (!plain(v.overrides) || Object.keys(v.overrides).length > LIMITS.overrides) throw Error('Too many building changes.');
  if (!Array.isArray(v.removed) || v.removed.length > LIMITS.removed) throw Error('Too many removed buildings.');
  const buildings = v.buildings.map(validBuilding), ids = new Set(buildings.map((b) => b.id));
  if (ids.size !== buildings.length) throw Error('Two placed buildings share an id.');
  const overrides = {};
  for (const [id, o] of Object.entries(v.overrides)) { if (validId(id).startsWith('u_')) throw Error('Change a placed building directly.'); overrides[id] = validOverride(o); }
  const removed = [...new Set(v.removed.map(validId))];
  if (removed.some((id) => id.startsWith('u_'))) throw Error('A placed building is deleted, not listed as removed.');
  if (v.props !== undefined && (!Array.isArray(v.props) || v.props.length > LIMITS.props)) throw Error(`A city keeps at most ${LIMITS.props} placed parts.`);
  const props = (v.props ?? []).map(validProp);
  if (new Set(props.map((p) => p.id)).size !== props.length) throw Error('Two placed parts share an id.');
  if (v.models !== undefined && (!Array.isArray(v.models) || v.models.length > LIMITS.models)) throw Error(`A city keeps at most ${LIMITS.models} placed models.`);
  const models = (v.models ?? []).map(validModel);
  if (new Set(models.map((m) => m.id)).size !== models.length) throw Error('Two placed models share an id.');
  return { buildings, overrides, removed,
    posts: table(v.posts, LIMITS.posts, 'placed agents', validAgentId, validId),
    homes: table(v.homes, LIMITS.homes, 'chosen homes', validAgentId, validId), wear: table(v.wear, LIMITS.wear, 'dressed agents', validAgentId, validWear), districts: table(v.districts, LIMITS.districts, 'renamed districts', validOuter, validDistrict),
    blocks: table(v.blocks, LIMITS.blocks, 'changed blocks', validBlockKey, validBlock), props, models,
    rooms: table(v.rooms, LIMITS.rooms, 'furnished rooms', validId, validRoomEdit), theme: v.theme === undefined ? 'standard' : validTheme(v.theme) };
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

// ---- one building as a file ----------------------------------------------------------------------------
// A building with its room, without a place: what it is called, how it looks, how big it is, what
// room it has and how that room was furnished. Placing one mints a new id; a template never
// carries an id, a position, an app or anything of the world it came from.
export const BUILDING_FORMAT = 'liminal-city-building/1';
const TEMPLATE_KEYS = Object.freeze(['name', 'type', 'style', 'tint', 'floors', 'w', 'd', 'room', 'roomKey']);
export function validBuildingTemplate(v) {
  only(v, ['format', 'building', 'room'], 'A building template');
  if (v.format !== BUILDING_FORMAT) throw Error(`This is not a ${BUILDING_FORMAT} file.`);
  only(v.building, TEMPLATE_KEYS, 'A template\'s building');
  // Checked as the placed building it will become, on a spot that is always inside the city.
  const b = validBuilding({ ...v.building, id: 'u_00000000-0000-0000-0000-000000000000', x: 0, z: 0, rot: 0 });
  const building = Object.fromEntries(TEMPLATE_KEYS.filter((k) => b[k] !== undefined).map((k) => [k, b[k]]));
  return { format: BUILDING_FORMAT, building, room: v.room === undefined ? null : validRoomEdit(v.room) };
}
export function parseBuildingTemplate(text) {
  if (typeof text !== 'string' || text.length > LIMITS.templateBytes) throw Error('A building template file is at most 64 KB of text.');
  let v;
  try { v = JSON.parse(text); } catch { throw Error('That file is not valid JSON. Nothing was changed.'); }
  return validBuildingTemplate(v);
}

// One building type declared by a plugin, checked. A plugin building is data: a name, a look and,
// if it opens anything, a panel the app already has. It brings no screen and no code.
const PART = /^[a-z][a-z0-9-]{0,29}$/;
const TYPE_KEYS = Object.freeze(['id', 'name', 'style', 'floors', 'about', 'opens']);
export function validPluginType(pluginId, def) {
  if (typeof pluginId !== 'string' || !PART.test(pluginId)) throw Error('A plugin id is 1 to 30 lowercase letters, digits and hyphens.');
  if (!plain(def)) throw Error('A city building is an object.');
  for (const k of Object.keys(def)) if (!TYPE_KEYS.includes(k)) throw Error(`A city building has no "${quoted(k)}".`);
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
