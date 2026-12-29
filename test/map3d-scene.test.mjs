import test from 'node:test';
import assert from 'node:assert/strict';
import { STRIDE, MESH } from '../src/ui/city/gl.mjs';
import { figure } from '../src/ui/city/figure.mjs';
import { DISTRICTS, BRIDGES, SERVICES, GATES, HIDDEN_DOORS, LAYERS, PAWN_BADGE } from '../src/ui/colony-map.mjs';
import { EXTENT, PAWN_MAX, bridgeEnds, buildLive, buildMap, doorSpot, gateSpot, skyFor, spot, trackOf } from '../src/ui/map3d/scene.mjs';

// The scenery of the 3D colony map is lists of numbers, so it is checked as numbers: where things
// stand, how many there are and what they rest on. How it looks is judged from pictures.
const PHASES = ['night', 'dawn', 'day', 'dusk'], EFFECTS = ['full', 'balanced', 'low'];
const MOST_STATIC = 7000, MOST_LIVE = 900, SLOWEST = 80;
const ids = DISTRICTS.map((d) => d.id);
const count = (lists) => lists.reduce((n, l) => n + l.length / STRIDE, 0);
const solids = (list) => Array.from({ length: list.length / STRIDE }, (_, i) => { const [x, y, z, sx, sy, sz, r, g, b, yaw] = list.slice(i * STRIDE, (i + 1) * STRIDE); return { x, y, z, sx, sy, sz, rgb: [r, g, b], yaw }; });
const sound = (lists, why) => {
  assert.equal(lists.length, 4, why + ': one list a mesh');
  lists.forEach((l, mesh) => { assert.equal(l.length % STRIDE, 0, `${why}: list ${mesh} holds whole solids`); assert.ok(l.every(Number.isFinite), `${why}: list ${mesh} holds numbers only`); });
};
// An island is a square stood on its corner: how far out from the middle a place is, along both ways.
const out = (id, x, z) => Math.abs(x - spot(id).x) + Math.abs(z - spot(id).z);
// Does this box stand over or under the place (x, z), or no more than `beside` metres next to it?
const over = (o, x, z, beside = 0.01) => { const c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = x - o.x, dz = z - o.z; return Math.abs(c * dx - s * dz) <= o.sx / 2 + beside && Math.abs(s * dx + c * dz) <= o.sz / 2 + 0.01; };
const between = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const apart = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
// The place at the part p of a way, by the metres along the ground.
const placeAt = (way, p) => {
  const legs = way.slice(1).map((b, i) => apart(way[i], b));
  let d = p * legs.reduce((a, b) => a + b, 0);
  for (let i = 0; i < legs.length; i++) { if (d <= legs[i] || i === legs.length - 1) return between(way[i], way[i + 1], legs[i] ? Math.min(1, d / legs[i]) : 0); d -= legs[i]; }
  return way[0];
};
const crewOf = (n, where = ids) => where.flatMap((district) => Array.from({ length: n }, (_, i) => ({ id: district + i, district, color: i % 2 ? '#7fe9ff' : null })));
// What the live lists hold with these words of the state, beyond what they hold with the others.
const added = (state, base = {}) => { const a = buildLive({ still: true, ...base }).lists, b = buildLive({ still: true, ...base, ...state }).lists; return b.map((l, mesh) => { const have = new Set(solids(a[mesh]).map((o) => JSON.stringify(o))); return solids(l).filter((o) => !have.has(JSON.stringify(o))); }); };
const rides = SERVICES.flatMap((service) => service.stops.flatMap((from, i, stops) => (i < stops.length - 1 || service.loop ? [[from, stops[(i + 1) % stops.length]]] : [])).flatMap(([a, b]) => [{ service, from: a, to: b }, { service, from: b, to: a }]));
const map = buildMap(), boxes = solids(map.lists[MESH.box]);

