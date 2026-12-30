// The city's rules for what moves, plays and is told, recorded for the Rust edition: rust-city.mjs runs
// this beside its own cases and writes both into cases/city.json. An answer that went through many sines
// is { roughly }: the replay may differ from it in the seventh digit after the point.
import { createHash } from 'node:crypto';
import * as C from '../src/core/city/index.mjs';

const list = (m) => [...m].map(([k, v]) => ({ building: k, ...v }));
const plainWay = (r) => ({ kind: r.kind, seconds: r.seconds, metres: r.metres, at: [-1, 0, 0.7, 1.9, 2.6, 3.3, 5.5, 8.8, 40].map((t) => r.at(t)) });
const scene = (s) => ({ kind: s.kind, on: s.on, short: s.short, line: s.line, rows: s.rows ?? [] });
const street = (seed, edits, x, z, n) => { const out = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push(C.blockOf(seed, x + i, z + j, edits)); return out; };
const someone = ({ route, metres, at, yaw, sits, beside, mate, hears, lane, coat, scenery, ...p }) => ({ ...p, route: route ?? [], metres: metres ?? 0, at: at ?? [0, 0], yaw: yaw ?? 0, sits: !!sits, beside: beside ?? null, mate: mate ?? null, hears: hears ?? null, lane: lane ?? [0, 0], coat: coat ?? null });
export const CALLS = {
  // Vehicles as the clock has them, held back by whoever walks where told: how each is held, and who honks.
  brakes: (seed, x, z, density, walkers, steps) => {
    const b = C.createBrakes(), out = [];
    let t = 100;
    steps.forEach(([dt, present], n) => {
      t += dt;
      const v = C.traffic(seed, x, z, 120, t, () => false, () => true, density, b), at = walkers.map(([a, c, step]) => (a === 'car' ? [v[c % v.length].x, v[c % v.length].z + step] : [a + step * n, c]));
      const horns = b.step(dt, v, present ? at : []);
      out.push([b.size, horns.map((h) => h.id), v.slice(0, 12).map((h) => [h.id, b.of(h.id), b.lane(h.lane)])]);
    });
    return out;
  },
  lampRound: (seed, n) => C.lampRound(seed, n),
  lampGame: (seed, n, moves) => { let g = C.lampStart(C.lampRound(seed, n)); return (moves ?? g.round.way).map((d) => { g = C.lampMove(g, d); return [g.at, g.left, g.moves, g.won, C.lampWords(g)]; }); },
  busRide: (a, b) => plainWay(C.busRide(a, b)), monorailRide: (...a) => plainWay(C.monorailRide(...a)), liftRide: (...a) => plainWay(C.liftRide(...a)), trainRide: (d, n) => plainWay(C.trainRide({ d }, n)),
  tunnel: (w, d, h, z, reach) => [C.tunnelLamps({ w, d }, z, reach), C.tunnelParts({ w, d, h }, z, reach)],
  ridersPlatform: (seed, x, z) => C.ridersPlatform(C.platformOf(seed, null, x, z)).parts.map((p) => [p.part, p.x, p.z]),
  recordOf: (id, from) => C.recordOf(id, from), budgetLine: (t) => C.budgetLine(t),
  scenes: (state, now) => C.scenesOf(state, now),
  scenesAt: (seed, state, now) => { const all = C.directory(seed), s = C.scenesOf(state, now), who = C.peopleOf(state, all); return s && all.map((b) => [b.id, C.scenesAt(b, s, who).map(scene)]).filter((b) => b[1].length); },
  overlay: (seed, kind, state, machine, cards, now) => { const buildings = C.directory(seed), o = C.overlayOf(kind, { scenes: C.scenesOf(state, now), pulse: C.pulseOf(state, machine, cards), people: C.peopleOf(state, buildings), buildings }); return o && { ...o, entries: list(o.entries) }; },
  grouped: (l) => l.map(C.grouped), pulseKey: (...a) => C.pulseKey(C.pulseOf(...a)),
  // Walks: through pillars on a grid, and between places of the city.
  pathOn: (from, to, step, field, budget) => C.pathOn((x, z) => Math.abs((x % 7) - 3) < 1 && Math.abs((z % 5) - 2) < 1.6, from, to, { step, ...(field.length === 4 ? { box: field } : { pad: field[0] }), budget }),
  walkBetween: (seed, a, b) => {
    const at = (id) => C.buildingById(seed, null, id), solid = (x, z) => { const k = C.blockOf(seed, Math.floor(x / C.CHUNK), Math.floor(z / C.CHUNK), null); return k.buildings.some((b) => x > b.x - 0.4 && x < b.x + b.w + 0.4 && z > b.z - 0.4 && z < b.z + b.d + 0.4) || k.props.some((p) => C.hits(p.part, p.x, p.z, p.rot, x, z, 0.4)); };
    const place = ([space, buildingId, x, z, seated]) => ({ space, buildingId, x, z, yaw: 0, seated: !!seated }), stand = (p) => { if (p[0] !== 'door') return place(p); const d = C.doorStep(at(p[1])); return place(['street', p[1], d[0], d[1]]); };
    const legs = C.walkBetween(stand(a), stand(b), { building: at, streetSolid: solid });
    return legs && [legs.map(({ space, ...l }) => l), C.walkLength(legs), [-1, 0, 0.5, 3, 7.7, 12, 19, 33, 60, 1e4].map((m) => { const { space, ...p } = C.walkAt(legs, m); return p; })];
  },
  glb: (id, slots) => { const b = C.partToGlb(id, { slots }); return [b.length, createHash('sha256').update(b).digest('hex')]; },
  // The folk of some blocks, and a while of their street: the walker goes where each part says.
  folk: (seed, edits, x, z, n, density, hours) => street(seed, edits, x, z, n).map((b) => { const f = C.folkOf(seed, b, { density, hours }); return { people: f.people.map(someone), flocks: f.flocks }; }),
  hours: (l) => l.map((h) => [C.partOfDay(h), C.outAt(h)]), wayWords: (l) => l.map(([a, b]) => C.wayWords(a, b)),
  crowd: (seed, edits, x, z, density, parts) => {
    const crowd = C.createCrowd(), out = [], near = (n) => Array.from({ length: n * n }, (_, i) => ({ cx: x + i % n, cz: z + Math.floor(i / n) }));
    let still = 0;
    const solid = (a, b, r) => { const k = C.blockOf(seed, Math.floor(a / C.CHUNK), Math.floor(b / C.CHUNK), edits); return k.buildings.some((h) => a + r > h.x && a - r < h.x + h.w && b + r > h.z && b - r < h.z + h.d) || k.props.some((p) => C.hits(p.part, p.x, p.z, p.rot, a, b, r)); };
    for (const p of parts) {
      const { steps = 20, dt = 0.1, hours = 12, fall = 'dry', kind = 'clear', near: n = 2, edition = 0, news = [], calm = false, there = true, go = null, to = null, v: speed = 0, talk = null, seconds = 0 } = p;
      crowd.visit(near(n), (b) => C.folkOf(seed, C.blockOf(seed, b.cx, b.cz, edition ? edits : null), { density, hours }), seconds, fall === 'rain', String(C.partOfDay(hours)), edition);
      let [px, pz] = p.at ?? [0, 0];
      const people = [...crowd.people.values()], who = go === null ? null : people.filter((a) => !p.role || a.p.role === p.role)[go % 97] ?? people[0];
      for (let i = 0; i < steps; i++) {
        let yaw = p.yaw ?? 0, vx = 0, vz = 0;
        // Beside somebody (off is where), or straight at them.
        if (who && to === 'at') { const d = Math.hypot(who.x - px, who.z - pz) || 1; vx = (who.x - px) / d * speed; vz = (who.z - pz) / d * speed; px += vx * dt; pz += vz * dt; yaw = Math.atan2(vx, -vz); }
        else if (who) { px = who.x + Math.sin(who.yaw + (p.turn ?? 0)) * (p.off ?? 1.5); pz = who.z - Math.cos(who.yaw + (p.turn ?? 0)) * (p.off ?? 1.5); yaw = Math.atan2(who.x - px, -(who.z - pz)); }
        still = vx || vz || p.walks ? 0 : still + dt;
        crowd.step(dt, { px, pz, pyaw: yaw, vx, vz, there, still, fall, kind, hours, solid, paved: p.paved ? () => true : undefined, news, calm });
        if (talk && i % 7 === 3) { const at = crowd.near(px, pz, 6); out.push(['near', at && [at.who.id, at.distance], crowd.talk((at?.who ?? who ?? { id: 'nobody' }).id, { hours, fall, kind, ...talk })]); }
      }
      out.push([crowd.clock, crowd.moved, [...crowd.people.values()].map((a) => [a.id, a.x, a.z, a.yaw, a.head, a.v, a.stride, a.act, a.mode, a.umbrella, a.say, a.away === Infinity ? null : a.away, a.dog && [a.dog.x, a.dog.z, a.dog.yaw, a.dog.sits, !!a.dog.glad]]),
        crowd.birds().map((b) => [b.x, b.y, b.z, b.yaw, b.wings, b.peck]), crowd.talkers().map((a) => a.id)]);
    }
    return out;
  },
};
// Numbers to seven digits after the point: enough to tell a step of anybody from another.
export const short = (v) => JSON.parse(JSON.stringify(v ?? null, (_, x) => (typeof x === 'number' ? Math.round(x * 1e7) / 1e7 : x)));
export const ROUGHLY = new Set(['crowd', 'brakes']), NEAR = new Set(['walkBetween', 'folk', 'busRide', 'liftRide', 'monorailRide', 'trainRide']);

