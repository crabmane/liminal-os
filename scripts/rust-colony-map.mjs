// Writes what the original colony map answers, so the Rust colony can be held to it: the districts and
// their routes, every ride, the 3D scenery and what moves in it, the 3D camera, and the flat map's shapes.
//   node scripts/rust-colony-map.mjs          writes editions/rust/cases/colony-map.json
//   node scripts/rust-colony-map.mjs --check  fails when that file is out of date
// Lists of numbers are kept as a SHA-256 over what the renderer receives (32-bit floats, little end
// first), a count and a short sample. A sine may differ in its last bit between libraries, so anything
// smaller than a millionth counts as nothing, and `solid` refuses a place or a turn that such a bit could
// carry over to the next float.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { BOUNDS, BRIDGES, CASE_AT, COLONY_ZOOM, DISTRICTS, GATES, HIDDEN_DOORS, LAYERS, PAWN_MAX, SERVICES, crewTitle, crewTone, district, districtOf, drawColony, isInterchange, moveTrain, neighbour, planRide, reach, rideCard, routesFrom, viewColony } from '../src/ui/colony-map.mjs';
import { EXTENT, bridgeEnds, buildLive, buildMap, doorSpot, gateSpot, skyFor, spot, trackOf } from '../src/ui/map3d/scene.mjs';
import { applyDisplay } from '../src/ui/comfort.mjs';
import { project } from '../src/ui/city/math.mjs';
import { HOME, LIMITS, cameraOf, createMap3d, fitDistance, inside } from '../src/ui/map3d/view.mjs';

const FILE = new URL('../editions/rust/cases/colony-map.json', import.meta.url);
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