test('every district and every gate has a place inside the edges of the map', () => {
  const inside = (p, r, why) => { for (const v of Object.values(p)) assert.ok(Number.isFinite(v), why); assert.ok(p.x - r >= EXTENT.x0 && p.x + r <= EXTENT.x1 && p.z - r >= EXTENT.z0 && p.z + r <= EXTENT.z1 && p.y > EXTENT.y0 && p.y < EXTENT.y1, why + ' is inside the edges'); };
  for (const d of DISTRICTS) { const s = spot(d.id); assert.ok(s, d.id); inside(s, s.r, d.id); assert.ok(Math.abs(s.x - d.at[0] / 4) < 1e-9 && Math.abs(s.z - d.at[1] / 2) < 1e-9, d.id + ' stands where the flat map has it'); }
  for (const g of GATES) { const s = gateSpot(g.side); assert.ok(s, g.side); inside(s, 0, 'gate ' + g.side); }
  for (const a of ids) for (const b of ids) if (a !== b) assert.ok(out(a, spot(b).x, spot(b).z) > spot(a).r + spot(b).r, `${a} and ${b} are two islands`);
  assert.ok(new Set(ids.map((id) => spot(id).y)).size > 6, 'the islands are not one flat sheet');
});

test('the scenery is whole numbers of solids, within its budgets, at every light and every level of effects', () => {
  for (const phase of PHASES) for (const effects of EFFECTS) {
    const { lists } = buildMap({ phase, effects }), why = phase + ' ' + effects;
    sound(lists, why);
    assert.ok(count(lists) <= MOST_STATIC, `${why}: ${count(lists)} solids`);
  }
  assert.ok(count(buildMap({ effects: 'low' }).lists) < count(map.lists), 'low effects draw less');
  assert.deepEqual(buildMap(), map, 'the same map twice');
  // The best of five, so that a busy machine does not fail it.
  const times = Array.from({ length: 5 }, () => { const t = performance.now(); buildMap(); return performance.now() - t; });
  assert.ok(Math.min(...times) < SLOWEST, `built in ${Math.min(...times).toFixed(1)} ms`);
});

test('every bridge touches both of its islands and has a deck all the way', () => {
  for (const [a, b] of BRIDGES) {
    const [p, q] = bridgeEnds(a, b), why = `${a} to ${b}`;
    for (const [id, [x, y, z]] of [[a, p], [b, q]]) {
      // The corners of an island are cut off, so a bridge to a corner ends a little further in.
      assert.ok(out(id, x, z) < spot(id).r + 0.01 && out(id, x, z) > spot(id).r - 2, `${why} ends at the edge of ${id}`);
      assert.ok(Math.abs(y - spot(id).y) < 0.2, `${why} lies level with ${id}`);
    }
    for (let i = 0, n = Math.ceil(apart(p, q)); i <= n; i++) {
      const [x, y, z] = between(p, q, i / n);
      assert.ok(boxes.some((o) => over(o, x, z) && Math.abs(o.y + o.sy - y) < 0.3), `${why} has a deck ${i} m along`);
    }
  }
  assert.equal(bridgeEnds('nexus', 'nowhere'), null);
});

test('the train stands on its track at the start, half way and at the end of every ride', () => {
  assert.ok(rides.length > 20);
  for (const ride of rides) for (const p of [0, 0.5, 1]) {
    const way = trackOf(ride.service.id, ride.from, ride.to), [x, y, z] = placeAt(way, p), why = `${ride.service.id} ${ride.from} to ${ride.to} at ${p}`;
    assert.ok(out(ride.from, way[0][0], way[0][2]) < spot(ride.from).r + 6 && out(ride.to, way.at(-1)[0], way.at(-1)[2]) < spot(ride.to).r + 6, why + ': the track runs from the one island to the other');
    const train = added({ ride: { ...ride, p, ahead: ride.to } })[MESH.box];
    assert.ok(train.length > 5, why + ': there is a train');
    const floor = train.filter((o) => Math.hypot(o.x - x, o.z - z) < 0.01).map((o) => o.y);
    assert.ok(Math.abs(Math.min(...floor) - y) < 0.01, why + ': its floor lies on the track');
    // A train has the rail under it. The cabin of the lift hangs between two cables, a span long each.
    if (ride.service.kind === 'lift') assert.equal(boxes.filter((o) => over(o, x, z, 0.6) && o.sx < 0.2 && o.sz > 50 && o.y > y + 3 && o.y < y + 6).length, 2, why + ': two cables hold it');
    else assert.ok(boxes.some((o) => over(o, x, z) && Math.abs(o.y + o.sy - y) < 0.35), why + ': a rail carries it');
  }
  assert.equal(trackOf('violet', 'hypernet', 'nexus'), null, 'no track between stops that are not neighbours');
  assert.equal(trackOf('nowhere', 'hypernet', 'nexus'), null);
  const way = rides[0], train = (p) => added({ ride: { ...way, p, ahead: way.to } });
  assert.deepEqual([train(-3), train(9), train(NaN)], [train(0), train(1), train(0)], 'a ride never leaves its track');
});