// ---- what the app holds, for the cards, the scenes and the map ----
const NOW = Date.parse('2026-12-02T12:00:00.000Z');
const agent = (id, name, profession, state, more = {}) => ({ id, name, profession, state, ...more });
const task = (agentId, projectId, status, title, more = {}) => ({ agentId, projectId, status, title, ...more });
const busy = { professions: { Architect: 'Plans the work, and says so. . ', Engineer: 'Builds', Odd: 5 }, departments: [{ id: 'd1', name: 'Design\u202e & build' }, { id: 'd2', name: 'x'.repeat(80) }], formerAgents: [{ id: 'old', name: 'Olu' }], memories: 12400,
  agents: [agent('ada', 'Ada', 'Architect', 'working', { departmentId: 'd1', providerLabel: 'a local model' }), agent('bo', 'Bo', 'Engineer', 'testing', { departmentId: 'd1', leadId: 'ada', scripted: true }), agent('cy', '', 'Oracle', 'planning', { departmentId: 'gone', leadId: 'old' }), agent('dee', 'Dee', 'Odd', 'idle', { leadId: 'nobody', departmentId: 'd2' }), agent('eli', 'Eli', '', 'tool', { leadId: 'ada' }),
    ...['f', 'g', 'h', 'i', 'j', 'k'].map((n) => agent(n, 'Agent ' + n, 'Engineer', 'idle', { leadId: 'ada' }))],
  projects: [{ id: 'p1', name: 'Liminal' }, { id: 'p2', name: '' }, { id: 'p3', name: 'Quiet' }, { id: 'p4', name: 'Atrium' }, { id: 7, name: 'No id' }],
  tasks: [task('ada', 'p1', 'running', 'Plan “north”', { usage: { tokensIn: 1200, tokensOut: 340.9 } }), task('bo', 'p1', 'running', 'Build', { usage: { tokensIn: 50, tokensOut: 0, estimated: true } }), task('cy', 'p1', 'running', ''), task('cy', 'p2', 'running', 'Ask'), task('eli', 'p2', 'running', 'Tools'), task('dee', 'p2', 'queued', 'Later'), task('ghost', 'p4', 'waiting', 'Nobody'), task('ada', 'p4', 'queued', 'Two'), task('ada', null, 'queued', 'Three'), task('ada', 'p1', 'blocked', 'Four'),
    task('ada', 'p1', 'failed', 'Fell over', { finishedAt: '2026-12-02T09:00:00.000Z' }), task('bo', 'p1', 'failed', 'Latest\u0007 one', { updatedAt: NOW - 1000 }), task('bo', 'p3', 'failed', 'Old', { finishedAt: '2026-12-01T11:00:00.000Z' }), task('bo', 'p3', 'failed', 'Ahead', { finishedAt: '2026-12-02T13:00:00.000Z' }), task('bo', 'p3', 'failed', 'Never'), task('ghost', 'p1', 'done', 'Used', { usage: { tokensIn: 7, tokensOut: 1 } }), task('dee', 'p1', 'done', 'Did', { usage: { tokensIn: 390, tokensOut: 1200 } }), task('eli', 'p1', 'done', 'Did', { usage: { tokensIn: -4, tokensOut: 'x' } })] };