// --- A page small enough for both maps, so this runs without a browser or a package
class Part {
  constructor(tag, doc) { this.tagName = tag; this.ownerDocument = doc; this.attrs = new Map(); this.children = []; this.parentNode = null; this.own = ''; this.dataset = {}; this.handlers = new Map(); this.style = { setProperty() {} }; this.names = new Set(); this.classList = { toggle: (n, on) => { if (on) this.names.add(n); else this.names.delete(n); }, contains: (n) => this.names.has(n) }; }
  set className(v) { this.names = new Set(v.split(' ')); }
  get textContent() { return this.own + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }
  set textContent(v) { this.children = []; this.own = String(v); }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  removeAttribute(k) { this.attrs.delete(k); }
  append(...kids) { for (const k of kids) { if (typeof k !== 'string') { k.remove(); k.parentNode = this; } this.children.push(k); } }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((c) => c !== this); this.parentNode = null; }
  replaceChildren(...kids) { for (const c of [...this.children]) if (typeof c !== 'string') c.parentNode = null; this.children = []; this.append(...kids); }
  addEventListener(type, fn) { this.handlers.set(type, fn); }
  send(type, e = {}) { this.handlers.get(type)?.({ type, target: this, pointerId: 1, button: 0, buttons: 1, shiftKey: false, preventDefault() {}, stopPropagation() {}, ...e }); }
  all() { return this.children.filter((c) => typeof c !== 'string').flatMap((c) => [c, ...c.all()]); }
  querySelectorAll(sel) { return this.all().filter((c) => (sel[0] === '.' ? (c.attrs.get('class')?.split(' ') ?? []).includes(sel.slice(1)) : sel[0] === '[' ? c.attrs.has(sel.slice(1, -1)) : c.tagName === sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
}
const page = { createElement: (tag) => new Part(tag, page), createElementNS: (_, tag) => new Part(tag, page), documentElement: { dataset: { lighting: 'night' } }, defaultView: null };

// --- The 3D camera and the hand on it
const cams = [[{}, 1.6, 400, [0, 0]], [{ yaw: 0.7, tilt: 1.1, zoom: 2.5, x: 40, z: -30 }, 1.2, 380, [-0.3, 0.12]], [{ yaw: -2.9, tilt: 0.2, zoom: 0.6, x: -150, z: 150 }, 2.4, 612.5, [0.2, -0.1]]]
  .map(([over, aspect, distance, centre]) => { const state = { ...HOME, ...over }, c = cameraOf(state, { aspect, distance, centre }); return { state, aspect, distance, centre, eye: c.eye, viewProj: [...c.viewProj], horizon: c.horizon, pitch: c.pitch, points: ids.map((id) => project(c.viewProj, spot(id).x, spot(id).y, spot(id).z)) }; });
const fits = [[1.6, { x0: -1, x1: 1, y0: -1, y1: 1 }], [1180 / 720, { x0: -0.98, x1: 0.36, y0: -0.7, y1: 0.75 }], [0.6, { x0: -0.4, x1: 0.9, y0: -0.5, y1: 0.8 }]].map(([aspect, free]) => ({ aspect, free, fit: fitDistance({ aspect, free }) }));
const square = [[0, 0], [10, 10], [10, 0], [0, 10], [5, 5]], hull = [[square, 5, 5], [square, 1, 9], [square, 11, 5], [square, -1, 5], [square, 5, 10.5], [square, 10, 4], [[[0, 0], [1, 1]], 0.5, 0.5], [[[3, 1], [8, 2], [6, 9], [1, 6], [5, 4]], 2, 3], [[[3, 1], [8, 2], [6, 9], [1, 6], [5, 4]], 7.2, 5]].map(([points, x, y]) => ({ points, x, y, in: inside(points, x, y) }));
// Plays a list of steps on the original and writes down where it stood after each.
function play(steps, { still = false } = {}) {
  let frame = null, now = 0, area = null, wanted = true, shown = null, slow = still, layers;
  const hits = [], W = 1180, H = 720;
  page.defaultView = { requestAnimationFrame: (fn) => { frame = fn; return 1; }, cancelAnimationFrame() { frame = null; } };
  const layer = new Part('div', page), map = createMap3d({ layer, display: () => ({ effects: 'full' }), still: () => slow, wanted: () => wanted, area: () => area,
    on: { district: (id) => hits.push(['district', id]), enter() {}, crew: (id) => hits.push(['crew', id]), lost() {} }, make: () => ({ stats: {}, upload() {}, draw: (f) => { shown = f; }, dispose() {} }) });
  let state = { crew: crew.slice(0, 13), selected: null, ride: null };
  return steps.map(([what, ...a]) => {
    shown = null;
    const e = ([x, y, over]) => ({ clientX: x, clientY: y, ...over }), out = {};
    if (what === 'show') { map.show(); map.canvas().getBoundingClientRect = () => ({ left: 0, top: 0, width: W, height: H }); map.set(state); }
    else if (what === 'tick') { now += a[0]; frame(now); }
    else if (what === 'set') map.set(state = { ...state, ...a[0] });
    else if (what === 'area') { area = a[0]; map.refit(); }
    else if (what === 'still') slow = a[0]; else if (what === 'wanted') wanted = a[0]; else if (what === 'down' || what === 'move' || what === 'up' || what === 'cancel') map.canvas().send('pointer' + what, e(a));
    else if (what === 'wheel') map.canvas().send('wheel', { deltaY: a[0], ...e(a.slice(1)) });
    else if (what === 'under') out.under = map.under(...a); else if (what === 'way') out.way = map.way(...a);
    else if (what === 'hide') map.hide(); else map[what](...a);
    const c = map.camera(), s = map.stats();
    Object.assign(out, { camera: [c.yaw, c.tilt, c.zoom, c.x, c.z], ...(s ? { level: s.level, rough: s.rough } : {}) });
    if (hits.length) out.hits = hits.splice(0);
    if (what === 'tick') out.drew = shown && { sharp: shown.dpr, time: shown.time, pitch: shown.pitch, eye: shown.cam };
    if (what === 'tick' && shown && a[1]) {
      const at = (p) => p.style.transform.match(/translate\((-?[\d.]+)px,(-?[\d.]+)px\)/).slice(1).map(Number), names = layer.children[1];
      out.tags = names.children.filter((p) => p.dataset.district).map((p) => [p.dataset.district, p.hidden ? null : at(p), p.classList.contains('behind'), Number(p.style.zIndex)]);
      out.signs = names.children.filter((p) => !p.dataset.district).map((p) => [p.dataset.gate ?? p.dataset.door, p.hidden ? null : at(p)]);
      out.near = names.classList.contains('near');
    }
    return { do: [what, ...a], ...out };
  });
}
const many = (n, step) => Array.from({ length: n }, () => step);
const plays = [
  { still: false, steps: [['show'], ['tick', 16, 1], ['tick', 16], ['tick', 16], ['under', 590, 360], ['under', 300, 250], ['under', 5, 5], ['turn', 0.9], ['tick', 40], ['tick', 40, 1], ...many(6, ['tick', 40]), ['tick', 400, 1], ['way', 1, 0], ['way', 0, -1], ['tilt', 2], ['tilt', -0.4], ['zoom', 1.5], ['zoom', 1.6, 900, 200], ['tick', 40, 1], ['slide', 120, -60], ['tick', 40], ...many(12, ['tick', 40]), ['tick', 40, 1],
    ['set', { selected: 'midnight' }], ['tick', 40], ['set', { selected: null }], ['wheel', -1, 200, 600], ['wheel', 1, 700, 100], ['tick', 50, 1], ['turn', 3], ['turn', 3], ['tick', 33], ['tick', 33], ['area', { x0: 260, x1: 1100, y0: 60, y1: 640 }], ['reset'], ['tick', 40], ...many(20, ['tick', 40]), ['tick', 40, 1], ['area', { x0: 500, x1: 560, y0: 60, y1: 640 }], ['tick', 40, 1],
    ['zoom', 100], ['zoom', 0.001], ['slide', 1e6, -1e6], ['tick', 5000, 1], ['hide'], ['show'], ['tick', 40, 1]] },
  { still: true, steps: [['show'], ['tick', 40, 1], ['tick', 40], ['tick', 40], ['turn', 1.2], ['tick', 40, 1], ['tick', 400], ['tick', 40], ['set', { selected: 'mall' }], ['tick', 40], ['still', false], ['tick', 40], ['wanted', false], ['turn', -1], ['tick', 40], ['tick', 40], ['wanted', true], ['tick', 40]] },
  { still: false, steps: [['show'], ['tick', 40], ['zoom', 2], ...many(10, ['tick', 40]), ['down', 590, 380], ['move', 592, 381], ['up', 592, 381], ['set', { selected: 'nexus' }], ['tick', 40], ['set', { selected: 'archive' }], ...many(12, ['tick', 40]), ['down', 500, 300], ['move', 560, 340], ['tick', 40], ['move', 700, 100], ['up', 700, 100], ['tick', 40, 1], ['down', 500, 300, { shiftKey: true }], ['move', 400, 380], ['tick', 40], ['up', 400, 380], ['down', 500, 300, { button: 2 }], ['up', 500, 300],
    ['down', 300, 300], ['cancel', 300, 300], ['move', 900, 900], ['reset'], ...many(20, ['tick', 40]), ['down', 590, 470], ['up', 590, 470], ['down', 330, 260], ['up', 330, 260], ['down', 3, 3], ['up', 3, 3], ['tick', 40, 1]] },
  { still: false, steps: [['show'], ...many(9, ['tick', 60]), ...many(6, ['tick', 80]), ['set', { ride: { service: 'violet', from: 'nexus', to: 'mall', p: 0 } }], ...many(8, ['tick', 90]), ['turn', 0.5], ['tick', 90], ['tick', 90], ['set', { ride: null }], ['tick', 300], ['tick', 90], ['tick', 90], ['tick', 31000], ['tick', 40], ...many(9, ['tick', 90]), ['tick', 31000], ['tick', 40], ['tick', 31000], ['tick', 40], ['tick', 20000], ['tick', 20000], ['tick', 40]] },
].map(({ still, steps }) => ({ still, crew: 13, steps: play(steps, { still }) }));

// --- The flat map: every shape it lays down, as one line of what decides how it looks
const near = (node, name) => { for (let p = node; p; p = p.parentNode) { const v = p.attrs.get(name); if (v !== undefined) return v; } return null; };
const OWNERS = ['data-district', 'data-hidden-door', 'data-colony-crew', 'data-district-label', 'data-gate-label'];
function shapes(root) {
  const out = new Map();
  for (const e of root.all()) {
    const g = (k) => e.attrs.get(k), take = { path: ['d'], rect: ['x', 'y', 'width', 'height', 'rx'], ellipse: ['cx', 'cy', 'rx', 'ry'], circle: ['cx', 'cy', 'r'], line: ['x1', 'y1', 'x2', 'y2'], text: ['x', 'y', 'text-anchor'] }[e.tagName], layer = near(e, 'data-colony');
    if (!take || layer === 'sky' || near(e, 'display') === 'none') continue;
    let shift = '', bob = 0;
    for (let p = e.parentNode; p; p = p.parentNode) { shift ||= p.attrs.get('transform') ?? ''; if (p.attrs.get('class') === 'colony-float') bob = 1; if (p.attrs.get('data-colony') === layer) break; }
    const line = [OWNERS.map((k) => near(e, k)).find((v) => v !== null) ?? '', bob, shift, e.tagName, take.map((k) => g(k) ?? '').join(' '), (g('fill') ?? '').toLowerCase(), g('stroke') ?? '', g('stroke') && g('stroke') !== 'none' ? g('stroke-width') : '', g('opacity') ?? 1, g('fill-opacity') ?? 1, g('stroke-dasharray') ?? '', g('class') ?? '', e.tagName === 'text' ? e.textContent : ''].join('|');
    if (!out.has(layer)) out.set(layer, []);
    out.get(layer).push(line);
  }
  return [...out].map(([layer, list]) => ({ layer, n: list.length, sha: sha(list.join('\n')), some: list.filter((_, i) => i % Math.ceil(list.length / 3) === 0) }));
}
globalThis.document = page;
const setDisplay = (lowPower) => applyDisplay({ motion: 'system', effects: 'full', lighting: 'night', lowPower });
const board = Object.fromEntries(ids.map((id, i) => [id, { short: ['3 open', '', 'straße läuft und läuft und läuft', 'nothing recorded yet'][i % 4], alert: i % 5 === 1 }]));
const crowd = [...people, ...Array.from({ length: 9 }, (_, i) => ({ id: 'n' + i, label: 'N' + i, role: 'Builder', status: ['active', 'review', 'blocked'][i % 3], color: i % 2 ? '#3355aa' : undefined }))];
const flats = [
  {}, { plain: true, status: board, crew: crowd, picked: 'n2', zoom: 3 }, { status: board, crew: crowd.slice(0, 4), selected: 'mall', caseMark: 'silver', ride: { service: 'violet', from: 'nexus', to: 'mall', p: 0.3 }, zoom: 1.4 },
  { caseMark: 'market', ride: { service: 'glass', from: 'engineering', to: 'industrial', ahead: 'nexus', p: 0.8 } }, { caseMark: 'garden', ride: { service: 'lift', from: 'hypernet', to: 'nexus', p: 0.25 } }, { caseMark: 'other', ride: { service: 'lift', from: 'nexus', to: 'hypernet', p: 7 } }, { crew: people.slice(0, 1), picked: 'a', zoom: 0.7 },
].map((state) => {
  setDisplay(!!state.plain);
  const root = new Part('svg', page);
  drawColony(root, state);
  const view = viewColony(root, { x: 0, y: 0, zoom: state.zoom ?? 1 });
  if (state.ride) moveTrain(root, { ...state.ride, service: SERVICES.find((s) => s.id === state.ride.service) });
  return { state, k: view.k, layers: shapes(root) };
});
const views = [[0, 0, 1, null], [500, -400, 2, null], [-90, 30, 0.1, { x0: 200, x1: 700, y0: 40, y1: 420 }], [1e5, 1e5, 9, { x0: 300, x1: 320, y0: 0, y1: 20 }], [12.34, -5.67, 1.23, { x0: 0, x1: 4000, y0: 0, y1: 4000 }]].map(([x, y, zoom, area]) => {
  const root = new Part('svg', page); drawColony(root); const v = viewColony(root, { x, y, zoom }, area);
  return { x, y, zoom, area, view: v, stage: root.all().find((e) => e.attrs.get('data-colony') === 'stage').attrs.get('transform') };
});

const body = JSON.stringify({ districts: DISTRICTS, gates: GATES, doors: HIDDEN_DOORS, layers: LAYERS, caseAt: CASE_AT, routes, scenery, view: { home: HOME, limits: LIMITS, cams, fits, hull, plays }, flat: { people: crowd, status: board, flats, views } }) + '\n';
if (process.argv.includes('--check')) {
  // Math.sin and Math.cos may differ in their last bit between processors, so numbers are held to
  // one part in 1e9 here; words, counts and digests are held exactly.
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
    : a && b && typeof a === 'object' && typeof b === 'object' ? Array.isArray(a) === Array.isArray(b) && Object.keys(a).join() === Object.keys(b).join() && Object.keys(a).every((k) => near(a[k], b[k])) : a === b;
  const expected = JSON.parse(fs.readFileSync(FILE, 'utf8')), generated = JSON.parse(body);
  if (!near(expected, generated)) {
    console.error('editions/rust/cases/colony-map.json is out of date; inspect the difference before regenerating.');
    // Diagnostic only: the tolerance check above remains the pass/fail gate. Print a bounded set of
    // JSON paths that differ beyond that tolerance instead of dumping the entire fixture.
    const differences = [];
    const compare = (a, b, path = '$') => {
      if (differences.length >= 12 || Object.is(a, b) || (typeof a === 'number' && typeof b === 'number' && near(a, b))) return;
      if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
        for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
          if (differences.length >= 12) break;
          const next = path + '[' + JSON.stringify(key) + ']';
          if (!Object.hasOwn(a, key) || !Object.hasOwn(b, key)) differences.push(next + ': missing from ' + (Object.hasOwn(a, key) ? 'generated' : 'committed'));
          else compare(a[key], b[key], next);
        }
      } else {
        const show = (v) => JSON.stringify(v)?.slice(0, 180) ?? 'undefined';
        differences.push(path + ': committed=' + show(a) + ' generated=' + show(b) +
          (typeof a === 'number' && typeof b === 'number' ? ' delta=' + (b - a) : ''));
      }
    };
    compare(expected, generated);
    if (differences.length === 0) console.error('JSON values match within tolerance; check member ordering or serialization.');
    else for (const difference of differences) console.error(difference);
    process.exit(1);
  }
  console.log('colony-map.json is current');
} else { fs.writeFileSync(FILE, body); console.log(body.length + ' bytes'); }