test('someone at work, stuck, in review or waiting has the flat map\'s mark over the head, and someone idle has none', () => {
  const solids = (over) => { const { lists } = buildLive({ still: true, crew: [{ id: 'ada', district: 'mall', color: null, ...over }] }); return lists.reduce((n, l) => n + l.length / STRIDE, 0); };
  const plain = solids({}), marks = new Set();
  for (const status of ['idle', null, 'nonsense', 'constructor']) assert.equal(solids({ status }), plain, String(status));
  for (const status of Object.keys(PAWN_BADGE)) {
    assert.equal(solids({ status }), plain + 1, status);
    marks.add(buildLive({ still: true, crew: [{ id: 'ada', district: 'mall', color: null, status }] }).lists[MESH.box].join());
  }
  assert.equal(marks.size, Object.keys(PAWN_BADGE).length, 'each in its own colour');
});

test('there is one figure for each crew member listed, on the top of the island it is on, and none otherwise', () => {
  const parts = []; figure(parts, 0, 0, 0, 0, { skin: [1, 1, 1], top: [1, 1, 1], bottom: [1, 1, 1], hair: [1, 1, 1] }, 0, 1.7);
  const figures = (crew) => added({ crew })[MESH.box].length / (parts.length / STRIDE);
  assert.equal(figures([]), 0);
  assert.equal(buildLive({ crew: [] }).pawns.length, 0, 'nobody is made up');
  for (const n of [1, 3, PAWN_MAX]) { const crew = crewOf(n); assert.equal(figures(crew), crew.length); assert.deepEqual(buildLive({ crew }).pawns.map((p) => p.id), crew.map((c) => c.id)); }
  const many = buildLive({ crew: crewOf(PAWN_MAX + 5) }).pawns;
  for (const id of ids) {
    const s = spot(id), here = many.filter((p) => p.id.startsWith(id));
    assert.equal(here.length, PAWN_MAX, id + ' holds as many as the flat map draws');
    for (const p of here) assert.ok(out(id, p.x, p.z) < s.r - 1.5 && p.y > s.y && p.y < s.y + 0.6, `${p.id} stands on ${id}`);
    for (const a of here) for (const b of here) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1.5, 'two figures do not stand in one place');
  }
  const crew = crewOf(2), plain = buildLive({ crew }), picked = buildLive({ crew, picked: 'mall1' });
  assert.deepEqual(picked.pawns, plain.pawns, 'picking somebody moves nobody');
  assert.ok(count(picked.lists) > count(plain.lists), 'and marks them');
  assert.equal(count(buildLive({ crew, picked: 'nobody' }).lists), count(plain.lists));
});

test('standing still, nothing depends on the time', () => {
  const state = { crew: crewOf(2), picked: 'mall1', selected: 'archive', alerts: ['industrial', 'mall'], ride: { ...rides[0], p: 0.4, ahead: rides[0].to }, caseMark: 'garden' };
  assert.deepEqual(buildLive({ ...state, time: 3, still: true }), buildLive({ ...state, time: 71.5, still: true }));
  assert.notDeepEqual(buildLive({ ...state, time: 3 }).lists, buildLive({ ...state, time: 71.5 }).lists, 'otherwise the cube turns');
});

test('a selection and an alert change the live lists only, and only at their own island', () => {
  for (const id of ids) for (const [what, state] of [['selection', { selected: id }], ['alert', { alerts: new Set([id]) }]]) {
    const more = added(state).flat();
    assert.ok(more.length > 3, `${what} at ${id} is drawn`);
    for (const o of more) assert.ok(out(id, o.x, o.z) < spot(id).r + 3, `${what} at ${id} stays there`);
  }
  assert.deepEqual(buildMap({ selected: 'archive', alerts: new Set(['mall']) }), map, 'the scenery does not take part');
  assert.equal(count(buildLive({ alerts: ['mall', 'mall'] }).lists), count(buildLive({ alerts: ['mall'] }).lists), 'one beacon an island');
});

