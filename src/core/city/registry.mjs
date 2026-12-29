// The building registration record: everything the city knows about one building, in one shape,
// for the window, the directory, tests and (as data) plugins. Thirteen fields, named in
// BUILDING_FIELDS and described in docs/city/BUILDING_API.md. A record is read from the
// generated city, the owner's edits and the app's recorded state; it is never stored.
import { CHUNK, DISTRICTS, district } from './districts.mjs';
import { typeOf, opensOf, PLUGIN_TYPE } from './types.mjs';
import { opensLabel } from './looks.mjs';
import { interior } from './interior.mjs';
import { liveOf } from './live.mjs';
import { FORMAT } from './schema.mjs';
import { peopleOf } from './people.mjs';

export const BUILDING_FIELDS = Object.freeze(['id', 'type', 'districtId', 'coordinates', 'app', 'points', 'interior', 'status', 'employees', 'telemetry', 'permissions', 'customization', 'persistence']);

// Whether a building opens something, and if not, why, in words. hasPanel says which panels the
// running app has: a building never pretends to a screen that is not there.
export function accessOf(building, hasPanel = () => true) {
  const opens = opensOf(building), type = typeOf(building.type);
  if (!type && PLUGIN_TYPE.test(building.type)) return { state: 'plugin_off', reason: 'The plugin this building came from is not switched on.' };
  if (!opens) return type?.scenery ? { state: 'scenery', reason: 'Scenery. Nothing runs here.' } : { state: 'unassigned', reason: 'No app is assigned to this building.' };
  if (opens.panel && !hasPanel(opens.panel)) return { state: 'not_built', reason: 'Not built yet: this version has no “' + opens.panel + '” screen.' };
  return { state: 'open', reason: null };
}

// pulse: pulseOf(...) from live.mjs or null. employees: ids of the agents whose workplace this is.
export function registration(building, { pulse = null, hasPanel = () => true, employees = [] } = {}) {
  const type = typeOf(building.type), opens = opensOf(building), access = accessOf(building, hasPanel), room = interior(building), live = liveOf(building, pulse);
  const placed = building.origin === 'user', named = building.origin === 'landmark', does = access.state === 'open' ? 'open' : 'explain';
  return {
    id: building.id, type: building.type, districtId: building.districtId,
    coordinates: { x: building.x, z: building.z, w: building.w, d: building.d, h: building.h, floors: building.floors, rot: building.rot, door: [...building.door], chunk: [Math.floor(building.x / CHUNK), Math.floor(building.z / CHUNK)] },
    app: opens ? { ...opens, label: opensLabel(opens) } : null,
    points: [{ id: 'door', space: 'street', x: building.door[0], z: building.door[1], does },
      ...(room ? room.points.map((p) => ({ id: p.id, space: 'room', x: p.x, z: p.z, does: p.kind === 'exit' ? 'leave' : does })) : [])],
    interior: room ? { kind: room.kind, name: room.name, w: room.w, d: room.d, parts: room.parts.length, seats: room.seats.length } : null,
    status: { state: access.state, reason: access.reason, fiction: !!type?.fiction, activity: live ? live.state : null, line: live ? live.line : null },
    employees: [...employees],
    telemetry: live ? { source: live.source, share: live.share, readings: live.readings } : null,
    permissions: { open: access.state === 'open', enter: !!room, rename: true, assign: true, restyle: true, move: placed, remove: !named },
    customization: { name: building.name, style: building.style, tint: building.tint, floors: building.floors, app: building.app ?? null, edited: placed || !!building.edited },
    persistence: { format: FORMAT, origin: building.origin, saved: placed ? 'placed' : building.edited ? 'changed' : 'generated', plugin: type?.plugin ?? null },
  };
}

const WORDS_OF_POSE = Object.freeze({ waiting: 'waiting for you', idle: 'idle', off_duty: 'off duty', working: 'working', held: 'held' });
const cap = (s) => s.replace(/^the /, '').replace(/^./, (c) => c.toUpperCase());
const WORD = Object.freeze({ planning: 'planning', working: 'working', tool: 'using a tool', collaborating: 'working with a colleague', testing: 'testing', approval: 'waiting for you', dependencies: 'waiting on other work', blocked: 'held', failed: 'held', idle: 'idle' });
// Everything fast travel can find: districts, buildings, the apps behind them and, from the
// app's recorded state, agents, projects and departments. Each entry leads to a building.
// buildings is directory(seed, edits); state is the window's harnessState answer or null.
export function cityIndex(buildings, state = null) {
  const out = [], first = (...types) => { for (const t of types) { const b = buildings.find((x) => x.type === t); if (b) return b; } return null; };
  for (const d of DISTRICTS) { const b = buildings.find((x) => x.districtId === d.id); if (b) out.push({ kind: 'district', label: `${d.n} ${d.name}`, hay: d.name + ' district', building: b }); }
  for (const b of buildings) { const d = district(b.districtId); out.push({ kind: 'building', label: `${b.name} · ${d ? d.name : 'Outer city'}`, hay: b.name + ' ' + (d?.name ?? ''), building: b }); }
  const panels = new Set();
  for (const b of buildings) {
    const o = opensOf(b);
    if (!o?.panel || panels.has(o.panel)) continue;
    panels.add(o.panel);
    out.push({ kind: 'app', label: `${cap(opensLabel(o))} · app, in ${b.name}`, hay: opensLabel(o) + ' app ' + o.panel, building: b });
  }
  if (state && typeof state === 'object') {
    const projects = first('project_office', 'admin_tower'), departments = first('department_office', 'org_hq', 'admin_tower'), library = first('infinite_library', 'memory_bank');
    const text = (v, n = 60) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n) : '');
    // An agent leads to where it is right now: its seat's building when working, a door when not.
    for (const p of peopleOf(state, buildings)) { const b = buildings.find((x) => x.id === p.place.buildingId); if (b) out.push({ kind: 'agent', label: `${p.name} · agent, ${p.profession}, ${p.pose === 'working' || p.pose === 'held' ? WORD[state.agents.find((a) => a.id === p.id)?.state] ?? 'idle' : WORDS_OF_POSE[p.pose]}`, hay: `${p.name} ${p.profession} agent`, building: b, entity: p.id }); }
    if (projects) for (const p of Array.isArray(state.projects) ? state.projects : []) out.push({ kind: 'project', label: `${text(p.name)} · project`, hay: `${text(p.name)} project`, building: projects, entity: p.id });
    if (departments) for (const d of Array.isArray(state.departments) ? state.departments : []) out.push({ kind: 'department', label: `${text(d.name)} · department`, hay: `${text(d.name)} department`, building: departments, entity: d.id });
    if (library && Number.isInteger(state.memories)) out.push({ kind: 'documents', label: `Documents and memories (${state.memories}) · in ${library.name}`, hay: 'documents memories notes knowledge files', building: library });
  }
  return out;
}
// A found document as an entry: it leads to the library, where the Memory Archive holds it.
export function documentEntry(buildings, memory) {
  const library = buildings.find((b) => b.type === 'infinite_library') ?? buildings.find((b) => b.type === 'memory_bank');
  if (!library || !memory || typeof memory.title !== 'string') return null;
  const title = memory.title.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 60);
  return { kind: 'document', label: `${title} · document, in ${library.name}`, hay: title + ' document', building: library, entity: memory.id };
}
