// Writes what the original colony map answers, so the Rust colony can be held to it: the districts and
// their routes, every ride, the 3D scenery and what moves in it, the 3D camera, and the flat map's shapes.
//   node scripts/rust-colony.mjs          writes editions/rust/cases/colony.json
//   node scripts/rust-colony.mjs --check  fails when that file is out of date
// Lists of numbers are kept as a SHA-256 over what the renderer receives (32-bit floats, little end
// first), a count and a short sample. A sine may differ in its last bit between libraries, so anything
// smaller than a millionth counts as nothing, and `solid` refuses a place or a turn that such a bit could
// carry over to the next float.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { BOUNDS, BRIDGES, CASE_AT, COLONY_ZOOM, DISTRICTS, GATES, HIDDEN_DOORS, LAYERS, PAWN_MAX, SERVICES, crewTitle, crewTone, district, districtOf, isInterchange, neighbour, planRide, reach, rideCard, routesFrom } from '../src/ui/colony-map.mjs';
import { EXTENT, bridgeEnds, buildLive, buildMap, doorSpot, gateSpot, skyFor, spot, trackOf } from '../src/ui/map3d/scene.mjs';

const FILE = new URL('../editions/rust/cases/colony.json', import.meta.url);
const ids = DISTRICTS.map((d) => d.id), sha = (data) => createHash('sha256').update(data).digest('hex');
const close = [];
const single = (v, i) => {
  const f = Math.fround(v), slack = [3e-14, 0, 3e-14, 0, 0, 0, 0, 0, 0, 1e-15][i % 14] ?? 0;
  if (!Number.isFinite(v)) throw new Error('not a number');
  if (Math.abs(f) < 1e-6) return 0;
  if (Math.fround(v - slack) !== Math.fround(v + slack)) close.push([i % 14, v]);
  return f;
};
const solid = (lists, sample = 0) => lists.map((list) => {
  const data = Float32Array.from(list, single), n = list.length / 14;
  return { n, sha: sha(Buffer.from(data.buffer)), ...(sample && n ? { sample: Array.from({ length: Math.min(n, sample) }, (_, i) => Math.floor(i * n / sample)).map((i) => [i, [...data.slice(i * 14, i * 14 + 14)]]) } : {}) };
});

// --- Districts and routes
const plans = ids.flatMap((a) => ids.filter((b) => b !== a).map((b) => { const p = planRide(a, b); return { from: a, to: b, path: p.path, legs: p.legs.map((l) => [l.service.id, l.stops]), interchange: p.interchange && [p.interchange.id, p.interchange.where, p.interchange.to?.id ?? null, p.interchange.after], card: rideCard(p) }; }));
const people = [
  { id: 'a', label: 'Ada', role: 'Builder', status: 'active' }, { id: 'b', label: 'Bo', role: 'Reviewer', status: 'idle', color: '#12AbeF' }, { id: 'c', label: 'Cy', role: 'Researcher', status: 'idle', offDuty: { district: 'midnight' }, color: 'red' },
  { id: 'd', label: 'Dee', role: 'Builder', status: 'idle', offDuty: { district: 'nowhere' } }, { id: 'e', label: 'Eve', role: 'Coordinator', status: 'review', agent: true, profession: 'Oracle' }, { id: 'f', label: 'Fay', role: 'Coordinator', status: 'active', agent: true, profession: 'Oracle' },
  { id: 'g', label: 'Gus', role: 'Reviewer', status: 'blocked', agent: true, profession: 'Poet' }, { id: 'h', label: 'Hal', role: 'Guest', status: 'queued' }, { id: 'i', label: 'Ida', role: 'Guest', status: '' }, { id: 'j', label: 'Jo', role: 'Coordinator', status: 'queued', agent: true, profession: 'Caretaker' },
];
const routes = {
  bridges: BRIDGES, bounds: BOUNDS, zoom: COLONY_ZOOM, pawns: PAWN_MAX,
  services: SERVICES.map((s) => [s.id, s.name, s.color, s.kind === 'lift' ? false : s.loop, s.stops]), interchanges: ids.filter(isInterchange),
  from: ids.map((id) => { const r = routesFrom(id); return { id, walk: r.walk, rail: r.rail.map((x) => [x.line.id, x.stops]), lift: r.lift, gate: r.gate?.side ?? null }; }),
  reach: [['nexus', null], ['backrooms', null], ['mall', ['mall', 'hypernet']], ['hypernet', ['nexus', 'hypernet']]].map(([from, closed]) => ({ from, closed, seen: [...reach(from, BRIDGES, closed)] })),
  neighbours: [...ids, 'nowhere'].map((id) => [id, [[1, 0], [-1, 0], [0, 1], [0, -1], [0.6, 0.8]].map(([x, y]) => neighbour(id, x, y))]),
  rides: { sha: sha(JSON.stringify(plans)), n: plans.length, some: plans.filter((_, i) => i % 7 === 0) },
  people: people.map((m) => ({ ...m, at: districtOf(m), title: crewTitle(m), tone: crewTone(m).toLowerCase() })),
};