test('the live lists stay sound and within their budget with everything on', () => {
  for (const ride of [null, ...rides]) for (const caseMark of [null, 'silver', 'market', 'garden']) {
    const { lists } = buildLive({ crew: crewOf(PAWN_MAX).map((c) => ({ ...c, status: 'active' })), picked: 'mall1', selected: 'nexus', alerts: ids, ride: ride && { ...ride, p: 0.3, ahead: ride.to }, caseMark, time: 12.3 });
    sound(lists, `${ride?.service.id} ${caseMark}`);
    assert.ok(count(lists) <= MOST_LIVE, `${count(lists)} live solids`);
  }
});

test('what the map does not know is left out, and nothing throws', () => {
  assert.deepEqual([spot('nowhere'), gateSpot('X'), bridgeEnds('nowhere', 'mall')], [null, null, null]);
  const bare = buildLive({ still: true });
  assert.deepEqual(buildLive({ still: true, crew: [], alerts: new Set() }), bare);
  assert.deepEqual(buildLive({ still: true, crew: [null, { id: 'ada', district: 'nowhere' }, { id: 'bo' }], picked: 'ada', selected: 'nowhere', alerts: ['nowhere'], ride: { service: 'nowhere', from: 'a', to: 'b', p: 0.5 }, caseMark: 'nothing' }), bare);
  assert.deepEqual(buildLive({ still: true, crew: null, alerts: null, ride: null }), bare);
  for (const color of ['not a colour', '#abc', '', 7]) assert.deepEqual(buildLive({ still: true, crew: [{ id: 'ada', district: 'mall', color }] }), buildLive({ still: true, crew: [{ id: 'ada', district: 'mall', color: null }] }), 'a colour it cannot read counts as none');
  sound(buildLive({ time: NaN }).lists, 'a time that is none');
  assert.deepEqual(buildMap({ phase: 'noon' }), map, 'an unknown light is the night');
});

test('each light has its own sky, with a sun of length one', () => {
  for (const phase of PHASES) {
    const sky = skyFor(phase);
    assert.ok(Object.values(sky).flat().every(Number.isFinite), phase);
    assert.ok(Math.abs(Math.hypot(...sky.sun) - 1) < 1e-9 && sky.sun[1] > 0, phase + ': the sun is up');
    // At the far side of the colony there is still more island to see than fog.
    assert.ok(Math.exp(-((sky.fogDensity * 520) ** 2)) > 0.5, phase + ': the fog does not hide the far islands');
  }
  assert.equal(new Set(PHASES.map((p) => JSON.stringify(skyFor(p)))).size, 4);
  assert.deepEqual(skyFor('noon'), skyFor('night'));
});

test('the four system layers are drawn when they are on, as on the flat map', () => {
  const every = LAYERS.map((l) => l.id), of = (...layers) => count(buildMap({ layers }).lists), islands = of();
  assert.equal(count(map.lists), of('concourse', 'transit', 'hidden'), 'the service deck starts switched off');
  for (const id of every) assert.ok(of(id) > islands, id);
  assert.equal(of('no-such-layer'), islands);
  // The deck costs something on top of the usual budget, and stays within a small one of its own.
  for (const effects of EFFECTS) { const { lists } = buildMap({ effects, layers: every }); sound(lists, effects); assert.ok(count(lists) <= MOST_STATIC + 450, `${effects}: ${count(lists)}`); }
  // The deck hangs under a bridge, never through it.
  const [a, b] = BRIDGES[0], [p, q] = bridgeEnds(a, b), mid = between(p, q, 0.31), have = new Set(boxes.map((o) => JSON.stringify(o)));
  const under = solids(buildMap({ layers: every }).lists[MESH.box]).filter((o) => !have.has(JSON.stringify(o)) && over(o, mid[0], mid[2], 0.8));
  assert.ok(under.length >= 2 && under.every((o) => o.y + o.sy < mid[1] - 0.6), JSON.stringify(under));
});

test('a hidden door stands free of every island, where the flat map draws it', () => {
  assert.equal(doorSpot('no-such-door'), null);
  for (const d of HIDDEN_DOORS) {
    const s = doorSpot(d.id);
    assert.deepEqual([s.x, s.z], [d.at[0] * 0.25, d.at[1] * 0.5]);
    for (const id of ids) assert.ok(out(id, s.x, s.z) > spot(id).r + 3, d.id + ' and ' + id);
    assert.ok(s.x > EXTENT.x0 && s.x < EXTENT.x1 && s.z > EXTENT.z0 && s.z < EXTENT.z1);
  }
});