const personnel = { files: { ada: { title: 'Lead architect', rank: { name: 'Keeper' }, next: { short: 12, name: 'Warden' }, autonomy: { level: 2, name: 'Asks first', allows: 'May read. Asks before it writes.', suspended: true }, xp: { count: { tasks: 1, subtasks: 1234, approvedWrites: 0, passedChecks: 2.6 }, scriptedTasks: 1 } }, bo: { title: '', rank: null, next: { short: 0 }, autonomy: null, xp: { count: null } }, cy: { rank: { name: '' }, next: { short: 1, name: 'Next' }, xp: { count: {}, scriptedTasks: 0 } } } };
const classes = { members: [{ agentId: 'ada', classId: 'c1' }, { agentId: 'bo', classId: 'gone' }, { agentId: 'cy', classId: null }], catalog: [{ id: 'c1', name: 'Surveyor', title: 'maps and plans' }] };
const limit = (scope, ownerId, period, tokens, used, more = {}) => ({ scope, ownerId, period, tokens, used, left: Math.max(0, tokens - used), ...more });
const treasury = { limits: [limit('organization', null, 'day', 50000, 1234, { estimated: true }), limit('agent', 'ada', 'month', 1000, 1000, { reached: true }), limit('department', 'd1', 'total', 9e6, 5.4), limit('agent', 'bo', 'week', 1, 0), limit('department', 'd9', 'day', 1, 0), null, limit('organization', null, 'month', 100, 100, { reached: true })],
  report: { agents: [{ id: 'ada', day: { tokens: 10 }, month: { tokens: 2000, estimated: true }, total: { tokens: 1234567 } }, { id: 'bo', day: null }] } };
