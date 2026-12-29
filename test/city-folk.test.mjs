// The folk of the streets and the traffic that gives way: scenery that takes notice. They react to
// the walker, the weather, the hour, one another and to work the record says was finished; they are
// made from the seed, say written lines only, and ask the app for nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { cityView } from '../src/ui/city/view.mjs';
import { STRIDE } from '../src/ui/city/gl.mjs';
import { createAmbience } from '../src/ui/city/ambience.mjs';
import { figure } from '../src/ui/city/figure.mjs';
import { fineFigure, lists } from '../src/ui/city/cine/build.mjs';
import { FINE } from '../src/ui/city/cine/meshes.mjs';
import { dog } from '../src/ui/city/folk.mjs';

const SEED = city.DEFAULT_SEED, kept = new Map();
const block = (cx, cz) => { const k = cx + ',' + cz; if (!kept.has(k)) kept.set(k, city.blockOf(SEED, cx, cz, null)); return kept.get(k); };
const around = (cx, cz) => { const out = []; for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) out.push(block(i, j)); return out; };
const solid = (x, z, r) => { const b = block(Math.floor(x / 64), Math.floor(z / 64)); return b.buildings.some((q) => x + r > q.x && x - r < q.x + q.w && z + r > q.z && z - r < q.z + q.d) || b.props.some((p) => city.hits(p.part, p.x, p.z, p.rot, x, z, r)); };
// A crowd round a block with a walker who can be moved: go(seconds, [vx, vz], each).
function street({ at = [36, 52], hours = 12, fall = 'dry', density = 1, make = null } = {}) {
  const crowd = city.createCrowd(), w = { px: at[0], pz: at[1], pyaw: 0, vx: 0, vz: 0, there: true, still: 0, fall, kind: 'clear', hours, news: [], calm: false, solid };
  crowd.visit(around(Math.floor(at[0] / 64), Math.floor(at[1] / 64)), make ?? ((b) => city.folkOf(SEED, b, { hours, density })), 100, fall === 'rain');
  const go = (seconds, v = [0, 0], each = null) => { for (let i = 0; i < Math.round(seconds * 30); i++) { const dt = 1 / 30; w.vx = v[0]; w.vz = v[1]; w.px += v[0] * dt; w.pz += v[1] * dt; if (v[0] || v[1]) { w.pyaw = Math.atan2(v[0], -v[1]); w.still = 0; } else w.still += dt; crowd.step(dt, w); each?.(); } };
  return { crowd, w, go, all: () => [...crowd.people.values()] };
}
// How far somebody's body is turned from the walker, in radians.
const faces = (a, w) => { const d = Math.atan2(w.px - a.x, -(w.pz - a.z)) - a.yaw; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
// One person alone on a straight way over open ground, walking north towards a walker who stands south of nothing.
const alone = (more = {}) => { let made = false; return { at: [100, 230], make: () => { if (made) return { people: [], flocks: [] }; made = true; return { people: [{ id: 'one', role: 'stroller', scenery: true, look: {}, warm: 50, umbrella: true, torch: false, turn: 7, height: 1, pace: 1.2, phase: 0, route: [[100, 200], [100, 260]], metres: 60, ...more }], flocks: [] }; } }; };
const lone = (more) => { const s = street({ ...alone(more), at: [100, 230] }); s.w.solid = () => false; s.w.paved = () => true; s.one = s.crowd.people.get('one'); return s; };

test('who is out follows from the seed, the block and the hour: scenery, on open ground, and nobody real', () => {
  const roles = new Set();
  let day = 0, night = 0;
  for (let cx = -4; cx <= 5; cx++) for (let cz = -4; cz <= 3; cz++) {
    const b = block(cx, cz), made = city.folkOf(SEED, b, { hours: 12 });
    assert.deepEqual(city.folkOf(SEED, b, { hours: 12 }), made);
    // The walkers of people.mjs are still who and where they were.
    const usual = city.passersBy(SEED, cx, cz);
    assert.deepEqual(made.people.filter((p) => p.role === 'walker').map((p) => p.id), usual.map((p) => p.id));
    for (const u of usual) { const p = made.people.find((q) => q.id === u.id); for (const t of [0, 40, 500]) { const a = city.passerAt(u, t), o = city.onRoute(p.route, p.metres, t * p.pace + p.phase); assert.ok(Math.hypot(a.x - o.x, a.z - o.z) < 1e-6); } }
    day += made.people.length; night += city.folkOf(SEED, b, { hours: 3 }).people.length;
    assert.equal(new Set(made.people.map((p) => p.id)).size, made.people.length, 'every id once');
    for (const p of made.people) {
      roles.add(p.role);
      assert.equal(p.scenery, true); assert.ok(city.FOLK_ROLES[p.role]);
      for (const k of ['name', 'state', 'agentId', 'task']) assert.equal(Object.hasOwn(p, k), false, 'a passer-by has no ' + k);
      const spots = p.route ? Array.from({ length: 60 }, (_, i) => city.onRoute(p.route, p.metres, i / 60 * 2 * p.metres)) : [{ x: p.at[0], z: p.at[1] }];
      for (const s of spots) { assert.ok(s.x >= cx * 64 && s.x <= cx * 64 + 64 && s.z >= cz * 64 && s.z <= cz * 64 + 64, p.id + ' stays in its block'); if (!p.sits) assert.equal(solid(s.x, s.z, 0.2), false, p.id + ' stands in something'); }
      if (p.sits) assert.ok(b.props.some((q) => q.part === 'bench' && Math.hypot(q.x - p.at[0], q.z - p.at[1]) < 0.8), 'a bench is under whoever sits');
    }
  }
  assert.deepEqual([...roles].sort(), Object.keys(city.FOLK_ROLES).sort());
  assert.ok(night < day * 0.7, `fewer at night: ${night} against ${day}`);
  // The plaza has music, listeners and pigeons by day; at three in the morning it has none of them.
  const plaza = city.folkOf(SEED, block(0, 0), { hours: 12 });
  assert.equal(plaza.people.filter((p) => p.role === 'busker').length, 1); assert.equal(plaza.flocks.length, 1);
  const late = city.folkOf(SEED, block(0, 0), { hours: 3 });
  assert.equal(late.people.some((p) => p.role === 'busker'), false); assert.equal(late.flocks.length, 0);
  // A wall the owner put across the walk is not walked through.
  const lead = plaza.people.find((p) => p.role === 'walker'), [x, z] = lead.route[0], [x2, z2] = lead.route[1];
  const walled = { ...block(0, 0), buildings: [...block(0, 0).buildings, { id: 'w', origin: 'owner', x: (x + x2) / 2 - 1, z: (z + z2) / 2 - 1, w: 2, d: 2, h: 4, door: [0, 0], rot: 0 }] };
  assert.equal(city.folkOf(SEED, walled, { hours: 12 }).people.some((p) => p.id === lead.id), false);
});

test('nobody is walked through: a passer-by steps aside for a walker, jumps for a runner, and goes back to the way', () => {
  for (const [v, off] of [[-4.5, 0], [-4.5, 0.3], [-4.5, -0.3], [4.5, 0]]) {
    const s = lone(); s.w.px = 100 + off; s.w.pz = s.one.z + (v < 0 ? 14 : -14);
    let least = Infinity;
    s.go(6, [0, v], () => { least = Math.min(least, Math.hypot(s.w.px - s.one.x, s.w.pz - s.one.z)); });
    assert.ok(least > 0.6, `room is left at ${v} m/s, ${off} m to the side: ${least.toFixed(2)}`);
    assert.equal(s.one.fright, -99, 'a walk frightens nobody');
    s.go(6); assert.ok(Math.abs(s.one.x - 100) < 0.05, 'back on the way');
  }
  const s = lone(); s.w.px = 100; s.w.pz = s.one.z + 16;
  let least = Infinity, jumped = false, words = '';
  s.go(4, [0, -9], () => { least = Math.min(least, Math.hypot(s.w.px - s.one.x, s.w.pz - s.one.z)); if (s.one.act === 'startle') { jumped = true; words = s.one.say || words; } });
  assert.ok(jumped && city.LINES.startled.includes(words), words); assert.ok(least > 0.6, least.toFixed(2));
  // With a wall at one elbow the step goes to the other side, and never into the wall.
  const g = lone(), wall = (x) => x > 100.4; g.w.solid = (x, z, r) => wall(x + r); g.w.px = 99.7; g.w.pz = g.one.z + 14;
  let room = Infinity; g.go(5, [0, -4.5], () => { assert.equal(wall(g.one.x + 0.2), false, 'in the wall at ' + g.one.x.toFixed(2)); room = Math.min(room, Math.hypot(g.w.px - g.one.x, g.w.pz - g.one.z)); });
  assert.ok(room > 0.3, room.toFixed(2));
  // And whoever was run at says so when greeted.
  assert.ok(city.LINES.cross.includes(s.crowd.talk('one', { hours: 12, fall: 'dry' })));
});

test('they take notice: a look, a hello once, a stop for whoever stands in the way, a word to whoever follows', () => {
  const s = lone({ warm: 20 }); s.w.px = 101; s.w.pz = s.one.z + 5; s.w.pyaw = Math.atan2(s.one.x - s.w.px, -(s.one.z - s.w.pz));
  const words = []; let last = 0, looked = 0;
  s.go(4, [0, 0], () => { if (s.one.told !== last) { last = s.one.told; words.push(s.one.say); } looked = Math.max(looked, Math.abs(s.one.head)); });
  assert.equal(words.length, 1, words.join()); assert.ok(city.LINES.day.includes(words[0]), words[0]); assert.ok(looked > 0.15, 'the head turns');
  // Standing in the way: they stop, face the walker, and after a while go on round.
  const t = lone({ warm: 90 }); t.w.px = 100; t.w.pz = t.one.z + 6;
  t.go(5); assert.equal(t.one.mode, 'heed'); assert.ok(t.one.v < 0.05);
  assert.ok(Math.abs(Math.atan2(Math.sin(Math.atan2(t.w.px - t.one.x, -(t.w.pz - t.one.z)) - t.one.yaw), Math.cos(Math.atan2(t.w.px - t.one.x, -(t.w.pz - t.one.z)) - t.one.yaw))) < 0.2, 'they face the walker');
  let least = Infinity; t.go(12, [0, 0], () => { least = Math.min(least, Math.hypot(t.w.px - t.one.x, t.w.pz - t.one.z)); });
  assert.equal(t.one.mode, 'go'); assert.ok(least > 0.55, least.toFixed(2)); assert.ok(t.one.z > t.w.pz + 1, 'they went round');
  // Followed for a while, they turn round.
  const f = lone({ warm: 90 }); f.w.px = 100; f.w.pz = f.one.z - 3;
  // The walker knows one pace, so following is a few steps, a wait, a few steps.
  let asked = ''; for (let i = 0; i < 40 && !asked; i++) f.go(0.25, [0, f.one.z - f.w.pz > 2.4 ? 4.5 : 0], () => { if (city.LINES.followed.includes(f.one.say)) asked = f.one.say; });
  assert.ok(asked, 'whoever follows is asked about it'); f.go(1); assert.ok(faces(f.one, f.w) < 0.3, 'to their face');
  // A walker who is not on the street is not noticed.
  const n = lone({ warm: 20 }); n.w.there = false; n.w.px = 100; n.w.pz = n.one.z + 3; n.go(5);
  assert.equal(n.one.told, 0); assert.equal(n.one.mode, 'go');
});

test('ten minutes of a busy plaza: nobody ends in a wall or in the road, nobody jumps, and it is the same every time', () => {
  const run = () => {
    const s = street({ density: 2 }), prev = new Map(), trace = [];
    let n = 0, r = city.rng(5);
    for (let leg = 0; leg < 60; leg++) {
      const a = (r() % 628) / 100, v = [0, 1.4, 4.5, 9][r() % 4], vx = Math.cos(a) * v, vz = Math.sin(a) * v, x = s.w.px + vx * 2, z = s.w.pz + vz * 2;
      const stay = x < 12 || x > 60 || z < 12 || z > 60;
      s.go(2, stay ? [0, 0] : [vx, vz], () => {
        for (const p of s.all()) {
          const q = prev.get(p.id); if (q) assert.ok(Math.hypot(q[0] - p.x, q[1] - p.z) < 0.35, p.id + ' jumped'); prev.set(p.id, [p.x, p.z]);
          if (p.p.sits) continue;
          if (n % 10 === 0) { assert.equal(solid(p.x, p.z, 0.1), false, p.id + ' is in something'); assert.equal(city.onRoad(p.x, p.z), false, `${p.id} is in the road at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`); }
        }
        n++;
      });
      trace.push(s.all().map((p) => p.x.toFixed(3) + p.z.toFixed(3) + p.say).join());
    }
    return trace;
  };
  assert.deepEqual(run(), run());
});

test('rain opens umbrellas and hurries the rest; work that was finished is clapped for once, and nothing else is', () => {
  const s = street(); s.go(1);
  assert.ok(s.all().every((a) => a.umbrella === 0));
  s.w.fall = 'rain'; s.go(7);
  const out = s.all(); assert.ok(out.every((a) => a.umbrella === (a.p.umbrella ? 1 : 0)));
  assert.ok(out.some((a) => a.p.umbrella) && out.some((a) => !a.p.umbrella));
  s.w.fall = 'dry'; s.go(7); assert.ok(s.all().every((a) => a.umbrella === 0));
  const claps = () => s.all().filter((a) => a.act === 'clap');
  let before = 0; s.go(20, [0, 0], () => { before += claps().length; }); assert.equal(before, 0, 'no news, no clapping');
  s.w.news = [{ id: 't1', x: 30, z: 40, name: 'City Hall' }];
  const clapped = new Set(), told = new Set(); s.go(20, [0, 0], () => { for (const a of claps()) clapped.add(a.id); for (const a of s.all()) if (/City Hall/.test(a.say)) told.add(a.id); });
  assert.ok(clapped.size >= 3, String(clapped.size)); assert.equal(told.size, 1, 'one of them says what was finished');
  let after = 0; s.go(20, [0, 0], () => { after += claps().length; }); assert.equal(after, 0, 'one piece of news is clapped for once');
  // Two tasks that end together: people clap at once and do not turn from one door to the other and back.
  s.w.news = [{ id: 't2', x: 30, z: 40, name: 'City Hall' }, { id: 't3', x: 14, z: 60, name: 'Relay Tower' }];
  const early = new Set(), turnsOf = new Map(); s.go(3, [0, 0], () => { for (const a of claps()) early.add(a.id); for (const a of s.all()) { const t = turnsOf.get(a.id) ?? { news: null, n: 0 }; if (a.news !== t.news) { t.news = a.news; t.n++; } turnsOf.set(a.id, t); } });
  assert.ok(early.size >= 3, 'they clap within three seconds: ' + early.size); assert.ok(Math.max(...[...turnsOf.values()].map((t) => t.n)) <= 3);
});

test('what they answer depends on the hour, the weather and how often they were asked; every line is written and whole', () => {
  const facts = { hours: 8, fall: 'dry', kind: 'clear', station: 'Central', way: city.wayWords(130, 10), waiting: null, place: 'Central District' }, one = () => lone().crowd;
  assert.ok(city.LINES.morning.includes(one().talk('one', facts)));
  assert.ok(city.LINES.night.includes(one().talk('one', { ...facts, hours: 23 })));
  assert.ok(city.LINES.rain.includes(one().talk('one', { ...facts, fall: 'rain' })));
  assert.ok(city.LINES.snow.includes(one().talk('one', { ...facts, fall: 'snow' })));
  const c = one(), all = Array.from({ length: 12 }, () => c.talk('one', facts));
  assert.match(all[2], /Central.*2 blocks east/); assert.ok(city.LINES.bye.includes(all[4])); assert.equal(c.people.get('one').mode, 'go', 'after a goodbye they walk on');
  const w = one(); w.talk('one', facts); assert.match(w.talk('one', { ...facts, waiting: 'Relay Tower' }), /Relay Tower/);
  for (const t of all) assert.equal(/[{}]|undefined|null/.test(t), false, t);
  assert.equal(c.talk('nobody', facts), null);
  // Whoever is spoken to stops, turns and stays for the conversation: a jogger, a neighbour with their back to the walker, a stroller all the way to the goodbye.
  const j = lone({ role: 'jogger', pace: 2.8 }); j.go(1); j.w.px = 101.5; j.w.pz = j.one.z + 0.5; assert.equal(j.crowd.near(j.w.px, j.w.pz).who, j.one); j.crowd.talk('one', facts); j.go(1.5);
  assert.equal(j.one.mode, 'heed'); assert.ok(j.one.v < 0.05 && faces(j.one, j.w) < 0.2, 'the jogger did stop');
  const back = lone({ role: 'chatter', route: null, at: [100, 230], yaw: 0 }); back.w.pz = 231.5; back.go(0.5); assert.ok(faces(back.one, back.w) > 3); back.crowd.talk('one', facts); back.go(1.5); assert.ok(faces(back.one, back.w) < 0.2);
  const long = lone({ warm: 90 }); long.w.px = 100; long.w.pz = long.one.z + 5; long.go(3); const all5 = []; for (let i = 0; i < 5; i++) { const n = long.crowd.near(long.w.px, long.w.pz, 2.6); assert.ok(n, 'still there for line ' + (i + 1)); all5.push(long.crowd.talk('one', facts)); long.go(2.5); }
  assert.ok(city.LINES.bye.includes(all5[4])); assert.equal(long.one.mode, 'go');
  // An umbrella is spoken of by who has one; the dark is spoken of while it is dark.
  const says = (more, f) => { const out = new Set(); for (let turn = 0; turn < 60; turn++) out.add(lone({ ...more, turn }).crowd.talk('one', f)); return out; };
  assert.ok([...says({ umbrella: false }, { ...facts, fall: 'rain' })].every((l) => !city.LINES.umbrella.includes(l)) && [...says({ umbrella: true }, { ...facts, fall: 'rain' })].some((l) => city.LINES.umbrella.includes(l)));
  assert.ok([...says({}, { ...facts, hours: 11.5 })].every((l) => city.LINES.morning.includes(l))); assert.ok([...says({}, { ...facts, hours: 6 })].every((l) => city.LINES.early.includes(l)));
  for (const [k, list] of Object.entries(city.LINES)) for (const l of list) { assert.ok(l.length <= 90, l); assert.equal(/\u2014|\bAI\b|I am real/.test(l), false, l); for (const m of l.match(/\{\w+\}/g) ?? []) assert.ok(['{station}', '{way}', '{waiting}', '{place}', '{name}'].includes(m), k + ': ' + l); }
  assert.equal(city.wayWords(3, -9), 'right here, just north'); assert.equal(city.wayWords(-64, 0), 'a block west'); assert.equal(city.wayWords(128, 128), '3 blocks south-east');
});

test('whoever stands is in nobody\'s way: neighbours, listeners and buskers are not pushed about by those who walk', () => {
  let standing = 0;
  for (const [cx, cz] of [[0, 0], [5, 0], [4, -4], [-1, 1], [-3, 2], [2, 3]]) for (const density of [1, 2]) {
    const s = street({ at: [cx * 64 + 36, cz * 64 + 52], density }); s.w.there = false;
    const homes = s.all().filter((a) => !a.p.route && !a.p.sits); standing += homes.length;
    s.go(60, [0, 0]); for (const a of homes) assert.ok(Math.hypot(a.x - a.p.at[0], a.z - a.p.at[1]) < 0.25, `${a.id} was pushed ${Math.hypot(a.x - a.p.at[0], a.z - a.p.at[1]).toFixed(2)} m`);
  }
  assert.ok(standing > 30, String(standing));
  // Where they stand is off every way walked here at the liveliest, and even somebody put in the middle of one keeps the place while the walker of that way goes round.
  const near = (way, x, z) => Math.min(...way.slice(1).map((p, i) => { const [ax, az] = way[i], dx = p[0] - ax, dz = p[1] - az, k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(ax + dx * k - x, az + dz * k - z); }));
  for (let cx = -4; cx <= 5; cx++) for (let cz = -4; cz <= 3; cz++) { const m = city.folkOf(SEED, block(cx, cz), { hours: 17, density: 2 }); for (const a of m.people) if (!a.route && !a.sits) for (const b of m.people) if (b.route && b.role !== 'friend') assert.ok(near(b.route, a.at[0], a.at[1]) > 0.85, `${a.id} stands in the way of ${b.id}`); }
  let made = false; const t = street({ at: [100, 300], make: () => { if (made) return { people: [], flocks: [] }; made = true; const one = { scenery: true, look: {}, warm: 90, umbrella: false, torch: false, turn: 7, height: 1, pace: 1.2, phase: 0 }; return { people: [{ ...one, id: 'goes', role: 'stroller', route: [[100, 200], [100, 260]], metres: 60 }, { ...one, id: 'stands', role: 'chatter', at: [100, 210], yaw: 0 }], flocks: [] }; } });
  t.w.solid = () => false; t.w.paved = () => true; let least = Infinity; t.go(14, [0, 0], () => { const [g, h] = ['goes', 'stands'].map((id) => t.crowd.people.get(id)); least = Math.min(least, Math.hypot(g.x - h.x, g.z - h.z)); assert.ok(Math.hypot(h.x - 100, h.z - 210) < 0.01); });
  assert.ok(least > 0.6, least.toFixed(2)); assert.ok(t.crowd.people.get('goes').z > 212);
});

test('a change to the saved city leaves whoever it does not touch where they are', () => {
  const s = street(), visit = (edition, make = (b) => city.folkOf(SEED, b, { hours: 12 })) => s.crowd.visit(around(0, 0), make, 5000, false, 'x', edition);
  visit(1); s.go(20); const before = new Map(s.all().map((a) => [a.id, a])); visit(2);
  assert.equal(s.crowd.people.size, before.size); for (const [id, a] of before) assert.equal(s.crowd.people.get(id), a, id);
  // A bench that is gone takes whoever sat on it; the rest stay.
  const seat = s.all().find((a) => a.p.sits).id; visit(3, (b) => { const m = city.folkOf(SEED, b, { hours: 12 }); return { ...m, people: m.people.filter((p) => p.id !== seat) }; });
  assert.equal(s.crowd.people.has(seat), false); assert.equal(s.crowd.people.size, before.size - 1);
});

test('the streets change over with the part of the day, but nobody vanishes in front of the walker', () => {
  const s = street(), visit = (hours) => s.crowd.visit(around(0, 0), (b) => city.folkOf(SEED, b, { hours }), 100, false, String(city.partOfDay(hours)));
  visit(12); s.go(1); const near = s.all().filter((a) => a.away < 40).map((a) => a.id), day = s.all().length; assert.ok(near.length > 3);
  const far = s.all().filter((a) => a.away > 60 && a.p.role === 'walker').map((a) => [a.id, a.x, a.z]);
  visit(3); for (const [id, x, z] of far) { const a = s.crowd.people.get(id); assert.deepEqual([a.x, a.z], [x, z], 'whoever is out at both hours goes on from where they were'); }
  for (const id of near) assert.ok(s.crowd.people.has(id), id + ' is still there'); assert.ok(s.all().length < day, 'the far blocks have emptied');
  s.w.px = s.w.pz = 500; s.go(1); visit(3); assert.equal(s.all().some((a) => a.p.role === 'busker'), false); assert.equal(s.crowd.flocks.size, 0);
  assert.deepEqual([2, 6, 7.5, 9, 12, 17, 22, 23.5].map(city.partOfDay), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('pigeons go up when somebody walks into them and come down when it is quiet; with motion reduced nothing moves at all', () => {
  const s = street(), flock = () => [...s.crowd.flocks.values()].find((f) => f.id === 'b_0_0');
  s.go(2); assert.equal(flock().state, 'down'); assert.ok(s.crowd.birds().every((b) => b.y < 0.4));
  s.w.px = flock().x; s.w.pz = flock().z + 9; s.go(1.4, [0, -4.5]);
  assert.equal(flock().state, 'up'); s.go(2.5, [0, -4.5]);
  assert.ok(s.crowd.birds().filter((b) => b.y > 5).length >= 7);
  s.w.px = 8; s.w.pz = 8; s.go(20); assert.equal(flock().state, 'down'); assert.ok(s.crowd.birds().every((b) => b.y < 0.4));
  s.w.calm = true; const still = () => JSON.stringify([s.all().map((a) => [a.x, a.z, a.yaw, a.head, a.stride, a.act]), s.crowd.birds()]);
  s.go(0.1); const a = still(); s.w.px = flock().x; s.w.pz = flock().z; s.go(5, [0, -4.5]); assert.equal(still(), a);
  const near = s.crowd.near(...s.all().filter((p) => p.p.role === 'busker').map((p) => [p.x + 1, p.z])[0]);
  assert.ok(near && s.crowd.talk(near.who.id, { hours: 12 }), 'and yet they answer'); s.go(5); assert.equal(near.who.say, '', 'a word does not hang in the air for ever');
});

test('traffic brakes for whoever is in the road, queues behind, honks after a wait, and makes up its time again', () => {
  const plain = (t, x = 4, z = 100) => city.traffic(SEED, x, z, 150, t, undefined, undefined, 2);
  const brakes = city.createBrakes(), key = (v) => v.id, DIR = [[0, 1], [-1, 0], [0, -1], [1, 0]];
  assert.deepEqual(city.traffic(SEED, 4, 100, 150, 50, undefined, undefined, 2, brakes), plain(50), 'brakes nobody used change nothing');
  assert.equal(new Set(plain(50).map(key)).size, plain(50).length);
  // Someone steps into the lane 16 metres ahead of a car, and stays there for half a minute.
  let t = 50; const car = plain(t).find((v) => v.rot === 0 && Math.abs(v.z - 100) < 60), half = city.part(car.part).size[2] / 2, man = [car.x + 0.4, car.z + half + 16];
  let least = Infinity, horns = 0, close = Infinity;
  const step = (walkers) => { t += 1 / 30; const list = city.traffic(SEED, 4, 100, 150, t, undefined, undefined, 2, brakes); for (const v of brakes.step(1 / 30, list, walkers)) { assert.ok(v.lane); horns++; } return list; };
  for (let i = 0; i < 30 * 30; i++) {
    const list = step([man]);
    for (const v of list) { const [fx, fz] = DIR[v.rot], on = (man[0] - v.x) * fx + (man[1] - v.z) * fz, off = Math.abs((man[0] - v.x) * fz - (man[1] - v.z) * fx); if (off < 1.4 && on > 0) least = Math.min(least, on - city.part(v.part).size[2] / 2); }
    const lane = list.filter((v) => v.lane === car.lane).sort((a, b) => a.z - b.z);
    for (let k = 1; k < lane.length; k++) close = Math.min(close, lane[k].z - lane[k - 1].z - city.part(lane[k].part).size[2] / 2 - city.part(lane[k - 1].part).size[2] / 2);
  }
  assert.ok(least > 0.5 && least < 3, 'stops short of the walker: ' + least.toFixed(2)); assert.ok(close > 1, 'no vehicle runs into the one ahead: ' + close.toFixed(2)); assert.ok(horns >= 2, 'a driver who waits honks');
  assert.ok(brakes.size >= 1);
  // Someone stands just past a crossing for a minute: the car for them waits before it, and the other street's traffic does not run into its side.
  { const b = city.createBrakes(), long = (v) => city.part(v.part).size[2] / 2; let on = 0, waits = 0;
    for (let i = 0; i < 90 * 10; i++) { const list = city.traffic(SEED, 4, 100, 150, 720 + i / 10, undefined, undefined, 2, b); b.step(0.1, list, [[2.2, 77]]); for (const v of list) if (v.lane === '0_0_0') { if (v.z + long(v) > 64.2 && v.z - long(v) < 71.8) on++; if (b.of(v.id) > 20 && v.z + long(v) > 55 && v.z + long(v) < 64.2) waits++; } }
    assert.equal(on, 0, 'nobody stands on the crossing'); assert.ok(waits > 100, 'somebody waits before it: ' + waits); }
  // At one frame a second a car still stops short.
  { const b = city.createBrakes(); let tt = 50, over = 0; for (let i = 0; i < 60; i++) { tt += 1; const list = city.traffic(SEED, 4, 100, 150, tt, undefined, undefined, 2, b); if (i > 4) over += list.some((v) => v.rot % 2 === 0 && Math.abs(v.x - 2.6) < 1.3 && Math.abs(v.z - 110) < city.part(v.part).size[2] / 2) ? 1 : 0; b.step(1, list, [[2.6, 110]]); } assert.equal(over, 0); }
  // The road is free again: in time every vehicle is where the clock has it.
  for (let i = 0; i < 30 * 240 && brakes.size; i++) step([]);
  // A vehicle that was held back and is out of view loses its delay little by little, not at once.
  { const b = city.createBrakes(), one = plain(50).filter((v) => v.id === car.id); for (let i = 0; i < 300; i++) b.step(1 / 30, one, [[car.x, car.z + half + 1]]); const back = b.of(car.id); assert.ok(back > 20); b.step(1 / 30, [], []); assert.ok(b.of(car.id) > back - 1); for (let i = 0; i < 30 * 60; i++) b.step(1 / 30, [], []); assert.equal(b.size, 0); }
  assert.equal(brakes.size, 0); assert.deepEqual(city.traffic(SEED, 4, 100, 150, t, undefined, undefined, 2, brakes), plain(t));
});

// ---- in the window ---------------------------------------------------------------------------------------
function open3d(state = { agents: [], tasks: [] }, change = {}) {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const said = [], asked = [], crowd = [], layer = document.getElementById('city-layer'), box = { state };
  const saved = { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, canUndo: false, pluginTypes: [], counts: { placed: 0, changed: 0, removed: 0 } };
  let prefs = city.normalizePrefs({ preset: 'ps2', traffic: false, clock: 'noon', weather: 'clear', ...change });
  const call = async (name, arg) => { asked.push(name); if (name === 'cityPrefsGet') return prefs; if (name === 'cityPrefsSet') { prefs = city.mergePrefs(prefs, arg); return prefs; } if (name === 'harnessState') return box.state; if (name === 'serverRoom') return null; return saved; };
  let fineOn = false; const plainCones = { n: 0 };
  const renderer = () => ({ name: 'A card', fine: (on) => { fineOn = on; return on; }, stats: { instances: 0, width: 1, height: 1 }, upload: (mesh, data, n, l) => { if (l !== 1) return; if (!fineOn && mesh === 3) plainCones.n = n; crowd.push({ mesh, n, data: Array.from(data.subarray(0, n * STRIDE)) }); }, draw: () => true });
  const view = cityView({ layer, renderer, call, say: (m) => said.push(m), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  let t = 0; const run = (ms) => { for (const end = t + ms; t < end;) { t += 50; view.frame(t); } };
  return { document, layer, view, said, asked, crowd, run, box, saved, plainCones, start: async () => { await view.open(); run(100); await view.readLive(); run(100); } };
}
const shown = (ui, cls) => [...ui.layer.querySelectorAll(cls)].filter((n) => !n.hidden).map((n) => n.textContent);

test('in the window: the use key says hello to whoever stands near, the answer is read out and marked scenery, and the app is asked for nothing', async () => {
  const ui = open3d(); await ui.start();
  const folk = ui.view.folk(), busker = [...folk.people.values()].find((a) => a.p.role === 'busker');
  assert.ok(Number(ui.layer.dataset.folk) > 10);
  const spot = [[0, 1.5], [1.5, 0], [-1.5, 0], [0, -1.5]].find(([x, z]) => ui.view.stand(busker.x + x, busker.z + z)); assert.ok(spot);
  ui.run(300);
  const prompt = ui.layer.querySelector('.city-use'); assert.equal(prompt.hidden, false); assert.match(prompt.textContent, /^E · Say hello to the (busker|listener)$/); assert.match(ui.layer.dataset.near, /^folk:/);
  const before = ui.asked.length; ui.view.trigger('use'); ui.run(200);
  assert.match(ui.said.at(-1), /^The (busker|listener) says: “[^”]+” \(scenery\)$/); assert.equal(ui.asked.length, before);
  const line = /“([^”]+)”/.exec(ui.said.at(-1))[1]; assert.ok(Object.values(city.LINES).flat().includes(line));
  assert.ok(shown(ui, '.city-speech').includes(line), 'and it stands over their head'); assert.equal(ui.layer.querySelector('.city-labels').getAttribute('aria-hidden'), 'true', 'the notice line speaks, not the picture');
  assert.equal(shown(ui, '.city-label').some((t) => /busker|passer/i.test(t)), false, 'no name sign: that is for agents');
  // With motion reduced not one solid of anybody moves, the strumming hand and the birds included, and an answer still comes.
  ui.document.documentElement.dataset.motion = 'reduce'; ui.run(200); const drawn = () => ui.crowd.filter((u) => u.mesh === 0).at(-1).data; const a = drawn(); assert.ok(a.length > 1000); ui.run(700); assert.deepEqual(drawn(), a);
  ui.view.trigger('use'); ui.run(100); assert.match(ui.said.at(-1), /\(scenery\)$/); assert.deepEqual(drawn(), a);
  delete ui.document.documentElement.dataset.motion;
  // A door within reach comes first.
  const b = city.directory(SEED, null).find((x) => x.id === 'central.search-terminal'); ui.view.goTo(b); ui.run(300); assert.doesNotMatch(ui.layer.dataset.near ?? '', /^folk/);
  // Switched off, the streets are the clockwork ones and nobody answers.
  await ui.view.setPrefs({ reactions: false }); ui.run(300); assert.equal(ui.view.folk().people.size, 0); assert.equal(ui.layer.dataset.folk, '0');
  ui.view.stand(busker.x + spot[0], busker.z + spot[1]); ui.run(300); assert.equal(prompt.hidden, true);
  assert.deepEqual([...new Set(ui.asked)].sort(), ['cityPrefsGet', 'cityPrefsSet', 'cityState', 'harnessState', 'modelFit', 'serverRoom']);
});

test('in the window: a task that was open and is done makes the street clap, a first reading does not, and an umbrella is drawn', async () => {
  const agents = [{ id: 'a1', name: 'Mara', profession: 'Engineer', state: 'working' }], task = (status) => ({ id: 't9', agentId: 'a1', title: 'Build', status });
  const ui = open3d({ agents, tasks: [{ ...task('done'), id: 'old' }, task('running')] }, { weather: 'rain' }); await ui.start();
  const at = city.directory(SEED, null).find((b) => b.id === ui.view.people()[0].workId);
  ui.view.stand(at.door[0], at.door[1] + 6) || ui.view.goTo(at); ui.run(2500);
  const claps = () => [...ui.view.folk().people.values()].filter((a) => a.mode === 'cheer');
  assert.equal(claps().length, 0, 'work finished before the city was opened is no news');
  assert.ok(ui.crowd.some((u) => u.mesh === 3 && u.n > 0), 'umbrellas are cones');
  ui.box.state = { agents: [{ ...agents[0], state: 'idle' }], tasks: [{ ...task('done'), id: 'old' }, task('done')] };
  await ui.view.readLive(); ui.run(400); const n = claps().length; assert.ok(n > 0, 'the street noticed');
  assert.ok(claps().every((a) => a.cheers === at.name)); ui.run(9000); assert.equal(claps().length, 0);
  await ui.view.readLive(); ui.run(400); assert.equal(claps().length, 0, 'the same task is not cheered twice');
});

test('in the window: an agent that is waiting turns and waves, one at work does not, and with motion reduced nobody does', async () => {
  const ui = open3d({ agents: [{ id: 'w', name: 'Tess', profession: 'Sentinel', state: 'approval' }], tasks: [] }, { passersBy: false }); await ui.start();
  const p = ui.view.people()[0]; assert.equal(p.pose, 'waiting');
  ui.view.goToPerson('w'); ui.run(200);
  const { x, z } = p.place, free = [[6, 0], [-6, 0], [0, 6], [0, -6], [4, 4], [-4, 4], [4, -4]].find(([a, b]) => ui.view.stand(x + a, z + b)); assert.ok(free);
  const boxes = () => ui.crowd.filter((u) => u.mesh === 0).at(-1); let waved = 0, stood = 0; const sizes = new Set();
  // A raised arm is a narrow box as tall as an arm whose foot is at the shoulder.
  const raised = (u) => { for (let i = 0; i < u.n; i++) { const b = u.data.slice(i * STRIDE, i * STRIDE + 6); if (b[1] > 1.4 && b[4] > 0.5 && b[3] < 0.2) return true; } return false; };
  for (let i = 0; i < 110; i++) { ui.run(50); raised(boxes()) ? waved++ : stood++; sizes.add(boxes().n); }
  assert.equal(sizes.size, 1, 'the face does not come and go with the wave');
  assert.ok(waved > 20 && stood > 40, `now and then a wave: ${waved} of ${waved + stood}`);
  const turned = boxes().data[9]; assert.ok(Math.abs(Math.atan2(Math.sin(-turned - Math.atan2(ui.view.where().x - x, -(ui.view.where().z - z))), Math.cos(-turned - Math.atan2(ui.view.where().x - x, -(ui.view.where().z - z))))) < 0.1, 'it faces the owner');
  ui.document.documentElement.dataset.motion = 'reduce'; ui.run(100); assert.equal(boxes().data[9], Math.fround(-p.place.yaw), 'stands as recorded');
});

test('a horn and a flutter are made on this computer, and only while the ambient sound is on', () => {
  const made = [], param = () => ({ value: 0, linearRampToValueAtTime() {} }), node = (k) => { made.push(k); return { gain: param(), frequency: param(), connect() {}, start() {}, stop() {} }; };
  class Ctx { constructor() { this.sampleRate = 100; this.currentTime = 1; this.destination = {}; } createGain() { return node('gain'); } createOscillator() { return node('osc'); } createBiquadFilter() { return node('filter'); } createBufferSource() { return node('source'); } createBuffer(_, n) { return { getChannelData: () => new Float32Array(n) }; } resume() {} suspend() {} }
  const a = createAmbience({ AudioContext: Ctx });
  assert.equal(a.cue('horn'), false); assert.equal(made.length, 0, 'no sound, no context');
  a.update({ on: true, volume: 40, where: 'street' }); const n = made.length;
  assert.equal(a.cue('horn'), true); assert.equal(a.cue('wings'), true); assert.ok(made.length > n); assert.equal(a.cue('shout'), false);
  a.update({ on: false }); assert.equal(a.cue('horn'), false);
});

test('in the window: work that ended while nobody was in the street, or while the city was closed, is no news', async () => {
  const agents = [{ id: 'a1', name: 'Mara', profession: 'Engineer', state: 'working' }], task = (status) => ({ agents, tasks: [{ id: 't9', agentId: 'a1', title: 'Build', status }] });
  const cheering = (ui) => [...ui.view.folk().people.values()].filter((a) => a.mode === 'cheer' || a.act === 'clap').length, door = (ui) => city.directory(SEED, null).find((b) => b.id === ui.view.people()[0].workId);
  // Indoors: the task ends, a minute passes, the walker comes out.
  const ui = open3d(task('running')); await ui.start(); const at = door(ui); ui.view.goTo(at); ui.run(500);
  assert.equal(ui.view.enter(at), true); ui.run(500); ui.box.state = task('done'); await ui.view.readLive(); ui.run(60000); ui.view.leave(true); ui.run(1500);
  assert.equal(cheering(ui), 0);
  // The same way in and out with the news still fresh does make them clap: the street is not empty.
  ui.box.state = task('running'); await ui.view.readLive(); ui.view.enter(at); ui.run(500); ui.box.state = task('done'); await ui.view.readLive(); ui.run(500); ui.view.leave(true); ui.run(1500);
  assert.ok(cheering(ui) > 0);
  // Closed: the task ends, the city is opened again.
  const again = open3d(task('running')); await again.start(); again.view.goTo(door(again)); again.run(500); again.view.close(); again.box.state = task('done'); await again.view.open(); again.run(300); await again.view.readLive(); again.run(1500);
  assert.equal(cheering(again), 0);
});

test('in the window: cars brake with the passers-by hidden too, and a change to the city neither frees them nor moves anybody', async () => {
  const ui = open3d({ agents: [], tasks: [] }, { traffic: true, passersBy: false, streetLife: 'busy' }); await ui.start();
  assert.equal(ui.view.stand(5.8, 52), true); for (let i = 0; i < 80 && ui.layer.dataset.braking === '0'; i++) ui.run(500);
  assert.notEqual(ui.layer.dataset.braking, '0'); ui.run(3000);
  await ui.view.setPrefs({ passersBy: true }); ui.view.stand(5.8, 52); for (let i = 0; i < 80 && ui.layer.dataset.braking === '0'; i++) ui.run(500); ui.run(2000);
  const held = ui.view.brakes().size, where = new Map([...ui.view.folk().people.values()].map((a) => [a.id, [a.x, a.z]])); assert.ok(held > 0 && where.size > 10);
  ui.saved.revision++; await ui.view.refresh(); ui.run(50);
  assert.equal(ui.view.brakes().size, held); for (const a of ui.view.folk().people.values()) { const [x, z] = where.get(a.id) ?? [a.x, a.z]; assert.ok(Math.hypot(a.x - x, a.z - z) < 0.4, a.id + ' jumped'); }
  await ui.view.setPrefs({ reactions: false }); ui.run(100); assert.equal(ui.layer.dataset.braking, '0');
});

test('in the window: words are shown with the names switched off, and never for somebody who is out of the picture', async () => {
  const ui = open3d({ agents: [], tasks: [] }, { labels: false }); await ui.start();
  const busker = [...ui.view.folk().people.values()].find((a) => a.p.role === 'busker'), spot = [[0, 1.5], [1.5, 0], [-1.5, 0], [0, -1.5]].find(([x, z]) => ui.view.stand(busker.x + x, busker.z + z)); assert.ok(spot);
  const speech = () => shown(ui, '.city-speech'), hear = () => { let n = 0; for (let i = 0; i < 40; i++) { ui.run(250); n += speech().length; } return n; };
  ui.view.setMode('top'); ui.run(300); assert.ok(hear() > 0, 'seen from above, in the picture'); assert.equal(shown(ui, '.city-label').length, 0, 'and no names'); assert.equal(ui.layer.querySelector('.city-labels').hidden, false);
  ui.view.setMode('free'); ui.run(300); // the free camera hangs high over the walker's back: whoever is beside the walker is below the picture or in it, never pinned to its middle
  for (let i = 0; i < 20; i++) { ui.run(250); for (const n of ui.layer.querySelectorAll('.city-speech')) if (!n.hidden) assert.doesNotMatch(n.style.transform ?? '', /, 64px\)/); }
});

test('in the window: an umbrella does not hang in the air after the look has changed and the rain has gone', async () => {
  const ui = open3d({ agents: [], tasks: [] }, { weather: 'rain' }); await ui.start(); ui.run(3000); assert.ok(ui.plainCones.n > 0);
  await ui.view.setPrefs({ preset: 'cine' }); ui.run(500); assert.equal(ui.layer.dataset.look, 'fine');
  await ui.view.setPrefs({ weather: 'clear' }); ui.run(9000); await ui.view.setPrefs({ preset: 'ps2' }); ui.run(1500);
  assert.equal(ui.layer.dataset.umbrellas, '0'); assert.equal(ui.plainCones.n, 0);
});

test('what somebody does with their body is where a body has it: hands that meet, a cap the right way round, a dog on its haunches', () => {
  const look = { skin: [1, 0, 0], top: [0, 1, 0], bottom: [0, 0, 1], hair: [0, 0, 0], hat: 'cap', hatColor: [1, 1, 0] };
  // The peak of a cap is over the eyes, in the plain looks as in the fine one: ahead of somebody who looks north is -z.
  const out = []; figure(out, 0, 0, 0, 0, look, 0, 1, { head: 0, kind: '', t: 0 }); const boxes = []; for (let i = 0; i < out.length; i += STRIDE) boxes.push(out.slice(i, i + STRIDE));
  const peak = boxes.find((b) => b[4] < 0.04 && b[6] === 1 && b[7] === 1), eye = boxes.find((b) => b[3] < 0.06); assert.ok(peak[2] < -0.1 && eye[2] < -0.1);
  // Clapping hands turn towards each other, by the same measure, and more at the clap than between two.
  const turns = (t) => { const o = lists(); fineFigure(o, 0, 0, 0, 0.5, look, 0, 1, { head: 0, kind: 'clap', t }); return [o[FINE.arm][9], o[FINE.arm][9 + STRIDE]].map((v) => v + 0.5); };
  for (const t of [0, 0.07, 0.14, 0.3]) { const [left, right] = turns(t); assert.ok(Math.abs(left + right) < 1e-9 && right > 0.15 && right < 0.5, `${left} ${right}`); }
  assert.ok(Math.max(...[0.1, 0.14, 0.2].map((t) => turns(t)[1])) - Math.min(...[0.4, 0.43, 0.46].map((t) => turns(t)[1])) > 0.1);
  // Every part of a sitting dog stands on the ground or on another part of it.
  const parts = []; dog((_, mesh, x, y, z, yaw, ox, oy, oz, sx, sy, sz) => parts.push([oy, oy + sy, oz - sz / 2, oz + sz / 2]), null, { x: 0, z: 0, yaw: 0, stride: 0, sits: true, glad: false }, [0, 0, 0], 0);
  const back = parts.filter((p) => p[2] < -0.05 && p[0] <= 0.001); assert.ok(back.length >= 2, 'its hind part is on the ground');
});