// --- The 3D scenery
const PHASES = ['night', 'dawn', 'day', 'dusk'], EFFECTS = ['full', 'balanced', 'low'], USUAL = ['concourse', 'transit', 'hidden'];
const maps = [...PHASES.flatMap((phase) => EFFECTS.map((effects) => ({ phase, effects, layers: USUAL }))),
  ...[[], ['concourse'], ['transit'], ['service'], ['hidden'], ['concourse', 'transit', 'service', 'hidden']].map((layers) => ({ phase: 'night', effects: 'full', layers }))]
  .map((ask, i) => ({ ...ask, lists: solid(buildMap(ask).lists, i ? 0 : 6) }));
const crew = Array.from({ length: 40 }, (_, i) => ({ id: 'c' + i, district: [...ids, 'nowhere', 'nexus', 'nexus'][i % 15], color: ['#ff9c5a', null, '#1Fa39A', 'teal'][i % 4], status: ['idle', 'active', 'blocked', 'review', 'queued', undefined][i % 6] }));
const rides = SERVICES.flatMap((s) => s.stops.flatMap((from, i) => { const to = s.stops[i + 1] ?? (s.loop ? s.stops[0] : null); return to ? [{ service: s.id, from, to, p: (i * 0.37) % 1 }, { service: s.id, from: to, to: from, ahead: 'midnight', p: 1 - (i * 0.21) % 1 }] : []; }));
const live = [
  {}, { crew, time: 12.5 }, { crew, picked: 'c3', selected: 'dreamscape', time: 3 }, { crew: crew.slice(0, 5), picked: 'c0', selected: 'nexus', alerts: ['mall', 'backrooms', 'mall', 'nowhere'], time: 7.25 },
  { crew: crew.slice(0, 5), selected: 'mall', alerts: ['midnight'], time: 7.25, still: true }, { selected: 'nowhere', time: Infinity },
  ...['silver', 'market', 'garden', 'other'].map((caseMark) => ({ caseMark, time: 1 })),
  ...rides.map((ride) => ({ ride, time: 0 })), { ride: { service: 'violet', from: 'mall', to: 'nexus', p: 0.5 } }, { ride: { service: 'glass', from: 'nexus', to: 'archive', p: 9 } }, { ride: { service: 'lift', from: 'nexus', to: 'hypernet', p: NaN } },
].map((state, i) => { const made = buildLive(state); return { state: { ...state, crew: state.crew?.length ?? 0 }, forever: state.time === Infinity, lists: solid(made.lists, i === 3 ? 4 : 0), pawns: [made.pawns.length, sha(JSON.stringify(made.pawns.map((p) => [p.id, ...[p.x, p.y, p.z].map((v) => Math.round(v * 1e6))])))] }; });
const scenery = {
  maps, crew, live, extent: EXTENT, skies: PHASES.map((p) => [p, skyFor(p)]), spots: ids.map((id) => [id, spot(id)]), gates: GATES.map((g) => gateSpot(g.side)), doors: HIDDEN_DOORS.map((d) => doorSpot(d.id)),
  bridges: BRIDGES.map(([a, b]) => bridgeEnds(a, b)), tracks: SERVICES.map((s) => trackOf(s.id, s.stops[0], s.stops[1])), none: [['violet', 'nexus', 'mall'], ['glass', 'backrooms', 'nexus'], ['lift', 'nexus', 'mall']].filter((x) => trackOf(...x) === null).length,
};
if (close.length) throw new Error(close.length + ' places lie on the edge between two floats: a different sine could move them: ' + JSON.stringify(close.slice(0, 20)));

const body = JSON.stringify({ districts: DISTRICTS, gates: GATES, doors: HIDDEN_DOORS, layers: LAYERS, caseAt: CASE_AT, routes, scenery }) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(FILE, 'utf8') !== body) { console.error('editions/rust/cases/colony.json is out of date: run node scripts/rust-colony.mjs'); process.exit(1); }
  console.log('colony.json is current');
} else { fs.writeFileSync(FILE, body); console.log(body.length + ' bytes'); }