export const docs = { busy, personnel, classes, treasury, four: { state: busy, personnel, classes, treasury }, none: { state: busy }, part: { state: busy, personnel: {}, classes: {}, treasury: {} } };

export function cases(add, { SEEDS }) {
  for (const seed of SEEDS) for (let n = -1; n < 13; n += seed === 'liminal-city' ? 1 : 3) { add('lampRound', seed, n); add('lampGame', seed, n, null); }
  add('lampGame', 'liminal-city', 1, ['north', 'south', 'west', 'east', 'up', 'north', 'north', 'north', 'north', 'north', 'west', 'west', 'west', 'west', 'west', 'south', 'south', 'east', 'south']);
  for (const a of [[[36, 14], [36, 142]], [[-100, 900], [-100, 850]], [[5, 0], [5, 0]]]) add('busRide', ...a);
  for (const a of [[98, 290, -252, 7.1], [98, -4000, -252, 7.1], [0, 0, 1, 2]]) add('monorailRide', ...a);
  for (const a of [[[10, 20], [0, 1], 44, true], [[10, 20], [-1, 0], 8, false], [[0, 0], [0, -1], 900, true]]) add('liftRide', ...a);
  for (const a of [[24, 1], [24, 4], [30, 90]]) add('trainRide', ...a);
  for (const z of [-60, 0, 12, 40, 99.5]) add('tunnel', 14, 24, 4.4, z, 48);
  add('ridersPlatform', 'liminal-city', 1, 1);
  for (const id of ['ada', 'bo', 'cy', 'dee', 'eli', 'k', 'ghost']) for (const from of ['@four', '@none', '@part']) add('recordOf', id, from);
  add('recordOf', 'ada', {}); for (const t of ['@treasury', null, {}, { limits: [] }, { limits: [limit('agent', 'x', 'day', 1, 1)] }]) add('budgetLine', t);
  for (const s of ['@busy', '@state', '@empty', null]) { add('scenes', s, NOW); add('scenesAt', 'liminal-city', s, NOW); for (const kind of [...C.OVERLAYS, 'other']) add('overlay', 'liminal-city', kind, s, '@machine', '@cards', NOW); }
  add('grouped', [0, 1, 999, 1000, 12400, 1234567.9, -5, null, 1e9]);
  for (const a of [['@state', '@machine', '@cards'], ['@empty', '@bare', '@idle'], ['@busy', null, null], [null, null, null]]) add('pulseKey', ...a);
  for (const [from, to, step, field, budget] of [[[0, 0], [20, 14], 1, [10], 8000], [[0, 0], [20, 14], 0.5, [3], 8000], [[3, 2], [10, 7], 1, [10], 8000], [[-8.3, 4.4], [31.2, -9.9], 1, [14], 8000], [[0, 0], [0.2, 0.1], 1, [10], 8000], [[0, 0], [60, 60], 1, [10], 50], [[1, 1], [12, 9], 0.5, [0, 0, 14, 12], 8000], [[0, 0], [2, 9], 1, [0, 0, 1, 1], 8000], [[0, 0], [9000, 9000], 1, [10], 8000]]) add('pathOn', from, to, step, field, budget);
  const T = 'central.admin-tower', H = 'central.city-hall', S = 'central.user-settings';
  for (const [a, b] of [[['room', T, 3, 3], ['room', T, 9, 12, 1]], [['room', T, 3, 3], ['room', T, 3, 3, 1]], [['room', T, 3, 3], ['room', T, 3, 3]], [['room', T, 3, 3], ['door', T]], [['door', T], ['room', T, 9, 12, 1]], [['door', T], ['door', H]], [['room', T, 3, 3], ['room', H, 4, 6, 1]], [['door', S], ['room', H, 4, 6, 1]], [['room', S, 3, 3], ['room', T, 5, 5]], [['door', T], ['room', 'technology.data-center', 5, 5]], [['room', 'gone.x', 1, 1], ['room', T, 5, 5]]]) for (const seed of SEEDS.slice(0, 2)) add('walkBetween', seed, a, b);
  for (const p of C.KIT) add('glb', p.id, {}); add('glb', 'car', { $paint: '#102030', $accent: '#ff00aa' }); add('glb', 'tree_large', { $leaf: '#ffffff' });
  for (const [x, z, density, walkers] of [[36, 36, 1, [[4, 30, 0]]], [36, 36, 2, [['car', 0, 6], ['car', 3, -7]]], [-500, 220, 2, [['car', 1, 3], ['car', 2, 9], ['car', 5, 14]]]]) for (const seed of SEEDS.slice(0, 2)) add('brakes', seed, x, z, density, walkers, Array.from({ length: 90 }, (_, i) => [i === 50 ? 2 : i % 9 ? 0.1 : 0.016, i % 60 < 45]));
  add('hours', [0, 4.9, 5, 6.5, 7, 8, 10, 12, 16.5, 20.9, 21, 22.9, 23, 24, 30, -1]); add('wayWords', [[0, 0], [10, 3], [64, 0], [-70, -60], [200, 10], [5, -900], [-300, 299]]);
  for (const seed of SEEDS) for (const [x, z, density, hours] of [[-4, -4, 1, 12], [0, 0, 2, 9], [3, 1, 0.5, 18.5], [-9, 6, 2, 22], [0, 0, 1, 3]]) add('folk', seed, seed === 'after-hours' ? '@rich' : null, x, z, 2, density, hours);
  const news = [{ id: 'n1', x: 40, z: 40, name: 'City Hall' }], talk = { station: 'Central', way: 'a block west', waiting: 'the Treasury', place: 'Midtown' };
  const days = [
    [{ go: 0, off: 1.5, steps: 60 }, { go: 0, to: 'at', v: 9, steps: 30 }, { go: 0, off: 1.2, talk, steps: 60 }],
    [{ at: [30, 30], steps: 30 }, { at: [30, 30], fall: 'rain', kind: 'rain', steps: 80 }, { at: [30, 30], fall: 'snow', kind: 'snow', hours: 22.5, steps: 40 }, { calm: true, steps: 5 }, { edition: 1, steps: 20 }],
    [{ go: 3, turn: Math.PI, off: 2, walks: true, steps: 90 }, { at: [40, 44], news, steps: 60 }, { near: 1, steps: 10 }, { near: 3, seconds: 500, steps: 20 }],
    [{ role: 'sitter', go: 0, talk, steps: 80 }, { role: 'busker', go: 0, off: 4, steps: 80 }, { role: 'busker', go: 0, off: 2, talk: {}, steps: 60 }, { role: 'dog', go: 0, off: 2, steps: 60 }, { role: 'jogger', go: 0, to: 'at', v: 8, steps: 60 }],
    [{ at: [20, 20], there: false, steps: 150 }, { role: 'friend', go: 0, talk, steps: 50, kind: 'fog', hours: 6 }, { role: 'chatter', go: 0, off: 3, steps: 120, paved: true }],
  ];
  for (const [i, seed] of SEEDS.slice(0, 3).entries()) for (const [x, z] of [i ? [-3, 2] : [0, 0]]) for (const d of days) add('crowd', seed, '@rich', x, z, i % 2 ? 2 : 1, d);
  add('crowd', 'liminal-city', '@rich', 0, 0, 2, [{ near: 3, steps: 600, at: [60, 60], dt: 0.05, news }]);
}
