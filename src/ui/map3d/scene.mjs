// The scenery of the 3D colony map: the twelve districts of colony-map.mjs as floating islands, with
// their bridges, rail lines and gates over a sea of cloud. It only makes lists of numbers for the
// city's renderer (../city/gl.mjs), so it runs without a page. Where things stand, what they are
// called and how they are joined comes from colony-map.mjs; who is here and what moves is handed to
// buildLive by the caller. Nothing here makes up a person, a ride or an alert.
// Distances are metres, Y is up, and a point (x, y) of the flat map lies at X = x / 4, Z = y / 2.
import { KIND, MESH } from '../city/gl.mjs';
import { hexRgb } from '../city/math.mjs';
import { figure } from '../city/figure.mjs';
import { HIDDEN_DOORS, DISTRICTS, BRIDGES, SERVICES, GATES, CASE_AT, PAWN_BADGE, PAWN_MAX } from '../colony-map.mjs';

export { PAWN_MAX }; // both maps draw the same number of crew members on an island

// --- Paint -----------------------------------------------------------------------------------------
// A material is a colour and what the renderer does with it: nothing, lamps behind windows (cells of
// 3 by 4 metres, `lit` of them on), a glow of its own, or moving water. `n` picks which windows are
// lit; it is kept under a hundredth, for with a larger seed the renderer's rounding makes them flicker.
const paint = (hex, k = 1) => ({ rgb: hexRgb(hex).map((c) => c * k), kind: KIND.plain, a: 0, b: 0 });
const glow = (hex, k = 1) => ({ ...paint(hex, k), kind: KIND.glow });
const panes = (hex, lit, n) => ({ ...paint(hex), kind: KIND.building, a: lit, b: n / 1000 });
const water = (hex) => ({ ...paint(hex), kind: KIND.water });
const tone = (m, k) => ({ ...m, rgb: m.rgb.map((c) => c * k) });
const blend = (a, b, t) => ({ ...a, rgb: a.rgb.map((c, i) => c + (b.rgb[i] - c) * t) });

const STONE = paint('#a79bd2'), STEEL = paint('#8c86b8'), DARK = paint('#262044'), IRON = paint('#4a4374'), WHITE = paint('#eae6fb');
const LEAF = paint('#4f9a68'), LEAF_LIGHT = paint('#74bd7c'), LEAF_DARK = paint('#2f6e58'), BARK = paint('#6d5148'), SOIL = paint('#5a4452'), WOOD = paint('#b98757');
const CYAN = glow('#7fe9ff'), WARM = glow('#ffd79a'), CREAM = glow('#fff0cc'), PINK = glow('#ff6fd8'), RED = glow('#ff5a5a'), GREEN = glow('#58e08c');

// --- Pen -------------------------------------------------------------------------------------------
// A pen draws in its own directions: u and v along the ground, h up from where it stands. On an
// island u runs to the right and the front, v to the left and the front, as on the flat map.
// Every solid is given by the middle of its foot, then its size.
// The renderer tells the two directions of a wall with windows apart by the larger part of its normal.
// On an island turned by an eighth both parts are equal, so such a wall leans a hair to one side.
const LEAN = 0.012;
function pen(lists, x, y, z, turn = 0, lamp = 1) {
  const c = Math.cos(turn), s = Math.sin(turn);
  const put = (mesh) => (u, h, v, su, sh, sv, m, yaw = 0) => {
    const k = m.kind === KIND.glow ? lamp : 1;
    lists[mesh].push(x + c * u + s * v, y + h, z - s * u + c * v, su, sh, sv, m.rgb[0] * k, m.rgb[1] * k, m.rgb[2] * k, turn + yaw - (m.kind === KIND.building ? LEAN * Math.sign(Math.sin(2 * (turn + yaw))) : 0), m.kind, m.a, m.b, 0);
  };
  const box = put(MESH.box), gable = put(MESH.wedge), drum = put(MESH.cyl), cone = put(MESH.cone);
  return {
    box, drum, cone,
    gable, // a roof whose ridge runs along u; turn it a quarter for a ridge along v
    // Two mirrored sides are half a turn, so these hang from h with their faces still outwards.
    spike: (u, h, v, w, len, m, yaw = 0) => cone(u, h, v, -w, -len, w, m, yaw),
    keel: (u, h, v, su, len, sv, m, yaw = 0) => gable(u, h, v, -su, -len, sv, m, yaw),
    at: (u, h, v, yaw = 0) => pen(lists, x + c * u + s * v, y + h, z - s * u + c * v, turn + yaw, lamp),
  };
}
// A smooth sloping bar made of roofs that lie alternately on their feet and on their ridges. It runs
// along v from 0 to `run` and climbs `rise`; `deep` is its thickness measured straight up.
function slope(P, run, rise, wide, deep, m) {
  const n = Math.max(1, Math.round(2 * rise / deep)), d = run / (n + 2), h = rise / n;
  for (let i = 0; i < n; i++) { P.gable(0, i * h, d * (i + 1), wide, h, d * 2, m); P.keel(0, (i + 1) * h, d * (i + 2), wide, h, d * 2, m); }
}
// An upright plate with eight sides, w across, its middle at height h; it faces along v.
function octagon(P, u, h, v, w, deep, m) {
  const a = w * (Math.SQRT2 - 1), c = (w - a) / 2, Q = Math.PI / 2;
  P.box(u, h - a / 2, v, w, a, deep, m); P.box(u, h + a / 2, v, a, c, deep, m); P.box(u, h - w / 2, v, a, c, deep, m);
  for (const t of [-a / 2, a / 2]) { P.gable(u + t, h + a / 2, v, deep - 0.02, c, c * 2, m, Q); P.keel(u + t, h - a / 2, v, deep - 0.02, c, c * 2, m, Q); }
}
// A moon that opens to the right: a straight back, two slanting pieces and two pointed horns.
function crescent(P, m) {
  const Q = Math.PI / 2;
  P.box(-1.6, -0.75, 0, 1, 1.5, 0.7, m);
  slope(P.at(-2.1, 0.75, 0, Q), 2.5, 1.05, 0.68, 0.7, m); P.gable(0.4, 1.3, 0, 0.66, 0.5, 1.8, m, Q);
  slope(P.at(0.4, -1.8, 0, -Q), 2.5, 1.05, 0.68, 0.7, m); P.keel(0.4, -1.3, 0, 0.66, 0.5, 1.8, m, Q);
}
// The same random numbers for the same name, every time.
function random(name) {
  let a = 2166136261;
  for (const ch of name) a = Math.imul(a ^ ch.charCodeAt(0), 16777619);
  return (lo = 0, hi = 1) => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return lo + ((t ^ (t >>> 14)) >>> 0) / 4294967296 * (hi - lo); };
}
const lerp = (a, b, t) => a + (b - a) * t;

// --- Where things stand ----------------------------------------------------------------------------
const TURN = -Math.PI / 4;                 // an island is a square standing on its corner
// How high each island floats. The north lies a little higher, so it is not hidden by the south, and
// no two joined islands are level: a bridge between them has a visible fall.
const LEVEL = { nexus: 0, mall: -1.5, engineering: 1.7, archive: 1.3, observatory: 3.2, industrial: -1.1, residential: -1.3, botanical: -2.2, midnight: 0.8, dreamscape: 2.7, backrooms: 2.5, hypernet: -1.8 };
const SPOTS = new Map(DISTRICTS.map((d) => [d.id, Object.freeze({ x: d.at[0] / 4, y: LEVEL[d.id] ?? 0, z: d.at[1] / 2, r: d.id === 'nexus' ? 19 : d.r * 2 * Math.SQRT2 })]));
export const spot = (id) => SPOTS.get(id) ?? null;
const half = (id) => spot(id).r / Math.SQRT2; // half the side of an island
const GATE_R = 7.2;
const GATE_SPOTS = new Map(GATES.map((g) => [g.side, Object.freeze({ x: g.at[0] / 4, y: spot(g.from).y - 1, z: g.at[1] / 2 })]));
export const gateSpot = (side) => GATE_SPOTS.get(side) ?? null;
// Where a hidden room's door stands: where the flat map draws it, at the height of its district.
export const doorSpot = (id) => { const d = HIDDEN_DOORS.find((x) => x.id === id); return d ? { x: d.at[0] * 0.25, y: spot(d.in).y - 1, z: d.at[1] * 0.5 } : null; };
const DEEP = 21;  // the longest rock ends this far below its island
const SEA = -29;  // where the cloud sea lies
export const EXTENT = (() => {
  const all = [...[...SPOTS.values()].map((s) => [s, s.r + 4]), ...[...GATE_SPOTS.values()].map((s) => [s, GATE_R + 1])];
  const low = (k) => Math.min(...all.map(([s, r]) => s[k] - r)), high = (k) => Math.max(...all.map(([s, r]) => s[k] + r));
  return Object.freeze({ x0: low('x'), x1: high('x'), z0: low('z'), z1: high('z'), y0: Math.min(...all.map(([s]) => s.y)) - DEEP, y1: Math.max(...all.map(([s]) => s.y)) + 16 });
})();

// A walk around an island, `out` metres outside its edge. q counts the corners: 0 north, 1 east,
// 2 south, 3 west, and what lies between them. The corners are cut off, so a train can turn.
const CORNERS = [[0, -1], [1, 0], [0, 1], [-1, 0]], CUT = 2.6;
function rim(id, q, out) {
  const s = spot(id), R = s.r + out * Math.SQRT2, cut = CUT / (R * Math.SQRT2), n = Math.round(q), off = q - n;
  const raw = (t) => { const i = Math.floor(t), a = CORNERS[((i % 4) + 4) % 4], b = CORNERS[(((i + 1) % 4) + 4) % 4], f = t - i; return [s.x + lerp(a[0], b[0], f) * R, s.z + lerp(a[1], b[1], f) * R]; };
  if (Math.abs(off) >= cut) return raw(q);
  const a = raw(n - cut), b = raw(n + cut), f = (off + cut) / (2 * cut);
  return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
}
// Where the line from island a to island b, moved `side` metres to its right, leaves a: as a q.
function leaves(a, b, side, out) {
  const A = spot(a), B = spot(b), dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, R = A.r + out * Math.SQRT2;
  let lo = 0, hi = R * 2;
  const p = (t) => [ux * t - uz * side, uz * t + ux * side];
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, [x, z] = p(m); if (Math.abs(x) + Math.abs(z) < R) lo = m; else hi = m; }
  const [x, z] = p(lo), f = Math.abs(x) / R;
  return x >= 0 ? (z < 0 ? f : 2 - f) : (z > 0 ? 2 + f : 4 - f);
}
// A bridge is a straight deck between the edges of two islands.
const landing = (a, b) => { const [x, z] = rim(a, leaves(a, b, 0, 0), 0); return [x, spot(a).y, z]; };
export const bridgeEnds = (a, b) => (spot(a) && spot(b) && a !== b ? [landing(a, b), landing(b, a)] : null);
const LANDINGS = new Map(DISTRICTS.map((d) => [d.id, BRIDGES.filter((b) => b.includes(d.id)).map(([a, b]) => leaves(d.id, a === d.id ? b : a, 0, 0))]));

// --- Rail ------------------------------------------------------------------------------------------
// A train runs beside the bridge, goes round the rim of an island and leaves by its next bridge. The
// two lines meet at the Archive and in Engineering, so the Glass Shuttle runs a floor higher.
const RAIL_OUT = 1.5, RAIL_SIDE = 3.3, RAIL_UP = { violet: 3.4, glass: 6.9 };
const CABLE_UP = 10.8, HANG = 4.6; // the lift's cable over the higher island, and its cabin under the cable
// The flat map keeps rail on one side of a bridge whichever way it is ridden: seen from the district
// with the lower number, on the right.
const numberOf = (id) => DISTRICTS.findIndex((d) => d.id === id);
const sideOf = (a, b) => (numberOf(a) < numberOf(b) ? RAIL_SIDE : -RAIL_SIDE);
function rimRun(id, from, to) { // the points of the rim from one q to another, corners included
  const cut = CUT / ((spot(id).r + RAIL_OUT * Math.SQRT2) * Math.SQRT2), qs = [from], dir = Math.sign(to - from) || 1, inside = (q) => (q - from) * dir > 1e-6 && (to - q) * dir > 1e-6;
  for (let n = Math.round(from); (n - to) * dir <= 1; n += dir) for (const q of [n - dir * cut, n + dir * cut]) if (inside(q)) qs.push(q);
  return [...qs, to];
}
const STOPS = new Map(); // service|island -> { gate: { neighbour: q }, stop: q }
for (const s of SERVICES) {
  if (s.kind === 'lift') continue;
  s.stops.forEach((id, i) => {
    const n = s.stops.length, near = [s.loop || i > 0 ? s.stops[(i - 1 + n) % n] : null, s.loop || i < n - 1 ? s.stops[(i + 1) % n] : null].filter(Boolean);
    const q = near.map((b) => leaves(id, b, sideOf(id, b), RAIL_OUT)), long = (spot(id).r + RAIL_OUT * Math.SQRT2) * Math.SQRT2;
    let from = q[0], to;
    if (q.length > 1) {
      // Round the island the short way, but not past its south corner, where the crew stands, unless
      // the way round the back is very long.
      const ways = [((q[1] - from) % 4 + 4) % 4, ((q[1] - from) % 4 + 4) % 4 - 4];
      const cost = (w) => { const past = [2, 6, -2].some((k) => (k - from) * Math.sign(w) > 0 && (k - from) * Math.sign(w) < Math.abs(w)); return Math.abs(w) * long + (past ? 28 : 0); };
      to = from + (cost(ways[0]) <= cost(ways[1]) ? ways[0] : ways[1]);
    } else { // the end of a line: a short piece of rim towards the back
      const back = Math.abs(from - 4) < Math.abs(from) ? 4 : 0;
      to = from + Math.sign(back - from) * 11 / long;
    }
    // The stop keeps clear of the corners and of the bridges.
    const run = rimRun(id, from, to), lands = LANDINGS.get(id), near4 = (a, b) => { const d = Math.abs(a - b) % 4; return Math.min(d, 4 - d) * long; };
    let best = null;
    for (let k = 1; k < 40; k++) {
      const at = lerp(from, to, k / 40), front = ((at % 4) + 4) % 4;
      const score = Math.min(7, ...run.map((e) => Math.abs(e - at) * long)) * 1.5 + Math.min(5, ...lands.map((e) => near4(e, at))) - (front > 1.5 && front < 2.5 ? 6 : 0);
      if (!best || score > best.score) best = { score, at };
    }
    STOPS.set(s.id + '|' + id, { gate: Object.fromEntries(near.map((b, k) => [b, k ? to : from])), stop: best.at, end: q.length > 1 ? null : to });
  });
}
const railPoint = (line, id, q) => { const [x, z] = rim(id, q, RAIL_OUT); return [x, spot(id).y + RAIL_UP[line], z]; };
// The lift hangs from a level cable on the other side of its bridge, from mast to mast.
function liftEnds(a, b) {
  const y = Math.max(spot(a).y, spot(b).y) + CABLE_UP - HANG, end = (i, j) => { const [x, z] = rim(i, leaves(i, j, -sideOf(i, j), -1.5), -1.5); return [x, y, z]; };
  return [end(a, b), end(b, a)];
}
// The way a train takes between two neighbouring stops, as points, or null when there is none.
export function trackOf(service, from, to) {
  const s = SERVICES.find((x) => x.id === service), i = s?.stops.indexOf(from) ?? -1, j = s?.stops.indexOf(to) ?? -1, n = s?.stops.length;
  if (i < 0 || j < 0 || !(Math.abs(i - j) === 1 || (s.loop && Math.abs(i - j) === n - 1))) return null;
  if (s.kind === 'lift') return liftEnds(from, to);
  const a = STOPS.get(service + '|' + from), b = STOPS.get(service + '|' + to);
  return [...rimRun(from, a.stop, a.gate[to]).map((q) => railPoint(service, from, q)), ...rimRun(to, b.gate[from], b.stop).map((q) => railPoint(service, to, q))];
}
// The place `d` metres along a way. Before its beginning and past its end it goes straight on, so the
// ends of a standing train lie on the track too.
function along(points, d) {
  for (let i = 1; ; i++) {
    const [a, b] = [points[i - 1], points[i]], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (d <= l || i === points.length - 1) { const t = l ? d / l : 0; return { x: lerp(a[0], b[0], t), y: lerp(a[1], b[1], Math.min(1, Math.max(0, t))), z: lerp(a[2], b[2], t), yaw: Math.atan2(b[0] - a[0], b[2] - a[2]) }; }
    d -= l;
  }
}
const lengthOf = (points) => points.slice(1).reduce((sum, b, i) => sum + Math.hypot(b[0] - points[i][0], b[2] - points[i][2]), 0);

// --- Things that stand everywhere -------------------------------------------------------------------
const FALL = -3.4; // where the stream of the Biome leaves its island: a u on the south-west side
const GROUND = 0.14; // the paving lies this high in the kerb; everything on an island stands on it
// A lamp post with a head that shines in its own colour, and the light it throws on the floor.
function lamp(P, u, v, m = WARM, tall = 3.2) {
  if (P.floor) P.drum(u, 0, v, tall, GROUND + 0.17, tall, { ...m, rgb: P.floor.rgb.map((c, i) => c * (0.46 + 0.36 * m.rgb[i])) }, 0.2);
  P.drum(u, 0, v, 0.6, 0.4, 0.6, IRON); P.box(u, 0.4, v, 0.2, tall - 0.4, 0.2, IRON);
  P.drum(u, tall, v, 0.62, 0.5, 0.62, m); P.cone(u, tall + 0.5, v, 0.95, 0.35, 0.95, IRON);
}
function fir(P, u, v, tall, m = LEAF_DARK, yaw = 0) {
  P.drum(u, 0, v, 0.4, tall * 0.3, 0.4, BARK);
  [[0.16, 0.5, 0.4], [0.4, 0.4, 0.36], [0.64, 0.28, 0.38]].forEach(([at, w, h], i) => P.cone(u, tall * at, v, tall * w, tall * h, tall * w, tone(m, 0.88 + i * 0.14), yaw + i * 0.6));
}
function tree(P, u, v, tall, m = LEAF, yaw = 0) {
  P.drum(u, 0, v, tall * 0.1, tall * 0.5, tall * 0.1, BARK);
  P.drum(u, tall * 0.34, v, tall * 0.5, tall * 0.2, tall * 0.5, tone(m, 0.8), yaw); P.drum(u, tall * 0.5, v, tall * 0.66, tall * 0.24, tall * 0.66, m, yaw + 0.5);
  P.cone(u, tall * 0.74, v, tall * 0.52, tall * 0.26, tall * 0.52, tone(m, 1.16), yaw);
}
function palm(P, u, v, tall, yaw = 0) {
  for (let i = 0; i < 3; i++) P.drum(u + i * 0.14, tall * i / 3, v, 0.5 - i * 0.08, tall / 3, 0.5 - i * 0.08, BARK, i);
  const top = P.at(u + 0.4, tall, v, yaw);
  for (let i = 0; i < 3; i++) { top.gable(0, 0.05 + i * 0.09, 0, 3.4, 0.3, 0.75, i % 2 ? LEAF_LIGHT : LEAF, i * Math.PI / 3); top.gable(0, -0.5 + i * 0.05, 0, 4.4, 0.22, 0.5, LEAF_DARK, i * Math.PI / 3 + 0.5); }
  top.drum(0, -0.3, 0, 0.7, 0.4, 0.7, WOOD);
}
function bush(P, u, v, w, m = LEAF, yaw = 0) { P.drum(u, 0, v, w, w * 0.42, w, tone(m, 0.85), yaw); P.cone(u, w * 0.42, v, w * 0.84, w * 0.34, w * 0.84, m, yaw + 0.4); }
function planter(P, u, v, su, sv, m = LEAF, flower = null) {
  P.box(u, 0, v, su, 0.62, sv, STONE); P.box(u, 0.62, v, su - 0.3, 0.4, sv - 0.3, m);
  if (flower) for (let i = -1; i < 2; i++) P.box(u + (su > sv ? i * su * 0.28 : 0), 0.98, v + (su > sv ? 0 : i * sv * 0.28), 0.42, 0.26, 0.42, flower, 0.6);
}
function bench(P, u, v, yaw = 0) { const B = P.at(u, 0, v, yaw); B.box(0, 0.5, 0, 1.9, 0.16, 0.62, WOOD); B.box(-0.7, 0, 0, 0.2, 0.5, 0.5, IRON); B.box(0.7, 0, 0, 0.2, 0.5, 0.5, IRON); B.box(0, 0.8, -0.3, 1.9, 0.42, 0.14, WOOD); }
// A darker patch of ground on the side away from the sun: it stands a building on its island.
const shade = (P, u, v, su, sv, m) => P.box(u + 0.5, GROUND + 0.05, v - 0.7, su + 1.1, 0.06, sv + 1.1, tone(m, 0.6));

// Railing on the edge of an island, from one corner to the next, with a gap at every bridge.
function railing(P, S, gaps, m) {
  const inset = S - 0.32;
  for (let side = 0; side < 4; side++) {
    const Q = P.at(0, 0, 0, -side * Math.PI / 2); // side 0 is the north-east one: its edge is v = -S
    const open = gaps.filter((q) => q > side - 0.12 && q < side + 1.12 || q - 4 > side - 0.12 && q - 4 < side + 1.12 || q + 4 > side - 0.12 && q + 4 < side + 1.12).map((q) => { const f = q - side; return -S + 2 * S * (f > 2 ? f - 4 : f < -2 ? f + 4 : f); }).sort((a, b) => a - b);
    let from = -inset;
    for (const end of [...open, Infinity]) {
      const to = Math.min(inset, end - 1.75);
      if (to - from > 0.9) {
        const n = Math.max(1, Math.round((to - from) / 3.1));
        Q.box((from + to) / 2, 1.02, -inset, to - from, 0.16, 0.24, m); Q.box((from + to) / 2, 0, -inset, to - from, 0.42, 0.3, tone(m, 0.62));
        for (let i = 0; i <= n; i++) Q.box(lerp(from, to, i / n), 0, -inset, 0.24, 1.3, 0.26, tone(m, 0.85), 0.01);
      }
      from = end + 1.75;
    }
  }
}
// The rock an island floats on: slabs that lean, turn and narrow on the way down, crags on their
// sides, and long teeth hanging under them.
function rock(P, S, m, rand, full) {
  const LAYERS = [[1.94, 1.5], [1.78, 1.9], [1.56, 2.1], [1.3, 2.3], [1, 2.5], [0.7, 2.6], [0.4, 2.8]];
  let h = -0.9;
  LAYERS.forEach(([w, tall], i) => {
    const size = w * S, off = S * 0.035 * i, u = rand(-off, off), v = rand(-off, off), shade1 = tone(m, [1.02, 0.8, 0.94, 0.7, 0.84, 0.62, 0.72][i]);
    if (i < 3) P.box(u, h - tall, v, size, tall + 0.2, size, shade1, rand(-0.05, 0.05) * (i + 1));
    else P.drum(u, h - tall, v, size * 1.1, tall + 0.2, size * 1.1, shade1, rand(0, 0.8));
    const crags = i < 4 ? 4 : i < 6 ? 2 : 0;
    for (let k = 0; k < crags; k++) {
      const C = P.at(u, h, v, k * Math.PI / 2 + (i > 3 ? 0.7 : 0)), w1 = rand(0.2, 0.42) * size, at = rand(-0.3, 0.3) * size;
      C.box(at, -tall * rand(0.8, 1.25), size / 2 - 0.3, w1, tall * rand(0.7, 1), rand(0.9, 1.9), tone(shade1, rand(0.86, 1.22)), rand(-0.16, 0.16));
    }
    if (i > 0 && i < 6) for (let k = 0; k < 2; k++) { const t = rand(0, 6.28), r = size * 0.36; P.spike(u + Math.cos(t) * r, h - tall + 0.2, v + Math.sin(t) * r, rand(1.6, 3.4), rand(2.4, 5), tone(shade1, rand(0.8, 1.05)), rand(0, 1)); }
    h -= tall;
  });
  P.spike(rand(-0.6, 0.6), h + 0.4, rand(-0.6, 0.6), S * 0.34, 3.6, tone(m, 0.66), 0.4);
  if (full) for (let k = 0; k < 3; k++) { // pieces that broke off and never fell
    const t = rand(0, 6.28), r = S * rand(1.15, 1.45), y = rand(-13, -6), w = rand(1, 2.2);
    P.drum(Math.cos(t) * r, y, Math.sin(t) * r, w, w * 0.5, w, tone(m, 1.1), t); P.spike(Math.cos(t) * r, y + 0.06, Math.sin(t) * r, w * 0.95, w * 1.2, tone(m, 0.8), t);
  }
}
// One island: kerb with its strip of light, promenade, paving in the district's ground colour.
function island(P, d, rand, full) {
  const S = half(d.id), ground = paint(d.ground), accent = glow(d.color, 0.95), walk = blend(ground, STONE, 0.5), I = S - 1.7;
  P.box(0, -0.42, 0, S * 2, 0.42, S * 2, blend(walk, WHITE, 0.12));
  P.box(0, -0.66, 0, S * 2 + 0.16, 0.24, S * 2 + 0.16, accent);
  P.box(0, -1.1, 0, S * 2 - 0.2, 0.44, S * 2 - 0.2, blend(ground, DARK, 0.6));
  P.box(0, 0, 0, I * 2 + 0.23, 0.1, I * 2 + 0.23, blend(ground, DARK, 0.35));
  P.box(0, 0, 0, I * 2, GROUND, I * 2, ground);
  rock(P, S, blend(paint('#6b5b8c'), ground, 0.3), rand, full);
  railing(P, S, d.id === 'botanical' ? [...LANDINGS.get(d.id), 2 + (S - FALL) / (2 * S)] : LANDINGS.get(d.id), blend(paint(d.color), STONE, 0.6));
  return { S, I, ground, walk, accent };
}
// Paving stones: every other field of a grid, a little lighter than the ground.
function paving(P, u0, v0, nu, nv, size, m) { for (let i = 0; i < nu; i++) for (let k = i % 2; k < nv; k += 2) P.box(u0 + (i + 0.5) * size, 0, v0 + (k + 0.5) * size, size - 0.14, GROUND + 0.04, size - 0.14, m); }

// --- The twelve landmarks ---------------------------------------------------------------------------
// Each draws one district with a pen that stands in the middle of its island: buildings at the back,
// low things in front, and nothing in the south corner, where the crew stands.
// k: { S half the island's side, I half the paving's side, ground, accent, rand, full }.
const Q = Math.PI / 2, FRONT = Math.PI / 4; // a quarter turn; and the turn that faces the south corner

// The Nexus: a glass rotunda on round steps, four pillars, and over them the cube, which turns in buildLive.
const CUBE = { u: -1.2, v: -1.2, h: 12.6, size: 2.9 };
const NEXUS = { step: paint('#6d64ab'), floor: paint('#9a90d6'), frame: paint('#ddd6fa'), glass: glow('#5fc4ee', 0.62), dome: paint('#86c3ee'), domeLight: paint('#b4e2fb'), pillar: paint('#a79fe0'), inlay: paint('#6a61a6') };
function nexus(P, k) {
  const { frame, glass, dome, domeLight, step, floor, pillar, inlay } = NEXUS, C = P.at(CUBE.u, 0, CUBE.v);
  // Paths from the rotunda to the four sides, and a ring walk around it.
  for (let i = 0; i < 4; i++) { const W = C.at(0, 0, 0, i * Q); W.box(0, 0, 8.6, 3.4, GROUND + 0.05, 7.6, inlay); for (const t of [-1.85, 1.85]) W.box(t, 0, 8.6, 0.18, GROUND + 0.15, 7.6, k.accent); }
  C.drum(0, 0, 0, 19, GROUND + 0.09, 19, inlay, Q / 4);
  C.drum(0, 0, 0, 15.4, 0.6, 15.4, step, Q / 4); C.drum(0, 0, 0, 14, 1, 14, tone(step, 1.18), Q / 4); C.drum(0, 0, 0, 13, 1.1, 13, CYAN, Q / 4); C.drum(0, 0, 0, 12.5, 1.22, 12.5, floor, Q / 4);
  for (let i = 0; i < 8; i++) { // walls of light between eight columns, a cornice, and the ribs of the dome
    const W = C.at(0, 0, 0, i * Q / 2), side = 4.2;
    W.box(0, 1.2, 5.05, side - 0.3, 3.6, 0.3, glass); W.box(0, 1.2, 5.3, 0.22, 3.6, 0.2, frame); W.box(0, 2.9, 5.3, side - 0.4, 0.2, 0.2, frame);
    W.box(0, 4.8, 5.15, side + 0.5, 0.75, 1.1, frame); W.box(0, 5.0, 5.66, side, 0.28, 0.2, CYAN);
    const R = C.at(0, 0, 0, i * Q / 2 + Q / 4);
    R.drum(0, 1.2, 5.55, 0.75, 3.8, 0.75, frame); R.box(0, 5.5, 5.3, 0.4, 0.5, 0.8, frame);
    [[4.35, 5.5, 1.6], [3.7, 6.7, 1.5], [2.7, 7.8, 1.3]].forEach(([at, h, tall]) => R.box(0, h, at, 0.32, tall, 1.2, frame));
  }
  [[9.6, 5.5, 1.25, dome], [8.3, 6.7, 1.1, domeLight], [6.4, 7.75, 0.9, dome], [4, 8.6, 0.6, domeLight]].forEach(([w, h, tall, m]) => C.drum(0, h, 0, w, tall, w, m, Q / 4));
  C.drum(0, 9.2, 0, 2.6, 0.5, 2.6, frame, Q / 4); C.drum(0, 9.7, 0, 1.9, 0.35, 1.9, CYAN); C.spike(0, 11.1, 0, 0.9, 1, CYAN);
  for (let i = 0; i < 4; i++) { // the four pillars, each with a crystal
    const W = C.at(0, 0, 0, i * Q).at(0, 0, 11.6);
    W.box(0, 0, 0, 2.5, 0.7, 2.5, step); W.box(0, 0.7, 0, 1.9, 0.4, 1.9, frame); W.box(0, 1.1, 0, 1.25, 7.2, 1.25, pillar); W.box(0, 2, 0, 1.4, 0.3, 1.4, CYAN); W.box(0, 6.6, 0, 1.4, 0.3, 1.4, CYAN);
    W.box(0, 8.3, 0, 1.9, 0.5, 1.9, frame); W.spike(0, 10, 0, 1.2, 1.1, CYAN); W.cone(0, 10, 0, 1.2, 1.5, 1.2, CYAN);
  }
  // Gardens in the three far corners.
  for (const [u, v] of [[-10, -10], [9.6, -9.6], [-9.6, 9.6]]) {
    const G = P.at(u, 0, v); G.box(0, 0, 0, 4.4, 0.5, 4.4, STONE); G.box(0, 0.5, 0, 3.9, 0.12, 3.9, LEAF_DARK);
    tree(G, -0.8, -0.8, 4.6, LEAF, 0.3); tree(G, 1, 0.6, 3.4, LEAF_LIGHT, 1); bush(G.at(0, 0.5, 0), -0.9, 1.1, 1.3, LEAF); bush(G.at(0, 0.5, 0), 1.1, -1.1, 1, LEAF_LIGHT);
  }
  for (const [u, v] of [[-10.6, -4.2], [-10.6, 3.6], [-4.2, -10.6], [3.6, -10.6], [10.8, -5.2], [-5.2, 10.8], [4.2, 10.6], [10.6, 4.2]]) lamp(P, u, v, WARM, 3.4);
  for (const [u, v, a] of [[-10.7, -0.2, Q], [-0.2, -10.7, 0], [10.7, -1.4, -Q], [-1.4, 10.7, 2 * Q]]) bench(P, u, v, a);
  planter(P, 7.6, 10.8, 3.4, 1, LEAF_LIGHT, PINK); planter(P, 10.8, 7.6, 1, 3.4, LEAF_LIGHT, PINK);
}

// Infinite Mall: a long arcade under a glass roof with a dome in its middle, a fountain and palms.
const MALL = { wall: paint('#d6cdf0'), trim: paint('#f4effd'), roof: paint('#63d2c8'), roofLight: paint('#9aeee2'), bar: paint('#eafffb'), tile: paint('#a79dce'), sea: glow('#3e8fd0', 0.8), fish: paint('#d6f3ff'), basin: paint('#e2daf6') };
function mall(P, k) {
  const { wall, trim, roof, roofLight, bar, tile, sea, fish, basin } = MALL;
  paving(P, -7.2, -0.9, 6, 3, 2.4, tile);
  shade(P, 0, -4.4, 14, 5.4, k.ground);
  P.box(0, 0, -4.4, 14.5, 0.5, 6, tone(wall, 0.7)); P.box(0, 0.5, -4.4, 14, 3.9, 5.4, wall);
  P.box(0, 4.3, -4.4, 14.6, 0.5, 6, trim); P.box(0, 4.42, -4.4, 14.75, 0.2, 6.15, k.accent);
  // The roof is glass between white bars; the dome stands in its middle.
  P.gable(0, 4.8, -4.4, 14, 2.5, 5.2, roof);
  for (let i = -3; i <= 3; i++) if (i) P.gable(i * 2.25, 4.8, -4.4, 0.24, 2.68, 5.55, bar);
  P.box(0, 7.2, -4.4, 14.1, 0.24, 0.4, bar);
  P.drum(0, 4.8, -4.4, 5, 2.1, 5, trim); P.drum(0, 5.9, -4.4, 5.14, 0.6, 5.14, k.accent); P.drum(0, 6.9, -4.4, 5.3, 0.3, 5.3, bar);
  P.drum(0, 7.2, -4.4, 4.7, 0.9, 4.7, roofLight); P.drum(0, 8.1, -4.4, 3.8, 0.8, 3.8, roof); P.cone(0, 8.9, -4.4, 2.9, 0.9, 2.9, roofLight); P.box(0, 9.5, -4.4, 0.24, 1.5, 0.24, bar); P.box(0, 10.6, -4.02, 0.12, 0.7, 0.9, glow('#ff7fc8'));
  // Shop fronts along the plaza: windows of different light, each under its own awning.
  [['#ffd79a', '#ff8fb8'], ['#a8f0ff', '#5fd0c4'], null, ['#ffc3ee', '#ffb86b'], ['#ffe9b0', '#8f9dff']].forEach((shop, i) => {
    const u = (i - 2) * 2.8;
    P.box(u - 1.4, 0.5, -1.62, 0.36, 3.8, 0.4, trim);
    if (!shop) { P.box(u, 0.5, -1.66, 2, 3.2, 0.16, CREAM); P.box(u, 0.5, -1.55, 0.14, 3.27, 0.12, wall); P.box(u, 3.75, -1.5, 2.3, 0.3, 0.6, trim); return; }
    P.box(u, 0.95, -1.66, 2.1, 1.8, 0.16, glow(shop[0], 0.85)); P.gable(u, 2.95, -1.7, 2.5, 0.75, 1.9, paint(shop[1])); P.box(u, 2.86, -1.05, 2.5, 0.16, 0.7, trim);
  });
  P.box(7, 0.5, -1.62, 0.36, 3.8, 0.4, trim);
  for (let i = 0; i < 2; i++) { P.box(7.02, 1, -5.6 + i * 2.5, 0.14, 2.4, 1.7, glow('#ffd79a', 0.8)); P.box(-7.02, 1, -5.6 + i * 2.5, 0.14, 2.4, 1.7, glow('#ffd79a', 0.8)); }
  // The dolphin billboard of the world design, on two posts at the east corner.
  const B = P.at(6, 0, 0.6, FRONT);
  B.box(-1.5, 0, 0, 0.26, 3.4, 0.26, IRON); B.box(1.5, 0, 0, 0.26, 3.4, 0.26, IRON); B.box(0, 3, 0, 4.4, 2.7, 0.3, trim); B.box(0, 3.2, 0.12, 4, 2.3, 0.2, sea); B.box(0, 3.26, 0.2, 3.9, 0.5, 0.16, glow('#7fe9ff', 0.8));
  B.box(-0.15, 4.35, 0.26, 1.5, 0.5, 0.14, fish); B.box(0.8, 4.2, 0.26, 0.6, 0.4, 0.14, fish); B.box(1.2, 4.06, 0.26, 0.4, 0.22, 0.13, fish); B.box(-1, 4.16, 0.26, 0.5, 0.36, 0.13, fish); B.box(-1.36, 3.9, 0.26, 0.4, 0.3, 0.13, fish); B.box(-0.1, 4.85, 0.26, 0.4, 0.3, 0.12, fish);
  // The fountain: two bowls and falling water.
  const F = P.at(-1, 0, 3.4);
  F.drum(0, 0, 0, 6.4, 0.24, 6.4, tone(basin, 0.75)); F.drum(0, 0, 0, 5.4, 0.8, 5.4, basin); F.drum(0, 0, 0, 4.7, 0.88, 4.7, water('#4fb4dc'));
  F.drum(0, 0.6, 0, 0.9, 1.7, 0.9, basin); F.spike(0, 2.55, 0, 2.7, 0.8, basin); F.drum(0, 2.45, 0, 2.2, 0.18, 2.2, water('#7fd4ee')); F.cone(0, 2.6, 0, 0.7, 2.1, 0.7, glow('#c8f4ff', 0.8));
  for (let i = 0; i < 6; i++) { const J = F.at(0, 0, 0, i * Math.PI / 3); J.box(0, 0.86, 1.3, 0.2, 1.7, 0.2, glow('#bdeeff', 0.7)); J.cone(0, 0.86, 1.3, 0.8, 0.3, 0.8, glow('#e8fbff', 0.7)); }
  palm(P, -6.6, 1.4, 4.4, 0.3); palm(P, -5.4, 6.6, 3.8, 1.2); palm(P, 6.3, -1.0, 3.6, 0.8);
  planter(P, -6.8, 4, 0.9, 2.6, LEAF, glow('#ff9fd0')); planter(P, 1.9, 0.2, 2.8, 0.8, LEAF_LIGHT, glow('#ffd27a')); planter(P, -3.2, 0.2, 2.8, 0.8, LEAF_LIGHT, glow('#ff9fd0'));
  bench(P, -4.7, 3.4, Q); bench(P, -1, 7, 2 * Q); lamp(P, 3.2, 1.4); lamp(P, -2.8, 6.9);
}

// Engineering: towers that step down to the plaza, their windows lit, and the sign over the lowest one.
const ENGINEERING = { tall: panes('#5f82cc', 0.62, 1), mid: panes('#4d6bb4', 0.55, 2), low: panes('#6f8dd0', 0.7, 3), edge: paint('#a9c2f2'), roof: paint('#36456f'), unit: paint('#8b9cc4'), solar: paint('#27407e'), board: paint('#141a36'), frame: glow('#6fb0ff'), text: glow('#a9d8ff'), tile: paint('#47557f'), copper: glow('#6fb0ff', 0.55) };
function engineering(P, k) {
  const { edge, roof, unit, solar, board, frame, text, tile, copper } = ENGINEERING;
  paving(P, -6.4, -6.4, 6, 6, 2.13, tile);
  // A tower: base, windows, corner piers, a parapet and a lit line under it.
  const tower = (u, v, m, tall, base = 0) => {
    const T = P.at(u, base, v);
    if (!base) { shade(P, u, v, 6, 6, k.ground); T.box(0, 0, 0, 6.6, 0.6, 6.6, roof); }
    T.box(0, 0, 0, 6, tall, 6, m);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) T.box(a * 2.95, 0, b * 2.95, 0.42, tall + 0.2, 0.42, edge);
    T.box(0, tall, 0, 6.36, 0.62, 6.36, edge); T.box(0, tall + 0.2, 0, 5.7, 0.5, 5.7, roof); T.box(0, tall - 0.3, 0, 6.24, 0.2, 6.24, frame);
    return P.at(u, base + tall + 0.7, v);
  };
  const A = tower(-3.5, -3.5, ENGINEERING.tall, 12), B = tower(3.5, -3.5, ENGINEERING.mid, 8), C = tower(-3.5, 3.3, ENGINEERING.low, 4);
  P.box(-0.35, 0.5, -3.4, 1.5, 11.6, 1.7, copper); for (let i = 0; i < 5; i++) P.box(-0.35, 2.4 + i * 2, -3.4, 1.66, 0.2, 1.86, edge); // the glass lift between the towers
  A.box(0.6, 0, 0.4, 3, 1.5, 3, unit); A.box(0.6, 1.5, 0.4, 3.3, 0.22, 3.3, edge); A.box(0.6, 1.7, 0.4, 0.26, 2.4, 0.26, edge); A.box(0.6, 2.7, 0.4, 1.3, 0.14, 0.14, edge, 0.5); A.box(0.6, 4.1, 0.4, 0.5, 0.42, 0.5, RED);
  A.box(-1.8, 0, -1.6, 1.2, 0.9, 1.2, unit); A.drum(-1.8, 0.9, -1.6, 0.9, 0.12, 0.9, DARK); A.spike(-1.7, 1.5, 1.7, 1.5, 0.6, edge); A.box(-1.7, 0, 1.7, 0.2, 1, 0.2, edge);
  for (let i = 0; i < 3; i++) { B.gable(-1.6 + i * 1.7, 0, -1, 1.5, 0.7, 2.6, solar); B.box(-1.6 + i * 1.7, 0.66, -1, 1.5, 0.1, 0.12, edge); } // solar roof
  B.box(1.4, 0, 1.6, 1.7, 1, 1.5, unit); B.drum(1.4, 1, 1.6, 1, 0.14, 1, DARK); B.box(-1.5, 0, 1.7, 2.2, 0.3, 1.4, LEAF_DARK);
  // "</>" in tubes of light, turned to the front.
  const N = C.at(-0.2, 0, 0.3, FRONT);
  for (const u of [-2.6, 0, 2.6]) N.box(u, 0, -0.3, 0.24, 1.1, 0.24, IRON);
  N.box(0, 0.9, 0, 7.4, 3.5, 0.3, frame); N.box(0, 1.08, 0.08, 7.04, 3.14, 0.34, board);
  const stroke = (u, h, run, rise, yaw, deep = 0.5) => slope(N.at(u, h, 0.36, yaw), run, rise, 0.24, deep, text);
  stroke(-2.9, 2.55, 1.5, 1.15, Q); stroke(-1.4, 1.4, 1.5, 1.25, -Q, 0.5); stroke(-0.95, 1.35, 1.5, 2.45, Q, 0.8); stroke(2.9, 2.55, 1.5, 1.15, -Q); stroke(1.4, 1.4, 1.5, 1.25, Q, 0.5);
  // Server racks, benches and a drone pad on the plaza.
  for (let i = 0; i < 3; i++) { P.box(5.9, 0, 0.6 + i * 1.0, 1.1, 2.3, 0.85, board); P.box(5.32, 0.5, 0.6 + i * 1.0, 0.08, 0.16, 0.6, GREEN); P.box(5.32, 1.1, 0.6 + i * 1.0, 0.08, 0.16, 0.6, GREEN); P.box(5.32, 1.7, 0.6 + i * 1.0, 0.08, 0.16, 0.6, CYAN); }
  P.drum(1.5, 0, 1.7, 2.8, GROUND + 0.23, 2.8, roof); P.drum(1.5, 0, 1.7, 2.3, GROUND + 0.29, 2.3, frame); P.drum(1.5, 0, 1.7, 1.9, GROUND + 0.35, 1.9, roof);
  bench(P, 0.7, 5.8, 2 * Q); planter(P, 1.9, -0.05, 2.6, 0.7, LEAF, null); fir(P, -6.0, 6.1, 0.01 + 2.6); lamp(P, 0.4, 3.9, glow('#a9d8ff')); lamp(P, 3.6, 0.6, glow('#a9d8ff'));
}

// The Archive: a columned hall on steps, stacks of giant volumes behind it and the luminous book before it.
const ARCHIVE = { step: paint('#8d83b3'), wall: paint('#7f75a8'), column: paint('#efe8ff'), frieze: paint('#cfc4ee'), roof: paint('#6f6699'), ridge: paint('#9a8fc6'), door: glow('#ffcf8a', 0.8), page: glow('#fff2cf', 0.95), ink: paint('#a5875a'), cover: paint('#7a4fc0'), gold: glow('#ffe3a1'), crystal: glow('#9ff0ff'), tile: paint('#6a6194') };
function archive(P, k) {
  const { step, wall, column, frieze, roof, ridge, door, page, ink, cover, gold, crystal, tile } = ARCHIVE, H = P.at(-0.9, 0, -2.5);
  paving(P, -6.4, 2.1, 6, 2, 2.13, tile);
  shade(P, -0.9, -2.5, 12, 8, k.ground);
  H.box(0, 0, 0, 12.2, 0.45, 8.24, tone(step, 0.8)); H.box(0, 0, 0, 11.5, 0.9, 7.7, tone(step, 0.95)); H.box(0, 0, 0, 10.8, 1.35, 7, step);
  H.box(0, 1.35, 0, 8.4, 4.6, 4.7, wall);
  for (let i = 0; i < 6; i++) for (const v of [-3, 3]) post(H, -4.9 + i * 1.96, v);
  for (const v of [-1, 1]) for (const u of [-4.9, 4.9]) post(H, u, v);
  function post(T, u, v) { T.box(u, 1.35, v, 0.95, 0.3, 0.95, frieze); T.drum(u, 1.65, v, 0.72, 4, 0.72, column); T.box(u, 5.65, v, 0.98, 0.36, 0.98, frieze); }
  H.box(0, 6, 0, 11, 0.75, 7.2, frieze); H.box(0, 6.25, 0, 11.12, 0.2, 7.32, k.accent); H.box(0, 6.75, 0, 11.5, 0.3, 7.7, column);
  H.gable(0, 7.05, 0, 10.7, 2.5, 7, roof); H.gable(-5.4, 7.05, 0, 0.4, 2.75, 7.7, column); H.gable(5.4, 7.05, 0, 0.4, 2.75, 7.7, column); H.box(0, 9.4, 0, 11, 0.3, 0.6, ridge);
  for (let i = -2; i <= 2; i++) H.gable(i * 1.9, 7.05, 0, 0.2, 2.62, 7.3, ridge);
  H.drum(5.65, 7.6, 0, 0.16, 1, 1, gold); for (const u of [-5.4, 5.4]) { H.cone(u, 9.75, 0, 0.8, 1.3, 0.8, crystal); H.spike(u, 9.8, 0, 0.8, 0.5, crystal); }
  H.box(0, 1.35, 2.42, 2.4, 3.6, 0.2, door); H.box(0, 1.35, 2.54, 0.16, 3.67, 0.1, wall); for (const u of [-3, 3]) H.box(u, 2.4, 2.42, 1.1, 2.2, 0.2, door);
  H.box(4.27, 1.35, 0, 0.2, 3.4, 2, door);
  // Volumes as tall as a person, stacked between the hall and the edge.
  const spines = ['#8f5a7a', '#4f7a9a', '#b98a4a', '#6a8f6a', '#7a5fb0', '#a5604f'];
  for (const [u, v, n] of [[6, -5.7, 6], [6.1, -3.2, 4], [6, -0.8, 3]]) for (let i = 0; i < n; i++) { const a = k.rand(-0.3, 0.3), w = k.rand(1.3, 1.65), B = P.at(u, i * 0.62, v, a); B.box(0, 0, 0, w + 0.14, 0.56, w * 1.3 + 0.14, paint(spines[(i + n) % 6])); B.box(0.12, 0.1, 0, w, 0.36, w * 1.3 + 0.2, column); }
  // The book stands open on its lectern and shines; its pages face the south corner.
  const L = P.at(-3.6, 0, 4.7, FRONT);
  L.drum(0, 0, 0, 3.8, 0.4, 3.8, step); L.drum(0, 0, 0, 3.1, 0.75, 3.1, frieze); L.drum(0, 0.4, 0, 2.6, 0.46, 2.6, gold); L.drum(0, 0.7, 0, 0.9, 1, 0.9, column); L.box(0, 1.6, 0, 2.6, 0.24, 1, frieze);
  for (const s of [-1, 1]) {
    const G = L.at(s * 1.12, 1.84, 0.36, s * -0.42);
    G.box(s * 0.06, 0, -0.16, 2.5, 3, 0.16, cover); G.box(0, 0.14, 0, 2.2, 2.7, 0.24, page);
    for (let i = 0; i < 4; i++) G.box(i === 3 ? -0.3 * s : 0, 0.6 + i * 0.5, 0.13, i === 3 ? 1 : 1.6, 0.13, 0.08, ink);
  }
  L.box(0, 1.84, -0.12, 0.3, 3.1, 0.3, cover); L.box(0.4, 1.1, 0.95, 0.24, 1.7, 0.1, glow('#ff7f9a', 0.7));
  for (const [u, h, v] of [[-1.2, 5.6, 0.2], [0.5, 6.3, 0.1], [1.5, 5.4, 0.3]]) { L.cone(u, h, v, 0.4, 0.45, 0.4, gold); L.spike(u, h + 0.02, v, 0.4, 0.45, gold); }
  lamp(P, 1, 3.2, WARM); lamp(P, -6.2, 2.7, WARM); bench(P, 0.9, 6, 2 * Q); planter(P, 4.8, 2.6, 0.8, 0.8, LEAF, null); fir(P, -6.1, 6.2, 3); fir(P, 6, 1.4, 3, LEAF_DARK, 1);
}

// The Observatory: a round house whose dome is open along a slit, with the telescope looking out of it.
const OBSERVATORY = { wall: paint('#8895c4'), band: paint('#c3cdf0'), dome: paint('#e6ecfa'), slit: paint('#2a2f55'), inside: glow('#ffb86b', 0.62), pane: glow('#8fb0ff', 0.55), tube: paint('#6d78ad'), ring: paint('#dfe6fb'), lens: glow('#bfe8ff'), star: glow('#dfeaff'), sky: paint('#20284f'), line: glow('#7f95e0', 0.55) };
function observatory(P, k) {
  const { wall, band, dome, slit, inside, pane, tube, ring, lens, star, sky, line } = OBSERVATORY, H = P.at(-1.7, 0, -1.7, FRONT);
  shade(P, -1.7, -1.7, 9.6, 9.6, k.ground);
  const round = (y, w, tall, m) => H.drum(0, y, 0, w, tall, w, m, Q / 4); // turned so that a side, not an edge, looks out of each window
  round(0, 11.6, 0.5, tone(wall, 0.7)); round(0, 10.4, 3.6, wall); round(3.1, 10.6, 0.22, k.accent); round(3.6, 11.2, 0.5, band);
  for (let i = 0; i < 8; i++) { const W = H.at(0, 0, 0, i * Q / 2); W.box(0, 1.1, 4.8, 2, 1.6, 0.2, i % 3 ? pane : inside); W.box(0, 0.9, 4.86, 2.5, 0.22, 0.3, band); H.at(0, 0, 0, (i + 0.5) * Q / 2).box(0, 0.5, 5.12, 0.36, 3.1, 0.3, band); }
  // The dome is a ball of nine rings. A slit runs up it on the side of the telescope: a warm gap
  // between two rails, wider than the tube.
  const D = H.at(0, 0, 0, Q / 2), R = 5.15, RINGS = 9, foot = 4.1, ball = (i) => Math.sin(i / RINGS * Q) * R; // D looks out of one side of the house
  for (let i = 0; i < RINGS; i++) {
    const w = 2 * R * Math.cos((i + 0.35) / RINGS * Q), y = foot + ball(i), tall = ball(i + 1) - ball(i), r = w / 2 * Math.cos(Q / 4);
    round(y, w, tall, dome);
    if (i < 8) { D.box(0, y, r / 2 + 0.1, 2.3, tall + 0.02, r, inside); for (const t of [-1, 1]) D.box(t * 1.3, y, r / 2 + 0.24, 0.34, tall + 0.1, r, band); }
  }
  round(foot + R, 1.6, 0.24, band);
  // The telescope is one slanting tube with thicker lengths round it. A length is `n` steps long and
  // `w` thick, begins `up` metres above the foot of the tube, and has the tube's own axis.
  const STEEP = 1.1, length = (up, n, w, wide, m) => slope(D.at(0, 5 + up, 1.9 + up / STEEP - w), (n + 2) * w, n * STEEP * w, wide, 2 * STEEP * w, m);
  length(0, 8, 0.82, 1.35, tube); length(1.9, 1, 1.05, 1.8, ring); length(4.6, 2, 1.14, 1.95, ring); length(4.9, 1, 1.24, 2.1, slit);
  D.box(0, 5 + 4.6 + 2 * STEEP * 1.14, 1.9 + 4.6 / STEEP + 2 * 1.14, 1.5, 0.1, 1.7, lens);
  slope(D.at(0.95, 8.1, 3.5), 3.2, 2.6, 0.5, 0.9, slit); // the finder on its side
  // The control room, a dish, and a chart of stars laid in the floor.
  P.box(4.9, 0, -5, 4.2, 0.4, 4.2, tone(wall, 0.7)); P.box(4.9, 0, -5, 3.7, 3, 3.7, wall); P.box(4.9, 3, -5, 4.1, 0.4, 4.1, band); P.box(4.9, 1.3, -3.1, 2.6, 1.1, 0.14, WARM); P.box(6.8, 1.3, -5, 0.14, 1.1, 2.6, WARM); P.box(4.2, 3.4, -5.5, 1.2, 0.7, 1.2, tube);
  P.box(5.8, 3.4, -4.4, 0.2, 1.7, 0.2, IRON); P.box(5.8, 5.1, -4.4, 0.36, 0.36, 0.36, RED);
  const A = P.at(-5.4, 0, 5.1); A.drum(0, 0, 0, 1.6, 0.4, 1.6, band); A.drum(0, 0.4, 0, 0.5, 1.7, 0.5, tube); A.spike(0, 3.1, 0, 3.7, 1.2, ring, 0.3); A.box(0, 2.6, 0, 0.16, 1.5, 0.16, tube); A.box(0, 4, 0, 0.4, 0.36, 0.4, lens);
  P.drum(1.4, 0, 5.2, 3.6, GROUND + 0.21, 3.6, sky); P.drum(5.5, 0, 1.7, 3.2, GROUND + 0.21, 3.2, sky);
  for (const [u, v, w] of [[0.5, 4.6, 0.34], [1.3, 5.4, 0.26], [2.2, 5.2, 0.34], [1.9, 6.2, 0.24], [4.8, 1.1, 0.34], [5.5, 1.8, 0.26], [6.4, 1.6, 0.3], [6, 2.6, 0.24]]) P.box(u, 0, v, w, GROUND + 0.31, w, star, 0.78);
  for (const [u, v, l, a] of [[0.9, 5, 1, -0.78], [1.75, 5.3, 0.8, 0.22], [5.15, 1.45, 0.9, -0.78], [5.95, 1.7, 0.8, 0.2]]) P.box(u, 0, v, l, GROUND + 0.27, 0.09, line, a);
  lamp(P, 3.6, 4.2, glow('#bcd0ff')); lamp(P, -2.4, 6.4, glow('#bcd0ff')); fir(P, -6.3, -6.3, 4); fir(P, -6.6, 1.8, 3.2, LEAF_DARK, 1); fir(P, 1.4, -6.6, 3.4, LEAF_DARK, 2); bench(P, 3.4, 6.4, 2 * Q);
}

// The Industrial District: a works with a saw-tooth roof, two banded chimneys, copper pipes and silos.
const INDUSTRIAL = { brick: paint('#8f6c5b'), dark: paint('#6b4f47'), roof: paint('#a9826b'), pane: glow('#ffcf8f', 0.7), stack: paint('#84706c'), red: paint('#d9534f'), pale: paint('#efd9c8'), silo: paint('#a4adb8'), cap: paint('#7a8593'), copper: paint('#cf7c42'), bright: paint('#efa463'), crate: paint('#c98a4a'), slat: paint('#8f5f34'), fire: glow('#ff8a3d', 0.95), belt: paint('#3a3236'), yellow: paint('#f0b93f'), tile: paint('#645650') };
function industrial(P, k) {
  const { brick, dark, roof, pane, stack, red, pale, silo, cap, copper, bright, crate, slat, fire, belt, yellow, tile } = INDUSTRIAL;
  paving(P, -7.2, 0.6, 6, 3, 2.4, tile);
  shade(P, -0.6, -2.6, 12.6, 6.4, k.ground);
  P.box(-0.6, 0, -2.6, 12.9, 0.6, 6.7, dark); P.box(-0.6, 0.6, -2.6, 12.4, 3.6, 6.2, brick); P.box(-0.6, 4.2, -2.6, 12.8, 0.4, 6.6, dark);
  for (let i = 0; i < 4; i++) { // the saw teeth: glass to the front, slate to the back
    const u = -5.25 + i * 3.1;
    P.gable(u, 4.6, -2.6, 6.1, 1.9, 2.7, roof, Q); P.gable(u, 4.6, 0.36, 0.3, 2.05, 3.0, pale, Q); P.gable(u, 4.6, 0.5, 0.2, 1.4, 2.0, pane, Q); P.gable(u, 4.6, -2.6, 0.3, 2.05, 3.0, pale, Q);
    P.box(u, 0.6, 0.62, 0.5, 3.6, 0.36, dark);
  }
  for (const [u, m] of [[-3.7, pane], [2.5, pane]]) { P.box(u, 1.9, 0.54, 2, 1.5, 0.14, m); P.box(u, 2.55, 0.62, 2.1, 0.14, 0.1, dark); P.box(u, 1.86, 0.62, 0.14, 1.58, 0.1, dark); }
  // The furnace door and the loading dock with its yellow edge.
  P.box(-0.6, 0.6, 0.56, 2.3, 2.7, 0.16, fire); P.box(-0.6, 3.2, 0.7, 2.9, 0.4, 0.5, dark); for (const u of [-1.9, 0.7]) P.box(u, 0.6, 0.7, 0.36, 2.7, 0.4, dark);
  for (let i = 0; i < 2; i++) { P.box(5.66, 1, -4.1 + i * 2.7, 0.14, 2.4, 1.9, i ? pane : fire); P.box(5.8, 3.45, -4.1 + i * 2.7, 0.9, 0.24, 2.3, yellow); }
  P.box(6.5, 0, -2.75, 1.5, 0.95, 5.4, dark); P.box(7.2, 0.8, -2.75, 0.2, 0.22, 5.5, yellow);
  for (const [u, v, tall] of [[-5.3, -6.7, 13.2], [-1.6, -6.7, 11]]) { // the chimneys, narrowing, with red and white bands
    P.box(u, 0, v, 2.8, 1.5, 2.2, dark);
    for (let i = 0; i < 4; i++) P.drum(u, 1.5 + (tall - 1.5) * i / 4, v, 2.1 - i * 0.24, (tall - 1.5) / 4, 2.1 - i * 0.24, i === 3 ? stack : tone(stack, 0.92 + i * 0.05), 0.2);
    P.drum(u, tall - 3.5, v, 1.72, 0.8, 1.72, red, 0.2); P.drum(u, tall - 2.0, v, 1.66, 0.6, 1.66, pale, 0.2); P.drum(u, tall - 0.9, v, 1.6, 0.8, 1.6, red, 0.2); P.drum(u, tall - 0.1, v, 1.8, 0.35, 1.8, dark, 0.2); P.drum(u, tall + 0.2, v, 1.1, 0.12, 1.1, fire, 0.2);
  }
  for (const u of [-3.45, 0.6, 3.6]) { P.box(u, 2.75, -5.74, 1.5, 1.1, 0.14, pane); P.box(u, 2.55, -5.8, 1.9, 0.2, 0.3, pale); }
  P.box(2.6, 0, -6.6, 3, 2.4, 1.8, brick); P.drum(4.9, 0, -6.7, 1.9, 3.6, 1.9, copper); P.cone(4.9, 3.6, -6.7, 1.9, 0.8, 1.9, bright); P.drum(4.9, 1.6, -6.7, 2.04, 0.3, 2.04, bright);
  for (const [u, v, tall] of [[-5.7, 5.9, 6.4], [-5.9, 2.7, 5]]) { // the silos, on legs of their own, with hoops
    P.drum(u, 0, v, 3.2, 0.5, 3.2, dark); P.drum(u, 0.5, v, 2.8, tall, 2.8, silo); for (let i = 1; i < 4; i++) P.drum(u, 0.3 + tall * i / 4, v, 2.92, 0.18, 2.92, cap);
    P.cone(u, tall + 0.5, v, 3.1, 1.2, 3.1, cap); P.drum(u, tall + 1.4, v, 0.6, 0.5, 0.6, pale); P.box(u + 1.05, 0.5, v + 1.05, 0.5, tall, 0.12, pale, FRONT);
  }
  // Copper pipes from the silos along the works and over the dock, with a flange at every joint.
  const pipe = (u, h, v, su, sh, sv) => P.box(u, h, v, su, sh, sv, copper);
  pipe(-5.7, 7.2, 4.3, 0.44, 0.44, 3.2); pipe(-3.5, 5.0, 3.1, 0.44, 0.44, 0.44); pipe(-4.6, 5.0, 2.7, 2.6, 0.44, 0.44); pipe(-3.5, 3.6, 1.7, 0.44, 0.44, 2.4); pipe(-3.5, 3.6, 2.7, 0.44, 1.84, 0.44);
  pipe(1.2, 3.62, 1.1, 9, 0.44, 0.44); pipe(5.6, 0, 1.1, 0.44, 4.06, 0.44); pipe(3.4, 0, 1.35, 0.36, 3.7, 0.36); for (const u of [-2.4, 0.4, 2.2, 4.4]) P.box(u, 3.5, 1.1, 0.24, 0.68, 0.68, bright); for (const [u, h] of [[5.6, 1], [5.6, 2.8], [3.4, 1.6]]) P.box(u, h, u > 5 ? 1.1 : 1.35, 0.66, 0.24, 0.66, bright);
  P.drum(3.4, 1.9, 1.66, 0.7, 0.2, 0.7, red);
  // Crates, and a belt that carries them to the dock.
  const box = (u, h, v, w, a) => { P.box(u, h, v, w, w, w, crate, a); P.box(u, h + w * 0.4, v, w + 0.08, w * 0.2, w + 0.08, slat, a); };
  P.box(-1.4, 0.5, 3.7, 5.6, 0.36, 1.3, belt); P.box(-1.4, 0.36, 3.7, 5.8, 0.24, 1.5, yellow); for (const u of [-3.8, -1.4, 1]) P.box(u, 0, 3.7, 0.3, 0.5, 1.3, dark); box(-2.9, 0.86, 3.7, 0.95, 0.1); box(-0.9, 0.86, 3.7, 0.95, -0.08); box(0.7, 0.86, 3.7, 0.95, 0.05);
  box(6.3, 0, 1.9 + 0.5, 1.4, 0.1); box(6.5, 1.4, 2.3, 1.1, 0.5); box(6.7, 0, 0.55, 1.1, -0.1); box(6.2, 0.95, -4.4, 1, 0.2); box(6.3, 0.95, -1.2, 0.9, -0.2);
  lamp(P, -2.6, 6.8, glow('#ffb070'), 3.6); lamp(P, 1.8, 5.2, glow('#ffb070'), 3.6);
}

// The Residential District: small houses with roofs of five colours around a green, a block of flats, a pool.
const HOMES = { wall: paint('#f0e4d8'), base: paint('#a08c94'), window: glow('#ffd98f', 0.85), door: paint('#7a4a3c'), flats: panes('#e2c7b4', 0.7, 4), trim: paint('#fbf3ea'), path: paint('#d9c9b8'), lawn: paint('#5f9a6c'), pool: water('#46b4e0'), edge: paint('#eef2fb'), fence: paint('#f3ece2'), towel: paint('#ff8fa8') };
function residential(P, k) {
  const { wall, base, window, door, flats, trim, path, lawn, pool, edge, fence, towel } = HOMES;
  P.box(0, 0, 0, 14.4, GROUND + 0.05, 14.4, lawn); P.floor = lawn;
  P.box(1.9, 0, 0, 1.5, GROUND + 0.11, 14.2, path); P.box(-3.3, 0, 1.6, 9.2, GROUND + 0.12, 1.3, path); P.box(-3.3, 0, -3.55, 9.2, GROUND + 0.12, 1.1, path);
  // A gabled house of w by d metres; its door looks along v. `side` turns it a quarter.
  const house = (u, v, w, d, tall, roof, side = 0) => {
    const H = P.at(u, 0, v, side), r = paint(roof);
    H.box(0, 0, 0, w + 0.3, 0.36, d + 0.3, base); H.box(0, 0.36, 0, w, tall, d, wall);
    H.gable(0, tall + 0.36, 0, w + 0.05, d * 0.56, d + 0.02, wall); H.gable(0, tall + 0.5, 0, w - 0.5, d * 0.6, d + 1, r);
    for (const s of [-1, 1]) H.gable(s * (w / 2 + 0.12), tall + 0.42, 0, 0.42, d * 0.63, d + 1.1, tone(r, 1.22));
    H.box(w * 0.26, tall + d * 0.3, -d * 0.2, 0.6, d * 0.42, 0.6, base); H.box(w * 0.26, tall + d * 0.72, -d * 0.2, 0.74, 0.16, 0.74, trim);
    H.box(-w * 0.24, 0.36, d / 2, 0.8, 1.6, 0.18, door); H.box(-w * 0.24, 2.0, d / 2 + 0.2, 1.2, 0.14, 0.6, r); H.box(w * 0.2, 1, d / 2, 1.3, 1, 0.16, window); H.box(w * 0.2, 0.86, d / 2 + 0.06, 1.6, 0.14, 0.3, trim);
    for (const s of [-1, 1]) { H.box(s * w / 2, 1, 0, 0.16, 1, 1.2, window); H.box(s * w / 2, tall + 0.75, 0, 0.3, 0.8, 0.7, window); }
  };
  house(-5.3, -5.4, 3.6, 3, 2.3, '#c9665a'); house(-1.3, -5.65, 3, 2.7, 2, '#5a86c9'); house(-5.5, -1.2, 3.2, 2.8, 2, '#5aa87a'); house(-1.2, -1.1, 3.3, 2.9, 2.2, '#b85a7a'); house(5.1, 0.1, 3.3, 2.9, 2.2, '#c98a5a', Q);
  // The block of flats, with balconies and a garden on its roof.
  P.box(4.8, 0, -4.9, 5.2, 0.5, 4.2, base); P.box(4.8, 0.5, -4.9, 4.6, 8, 3.6, flats); P.box(4.8, 8.5, -4.9, 5, 0.4, 4, trim); P.box(4.8, 8.6, -4.9, 4.5, 0.5, 3.5, lawn);
  for (let i = 0; i < 3; i++) { P.box(4.8, 2.6 + i * 2, -2.85, 4, 0.18, 0.8, trim); P.box(4.8, 2.7 + i * 2, -2.42, 3.9, 0.55, 0.12, i % 2 ? paint('#5a86c9') : paint('#c9665a')); }
  P.box(4.8, 0.5, -3, 1.3, 1.9, 0.2, CREAM); P.box(6, 8.9, -5.8, 1.2, 1.2, 1.2, base); bush(P.at(0, 9, 0), 3.6, -4.4, 1.1, LEAF_LIGHT); bush(P.at(0, 9, 0), 5, -5.6, 1.3, LEAF);
  // The pool, with a board, two loungers and a parasol.
  P.box(-4.2, 0, 4.9, 6.1, 0.36, 4.2, edge); P.box(-4.2, 0.12, 4.9, 5.2, 0.3, 3.2, pool); P.box(-4.2, 0.2, 4.9, 0.14, 0.26, 3.1, WHITE);
  P.box(-7, 0.3, 4.9, 1.7, 0.2, 0.7, trim); P.box(-7.3, 0.3, 4.4, 0.16, 1, 0.16, STEEL); P.box(-7.3, 0.3, 5.4, 0.16, 1, 0.16, STEEL);
  for (const u of [-3.4, -2]) { P.box(u, 0.3, 7.3, 0.8, 0.3, 1.6, trim); P.box(u, 0.6, 7.3, 0.7, 0.1, 1.5, towel); } P.box(-4.7, 0, 7.3, 0.16, 2.3, 0.16, WOOD); P.cone(-4.7, 2.2, 7.3, 2.2, 0.7, 2.2, towel);
  // Front gardens: a picket fence, trees, hedges.
  for (let i = 0; i < 5; i++) { P.box(-6.6 + i * 0.95, 0, 2.55, 0.5, 0.8, 0.14, fence); } P.box(-4.7, 0.36, 2.48, 4.6, 0.14, 0.1, fence);
  tree(P, -7.0, -3.4, 3.4, LEAF, 0); tree(P, 0.3, -3.6, 3.1, LEAF_LIGHT, 1); tree(P, 6.6, 3.2, 3.5, LEAF, 2); tree(P, 3.6, 3.1, 2.9, LEAF_LIGHT, 0.7); fir(P, -7, 1.9, 3.1, LEAF_DARK, 0.3); fir(P, 6.9, -1.9, 3.4, LEAF_DARK, 0.9);
  P.box(0.7, 0, 3, 0.7, 0.8, 1.7, LEAF_DARK); P.box(-0.5, 0, 4.4, 0.7, 0.8, 2.2, LEAF_DARK); lamp(P, 0.7, 0.9, WARM, 2.9); lamp(P, 3.1, -1.9, WARM, 2.9); lamp(P, 0.6, 6.2, WARM, 2.9);
}

// The Botanical Biome: glasshouses among trees, and a stream that leaves its pond over the edge.
const BOTANY = { base: paint('#e3efe6'), glass: glow('#8fe0b4', 0.5), glassLight: glow('#c2f5d6', 0.55), rib: paint('#f2fff6'), grass: paint('#57a064'), moss: paint('#3f7f55'), pond: water('#3fa6c8'), stone: paint('#9aa5a8'), fall: glow('#a9ecff', 0.6), foam: glow('#e6fbff', 0.75), cherry: paint('#f39ac4'), pad: paint('#7ccf74'), path: paint('#cbbd9c') };
function botanical(P, k) {
  const { base, glass, glassLight, rib, grass, moss, pond, stone, fall, foam, cherry, pad, path } = BOTANY, S = k.S;
  P.box(0, 0, 0, 14.5, GROUND + 0.05, 14.5, grass); P.floor = grass;
  for (const [u, v, w] of [[-5.4, -5.6, 3.6], [5.4, 4.2, 3.2], [-6, 1.2, 2.8], [6.2, -2.4, 2.6]]) P.drum(u, 0, v, w, GROUND + 0.08, w, moss, u);
  for (let i = 0; i < 8; i++) P.drum(1.9 + Math.sin(i * 0.9) * 0.5, 0, -1.1 + i * 1.05, 1.15, GROUND + 0.22 + (i % 2) * 0.05, 1.15, path, i); // stepping stones
  // The great glasshouse: a dome of eight panes a ring, with white ribs, palms of its own light inside.
  const D = P.at(-2.2, 0, -2.6); shade(P, -2.2, -2.6, 7.2, 7.2, grass);
  D.drum(0, 0, 0, 9, 0.6, 9, base); D.drum(0, 0.6, 0, 8.2, 2.5, 8.2, glass); D.drum(0, 3.1, 0, 8.6, 0.3, 8.6, rib);
  const RINGS = [[7.8, 1.5, glassLight], [6.9, 1.2, glass], [5.4, 1, glassLight], [3.5, 0.7, glass]]; let h = 3.4;
  for (const [w, tall, m] of RINGS) { D.drum(0, h, 0, w, tall, w, m); D.drum(0, h + tall - 0.16, 0, w + 0.12, 0.2, w + 0.12, rib); h += tall; }
  D.drum(0, h, 0, 1.7, 0.7, 1.7, rib); D.cone(0, h + 0.7, 0, 2, 0.8, 2, base);
  for (let i = 0; i < 8; i++) { const R = D.at(0, 0, 0, (i + 0.5) * Q / 2); R.box(0, 0.6, 4.02, 0.3, 2.6, 0.5, rib); [[3.86, 3.4, 1.5], [3.4, 4.9, 1.2], [2.62, 6.1, 1]].forEach(([at, y, tall]) => R.box(0, y, at, 0.24, tall, 0.5, rib)); }
  const G = D.at(0, 0, 0, Q / 2); G.box(0, 0.4, 4.3, 2.6, 2.6, 1.2, base); G.gable(0, 3, 4.3, 1.5, 1, 3, rib, Q); G.box(0, 0.5, 4.92, 1.6, 2, 0.12, CREAM); // its porch looks to the crew
  // The long glasshouse at the east side.
  const L = P.at(5, 0, -5.1); L.box(0, 0, 0, 5, 0.5, 3.6, base); L.box(0, 0.5, 0, 4.6, 2, 3.2, glassLight); L.gable(0, 2.5, 0, 4.6, 1.7, 3.3, glass);
  for (let i = -2; i <= 2; i++) { L.box(i * 1.13, 0.5, 0, 0.18, 2.05, 3.36, rib); L.gable(i * 1.13, 2.5, 0, 0.18, 1.84, 3.6, rib); } L.box(0, 4.15, 0, 4.8, 0.16, 0.3, rib); L.box(0, 2.42, 0, 4.76, 0.16, 3.44, rib);
  // The pond, its stones and lilies; the stream runs out under a little bridge and falls.
  const F = P.at(FALL, 0, 5);
  F.drum(0, 0, 0, 6, GROUND + 0.22, 4.6, stone); F.drum(0, 0, 0, 5.3, GROUND + 0.27, 3.9, pond, 0.01); F.box(0, 0, 2.3, 2.6, GROUND + 0.2, 3.4, stone); F.box(0, 0, 2.35, 1.9, GROUND + 0.27, S - 5 - 1.96 - 0.1 + 2.0, pond);
  for (const [u, v, w] of [[-2.7, -1, 1], [2.5, -1.2, 1.3], [-2.4, 1.5, 1.2], [2.7, 0.9, 0.9], [-1.5, 2.7, 0.8], [1.5, 2.8, 0.9]]) F.drum(u, 0, v, w, w * 0.62, w, tone(stone, 0.8 + w * 0.2), u * 3);
  for (const [u, v] of [[-1.3, -0.5], [1, 0.4], [0.2, -1.1]]) { F.drum(u, GROUND + 0.2, v, 0.8, 0.14, 0.8, pad, u); F.cone(u + 0.1, GROUND + 0.33, v, 0.36, 0.3, 0.36, PINK); }
  // The fall itself, clear of the rock, breaking up on its way down.
  const W = P.at(FALL, 0, S); W.box(0, -0.2, 0.18, 2, 0.52, 0.5, foam);
  for (const [u, w, y, tall, m, v] of [[-0.62, 0.62, -9.5, 9.6, fall, 0.36], [0.05, 0.7, -12.5, 12.6, foam, 0.42], [0.7, 0.54, -8.2, 8.3, fall, 0.36], [-0.3, 0.4, -14.8, 5.2, fall, 0.4], [0.5, 0.34, -13.2, 5, fall, 0.44], [-0.75, 0.24, -12.4, 2.4, foam, 0.42], [0.2, 0.3, -17, 2, foam, 0.42]]) W.box(u, y, v, w, tall, 0.3, m);
  // Trees, one of them in blossom, and flower beds.
  tree(P, 6.1, 1, 5, cherry, 0.4); tree(P, -6.6, -6.4, 4.6, LEAF, 0.2); tree(P, -7, -0.4, 3.8, LEAF_LIGHT, 1); tree(P, 2.1, -6.4, 4, LEAF, 2); fir(P, 6.8, -1.6, 4, LEAF_DARK, 1); fir(P, -6.9, 3, 3.2, LEAF_DARK, 0.4); bush(P, 4.9, 3.1, 1.5, LEAF_LIGHT); bush(P, 0.5, 6.7, 1.2, LEAF_LIGHT, 1); bush(P, 3.4, -2.4, 1.4, LEAF, 2);
  [['#ffd27a', 4.4, -0.9], ['#ff8fb8', 3.6, 0.9], ['#c9a0ff', 0.2, 2.6]].forEach(([c, u, v]) => { P.box(u, 0, v, 1.7, 0.42, 1, SOIL, 0.5); for (let i = -1; i < 2; i++) { P.box(u + i * 0.48, 0.42, v - i * 0.26, 0.36, 0.34, 0.6, paint(c), 0.5); } });
  lamp(P, 3.3, 2.6, WARM, 2.8); lamp(P, 0.6, 4.5, WARM, 2.8); bench(P, 6.6, 3.4, -Q);
}

// Midnight City: dark towers edged in neon and the cinema, its marquee lit, on a wet black street.
const MIDNIGHT = { tower: panes('#3a3370', 0.55, 5), block: panes('#33295c', 0.6, 6), wall: paint('#4a3578'), dark: paint('#1a1533'), trim: paint('#5d4a96'), screen: glow('#ffeec9', 0.95), rose: glow('#ff6fd8', 0.9), blue: glow('#5fe4ff', 0.9), violet: glow('#a98bff', 0.8), street: paint('#201a3c'), wet: glow('#6a3f8f', 0.35), carpet: paint('#b13468') };
function midnight(P, k) {
  const { tower, block, wall, dark, trim, screen, rose, blue, violet, street, wet, carpet } = MIDNIGHT;
  P.box(0, 0, 0, 12.4, GROUND + 0.06, 12.4, street); P.floor = tone(street, 1.6);
  for (let i = 0; i < 6; i++) P.box(-5 + i * 2, 0, 4.9 - (i % 3) * 0.5, 0.36, GROUND + 0.12, 2.4 - (i % 2), i % 2 ? wet : tone(wet, 1.4)); // neon on the wet street
  // The tall tower steps back twice; light runs up two of its corners.
  shade(P, -3.2, -3.3, 6, 6, street); P.box(-3.2, 0, -3.3, 6.3, 0.6, 6.3, dark); P.box(-3.2, 0, -3.3, 5.8, 8, 5.8, tower); P.box(-3.2, 8, -3.3, 6, 0.4, 6, dark); P.box(-3.2, 8.4, -3.3, 4.2, 4, 4.2, tower); P.box(-3.2, 12.4, -3.3, 4.5, 0.4, 4.5, dark); P.box(-3.2, 12.8, -3.3, 2.4, 1.3, 2.4, trim);
  P.box(-3.2, 14.1, -3.3, 0.24, 2.4, 0.24, IRON); P.box(-3.2, 16.5, -3.3, 0.5, 0.42, 0.5, RED);
  P.box(-0.26, 0.6, -0.36, 0.3, 7.4, 0.3, rose); P.box(-6.14, 0.6, -0.36, 0.3, 7.4, 0.3, blue); P.box(-0.26, 0.6, -6.24, 0.3, 7.4, 0.3, blue); P.box(-1.06, 8.4, -1.16, 0.28, 4, 0.28, blue); P.box(-3.2, 7.7, -3.3, 6.1, 0.22, 6.1, rose); P.box(-3.2, 12.1, -3.3, 4.44, 0.2, 4.44, blue);
  // The second tower with its upright sign.
  P.box(3.7, 0, -4, 4.8, 0.6, 4.52, dark); P.box(3.7, 0, -4, 4.4, 8, 4, block); P.box(3.7, 8, -4, 4.7, 0.4, 4.3, dark); P.box(3.7, 8.4, -4, 1.7, 1, 1.7, trim); P.drum(4.9, 8.4, -5.1, 1.1, 1.7, 1.1, trim); P.cone(4.9, 10.1, -5.1, 1.3, 0.5, 1.3, dark); P.box(3.7, 7.7, -4, 4.56, 0.2, 4.16, violet);
  P.box(2.3, 2.4, -1.76, 1.2, 5.4, 0.4, dark); P.box(2.3, 2.5, -1.62, 1.06, 5.2, 0.24, rose); P.box(2.3, 2.64, -1.54, 0.84, 4.92, 0.2, dark);
  [blue, screen, rose, blue].forEach((m, i) => { P.box(2.3, 3 + i * 1.15, -1.44, 0.56, 0.2, 0.12, m); P.box(2.3 + (i % 2 ? 0.18 : -0.18), 3.3 + i * 1.15, -1.44, 0.2, 0.5, 0.12, m); });
  P.box(4.4, 0.7, -1.94, 2.2, 1.7, 0.16, blue); P.box(4.4, 2.5, -1.7, 2.6, 0.2, 0.7, rose);
  // The cinema: a stepped front with a crown of light, a marquee with bulbs, doors, posters.
  const C = P.at(-2.7, 0, 2.3); C.box(0, 0, 0, 7.4, 0.4, 4.2, dark); C.box(0, 0.4, 0, 7, 3.5, 3.8, wall); C.box(0, 3.9, 0, 7.3, 0.3, 4.1, trim);
  C.box(0, 3.9, 1.72, 5.2, 1.5, 0.5, wall); C.box(0, 5.4, 1.72, 3.2, 1, 0.5, wall); C.box(0, 5.34, 1.72, 5.3, 0.18, 0.62, rose); C.box(0, 6.34, 1.72, 3.3, 0.18, 0.62, blue);
  for (const s of [-1, 1]) { C.box(s * 2.5, 3.9, 2.02, 0.2, 1.5, 0.14, rose); C.box(s * 1.5, 5.5, 2.02, 0.2, 0.9, 0.14, blue); C.box(s * 0.62, 4.2, 2.02, 0.9, 0.9, 0.12, dark); C.box(s * 0.62, 4.42, 2.06, 0.46, 0.46, 0.12, screen, 0); }
  C.box(0, 5.62, 2.02, 1.6, 0.5, 0.14, screen);
  C.box(0, 2.6, 2.5, 6, 1.05, 1.5, dark); C.box(0, 2.72, 3.2, 5.7, 0.8, 0.18, screen); for (let i = 0; i < 5; i++) C.box(-2 + i, 2.94, 3.27, [0.6, 0.36, 0.7, 0.44, 0.6][i], 0.34, 0.12, dark); C.box(0, 2.5, 2.5, 6.14, 0.18, 1.64, rose); C.box(0, 3.6, 2.5, 6.14, 0.18, 1.64, blue);
  C.box(0, 0.4, 1.94, 2.6, 1.9, 0.14, screen); C.box(0, 0.4, 2.0, 0.16, 1.96, 0.12, dark); for (const s of [-1, 1]) { C.box(s * 2.3, 0.8, 1.94, 1.1, 1.5, 0.12, s < 0 ? blue : rose); C.box(s * 2.3, 0.95, 1.98, 0.76, 1.2, 0.12, dark); }
  C.box(0, 0, 3.1, 2, GROUND + 0.2, 2.6, carpet);
  // A reel of film over the ticket hall, lamps, and a street of small lights.
  C.drum(2.5, 4.2, -0.7, 2.1, 0.3, 2.1, violet); C.drum(2.5, 4.5, -0.7, 1.7, 0.18, 1.7, dark); C.drum(2.5, 4.62, -0.7, 0.6, 0.18, 0.6, violet);
  C.box(-2.3, 4.2, -0.6, 1.6, 0.8, 1.4, trim); lamp(P, 1.9, 1.4, rose, 3); lamp(P, 2.3, 4.6, blue, 3); lamp(P, 5.6, 1.1, violet, 3); planter(P, 5.5, -0.4, 0.7, 1.4, LEAF_DARK, rose); bench(P, 4, 0.2, 0);
  P.box(5.2, 0, 2.7, 1.2, 1.9, 1.2, trim); P.box(5.2, 1.9, 2.7, 1.5, 0.24, 1.5, blue); P.box(5.2, 0.8, 3.26, 0.9, 0.8, 0.14, screen); // a ticket booth
}

// Dreamscape: clouds to walk on, an arch that frames nothing, and a stairway that stops in the air.
const DREAM = { puff: paint('#f6c9e8'), light: paint('#ffe6f7'), deep: paint('#d79fd6'), step: paint('#f0dcff'), under: paint('#b98ad6'), arch: glow('#ffa6e8', 0.8), inner: glow('#9ff0ff', 0.7), moon: glow('#fff0b8', 0.95), door: paint('#fff7fb'), pool: water('#c08ae8'), glass: glow('#d9b8ff', 0.7), tile: paint('#cfa6e0') };
function dreamscape(P, k) {
  const { puff, light, deep, step, under, arch, inner, moon, door, pool, glass, tile } = DREAM;
  paving(P, -7.2, -7.2, 6, 6, 2.4, tile); P.floor = tone(tile, 0.9);
  // A cloud: a low wide drum with smaller ones leaning on it.
  const cloud = (u, h, v, w, a = 0) => {
    const C = P.at(u, h, v, a);
    C.drum(0, 0, 0, w, w * 0.24, w * 0.74, deep); C.drum(0, w * 0.12, 0, w * 0.86, w * 0.26, w * 0.62, puff, 0.3); C.drum(-w * 0.22, w * 0.26, 0.05, w * 0.44, w * 0.24, w * 0.42, light, 0.5); C.cone(-w * 0.22, w * 0.5, 0.05, w * 0.36, w * 0.1, w * 0.34, light);
    C.drum(w * 0.18, w * 0.3, -0.05, w * 0.36, w * 0.14, w * 0.34, puff, 0.1); C.cone(w * 0.18, w * 0.44, -0.05, w * 0.3, w * 0.09, w * 0.28, light); C.drum(w * 0.38, w * 0.04, w * 0.1, w * 0.34, w * 0.225, w * 0.32, puff, 0.9); C.drum(-w * 0.4, w * 0.05, -w * 0.06, w * 0.32, w * 0.18, w * 0.3, light, 0.2);
  };
  cloud(-5.4, 0, -5.6, 5, 0.4); cloud(5.7, 0, -5.9, 4.2, -0.5); cloud(-6.1, 0, 4.3, 3.8, 1.2); cloud(1.4, 5.4, -5.4, 3.4, 0.2); cloud(-7.4, 6.6, -1.4, 3, 1); cloud(6.7, 0, 1.6, 2.6, 1.5);
  // The arch: a ring of blocks on two pillars, light inside it, and a floor of water under it.
  const A = P.at(1.9, 0, -1.6, FRONT), N = 9, R = 3.5;
  for (const s of [-1, 1]) { A.box(s * R, 0, 0, 1.7, 0.6, 1.9, under); A.box(s * R, 0.6, 0, 1.15, 3.2, 1.3, step); A.box(s * R, 3.6, 0, 1.4, 0.3, 1.5, arch); A.box(s * (R - 0.66), 0.6, 0, 0.18, 3.1, 0.7, inner); }
  for (let i = 0; i < N; i++) { const a = Math.PI * (i + 0.5) / N, c = Math.cos(a), s = Math.sin(a); A.box(c * R, 3.9 + s * R - 0.62, 0, 1.24 + 0.2 * Math.abs(s), 1.24, 1.1 + (i % 2) * 0.16, i % 2 ? step : light); A.box(c * (R - 0.62), 3.9 + s * (R - 0.62) - 0.24, 0, 0.7, 0.48, 1.36, arch); }
  A.box(0, 8.0, 0, 1.3, 1.3, 1.5, arch, 0); A.spike(0, 8.02, 0, 0.9, 1.3, inner);
  A.drum(0, 0, 0.4, 5, GROUND + 0.12, 5, under); A.drum(0, 0, 0.4, 4.4, GROUND + 0.2, 4.4, pool);
  // The stairway: steps that hang on a rail of their own, and at the top a door with no wall.
  const T = P.at(-5.2, 0, 1.9, 2 * Q); // it climbs towards the back
  for (let i = 0; i < 13; i++) { T.box(0, 0.36 + i * 0.62, -0.4 + i * 0.66, 2.5, 0.26, 0.86, i % 3 ? step : light); if (i % 2) T.box(1.16, 0.6 + i * 0.62, -0.4 + i * 0.66, 0.16, 1.2, 0.16, glass); }
  slope(T.at(0, 0.1, -0.6), 8.8, 7.7, 0.7, 0.9, under); slope(T.at(1.16, 1.6, -0.5), 8.4, 7.4, 0.24, 0.62, glass);
  T.box(0, 8.4, 9.1, 3.6, 0.36, 2.6, step); T.keel(0, 8.42, 9.1, 3.2, 1.5, 2.2, under); for (const s of [-1, 1]) T.box(s * 0.95, 8.76, 9.2, 0.3, 3, 0.4, door); T.box(0, 11.7, 9.2, 2.5, 0.34, 0.5, door); T.box(0, 8.76, 9.2, 1.5, 2.8, 0.16, glow('#ffd9a0', 0.9)); T.box(-0.5, 10, 9.34, 0.2, 0.2, 0.2, paint('#b98757'));
  // A crescent moon on a thread of cloud, and shards that float.
  crescent(P.at(5.6, 9.6, -5.4, FRONT), moon);
  for (const [u, h, v, w] of [[-1.6, 5.2, 2.4, 0.9], [4.6, 4.2, 1.2, 0.7], [-2.6, 8.6, -3.4, 0.8], [6.7, 6, -1.6, 0.6], [0.2, 3, 4.4, 0.55]]) { P.cone(u, h, v, w, w * 1.3, w, glass, u); P.spike(u, h + 0.01, v, w, w * 1.7, arch, u); }
  lamp(P, 3.8, 3.4, glow('#ffc3ee'), 3); lamp(P, -2.6, 5.4, glow('#ffc3ee'), 3); bench(P, 4.8, 0.2, Q); tree(P, 6.2, -2.4, 4, paint('#f4a6d6'), 0.4); tree(P, -1.4, -6.5, 3.8, paint('#c3a6f4'), 1.2);
}

// The Backrooms: yellow rooms without a ceiling, higher towards the back, under panels of buzzing light.
const BACKROOMS = { wall: paint('#e9cf66'), shade: paint('#c4a545'), top: paint('#f7e6a0'), skirt: paint('#8f7430'), carpet: paint('#b09244'), pile: paint('#9c803a'), light: glow('#fffbe0', 0.95), frame: paint('#cfc79a'), exit: glow('#3fd07f', 0.95), hole: paint('#3a2f16'), wire: paint('#7a6a34'), chair: paint('#8a5a3a'), duct: paint('#a39a78') };
function backrooms(P, k) {
  const { wall, shade: dim, top, skirt, carpet, pile, light, frame, exit, hole, wire, chair, duct } = BACKROOMS;
  P.floor = carpet; P.box(0, 0, 0, 13.44, GROUND + 0.05, 13.44, carpet); for (let i = 0; i < 6; i++) for (let j = i % 2; j < 6; j += 2) P.box(-5.5 + i * 2.2, 0, -5.5 + j * 2.2, 2.06, GROUND + 0.1, 2.06, pile);
  // A wall from one point to another, straight along u or v: skirting, paper with a stripe, a pale top.
  const run = (u0, v0, u1, v1, tall) => {
    // Walls along v are thinner, so where two meet no two papers lie in one plane.
    const along = Math.abs(u1 - u0) > Math.abs(v1 - v0), thick = along ? 0.6 : 0.4, su = Math.abs(u1 - u0) + thick, sv = Math.abs(v1 - v0) + thick, u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    P.box(u, 0, v, su, tall, sv, along ? wall : tone(wall, 0.93)); P.box(u, 0, v, su + 0.12, 0.42, sv + 0.12, skirt); P.box(u, tall, v, su + 0.12, 0.22, sv + 0.12, top); P.box(u, tall * 0.62, v, su + 0.06, 0.16, sv + 0.06, dim);
  };
  run(-6.2, -6.3, 6.2, -6.3, 7.4); run(-6.3, -5.6, -6.3, 5.4, 6.4); run(-3, -5.6, -3, -2.6, 6); run(-3, -2.6, 0.6, -2.6, 5.2); run(3.2, -5.6, 3.2, -3.6, 6); run(3.2, -0.6, 3.2, -2, 4.4); run(3.2, -0.6, 6.2, -0.6, 4); run(6.3, -5.6, 6.3, -3.4, 5.4);
  run(-5.6, 0.4, -3.6, 0.4, 4.4); run(-1.6, 0.6, 0.8, 0.6, 3.4); run(-1.6, 0.6, -1.6, 3.4, 3.2); run(-5.6, 4.4, -4, 4.4, 2.8); run(4.4, 1.9, 6.2, 1.9, 2.4); run(0.6, -2.6, 0.6, -1.4, 4.4);
  // A dark doorway in the back wall, one in the side wall, and the way out, which may not be one.
  P.box(-4.6, 0, -5.96, 1.7, 3.4, 0.14, hole); P.box(1.7, 0, -5.96, 1.7, 3.4, 0.14, hole); P.box(4.9, 0, -5.96, 1.5, 3.2, 0.14, exit); P.box(4.9, 0, -5.9, 1.1, 2.9, 0.12, hole); P.box(4.9, 3.7, -5.8, 1.9, 0.75, 0.3, exit); P.box(4.62, 3.92, -5.62, 0.9, 0.3, 0.12, top); P.box(5.3, 3.88, -5.62, 0.3, 0.4, 0.12, top); P.box(-5.96, 0, -1.6, 0.14, 3.2, 1.6, hole); P.box(-5.96, 0, 2.4, 0.14, 3, 1.5, hole);
  // From outside: a post at the corner, a duct with its straps, vents, and doors that are painted shut.
  P.box(-6.3, 0, -6.3, 1.1, 7.8, 1.1, tone(wall, 0.84)); P.box(-6.3, 7.8, -6.3, 1.3, 0.24, 1.3, top);
  const N = P.at(0, 0, -6.6, 2 * Q), O = P.at(-6.5, 0, 0, -Q);
  N.box(-0.8, 5.3, 0.4, 8.6, 0.8, 0.7, duct); N.box(3.9, 0, 0.42, 0.84, 6.1, 0.66, duct); for (const u of [-4.2, -1.4, 1.4]) N.box(u, 5.2, 0.42, 0.3, 1, 0.8, frame); N.box(3.9, 2.4, 0.42, 1, 0.3, 0.8, frame);
  N.box(-3.4, 0, 0.08, 2.1, 3.7, 0.2, frame); N.box(-3.4, 0, 0.14, 1.6, 3.4, 0.2, hole); N.box(-3.4, 3.95, 0.16, 1.4, 0.5, 0.3, exit);
  for (const [V, u] of [[N, 1.2], [O, -3.2], [O, 0.4]]) { V.box(u, 2.1, 0.08, 1.8, 1.3, 0.22, frame); V.box(u, 2.26, 0.14, 1.44, 0.98, 0.22, hole); V.box(u, 2.66, 0.2, 1.52, 0.18, 0.22, frame); }
  O.box(3.6, 0, 0.08, 2, 3.4, 0.2, frame); O.box(3.6, 0, 0.14, 1.5, 3.1, 0.2, hole);
  // The lights: panels in frames, hung from wires, in rows that run past the walls.
  [[-4.7, -4.3, 7], [0.1, -4.4, 7], [4.8, -4.4, 6.6], [-4.4, -1, 6.1], [-0.6, -1, 5.7], [4.8, -2.4, 5.6], [-3.6, 2.3, 5.2], [1.4, 1.9, 4.6]].forEach(([u, v, h], i) => {
    P.box(u, h + 0.12, v, 2.5, 0.2, 1.4, frame); P.box(u, h, v, 2.2, 0.16, 1.1, i === 4 ? tone(light, 0.35) : light); // one of them is failing
    P.box(u - 1, h + 0.3, v, 0.12, 1.6, 0.12, wire); P.box(u + 1, h + 0.3, v, 0.12, 1.6, 0.12, wire); P.box(u, h + 1.9, v, 2.6, 0.2, 0.3, frame);
    P.box(u, 0, v, 1.9, GROUND + 0.15, 1.1, tone(top, i === 4 ? 0.7 : 0.95));
  });
  // What people left: a chair, boxes, a column with a socket, a puddle in the carpet.
  const C = P.at(1.6, 0, 3.6, 0.7); C.box(0, 0.7, 0, 0.9, 0.16, 0.9, chair); C.box(0, 0.8, -0.4, 0.9, 1, 0.14, chair); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) C.box(a * 0.36, 0, b * 0.36, 0.14, 0.7, 0.14, skirt);
  P.box(5.4, 0, 3.6, 1.3, 1.1, 1.1, paint('#b58a54'), 0.2); P.box(5.3, 1.1, 3.6, 0.9, 0.8, 0.8, paint('#c79a62'), -0.3); P.box(4.3, 0, 4.2, 0.8, 0.7, 0.8, paint('#a87c48'), 0.6);
  P.box(-2.6, 0, 5.3, 0.9, 3.4, 0.9, wall); P.box(-2.6, 0, 5.3, 1.06, 0.36, 1.06, skirt); P.box(-2.6, 3.4, 5.3, 1.1, 0.24, 1.1, top); P.drum(3.9, 0, 0.6, 1.5, GROUND + 0.17, 1.5, tone(carpet, 0.6)); lamp(P, -5.3, 6.1, light, 2.8);
}

// The Hypernet: a portal of light that a train is just coming out of, before a long station hall of glass.
const HYPERNET = { wall: paint('#7f94c8'), frame: paint('#dfe9ff'), glass: glow('#6fa4f2', 0.5), glassLight: glow('#a8cbff', 0.55), platform: paint('#7685b4'), edge: glow('#ffd98f', 0.8), bed: paint('#232b4d'), steel: paint('#aebbe0'), gate: glow('#7fc4ff', 0.95), deep: glow('#3a3fa8', 0.7), heart: glow('#b79bff', 0.85), core: glow('#eaf6ff', 0.95), train: paint('#edf1ff'), window: glow('#8fe0ff', 0.75), stripe: glow('#8fb8ff', 0.95), board: paint('#141a36'), tile: paint('#50639a') };
function hypernet(P, k) {
  const { wall, frame, glass, glassLight, platform, edge, bed, steel, gate, deep, heart, core, train, window, stripe, board, tile } = HYPERNET;
  paving(P, -7.2, 1.2, 6, 2, 2.4, tile);
  // The hall stands at the back: a barrel of glass between white ribs.
  const H = P.at(-0.2, 0, -5.4); shade(P, -0.2, -5.4, 13.8, 4, k.ground);
  H.box(0, 0, 0, 14.4, 0.6, 4.2, tone(wall, 0.7)); H.box(0, 0.6, 0, 14, 3, 3.8, glass); H.box(0, 3.5, 0, 14.3, 0.3, 4.1, frame);
  H.box(0, 3.8, 0, 14, 0.9, 3.5, glassLight); H.gable(0, 4.7, 0, 14, 1.8, 3.3, glass); H.box(0, 4.62, 0, 14.1, 0.18, 3.62, frame);
  for (let i = 0; i <= 7; i++) { const u = -7 + i * 2; H.box(u, 0.6, 0, 0.32, 3, 4.1, frame); H.box(u, 3.7, 0, 0.3, 1, 3.8, frame); H.gable(u, 4.7, 0, 0.3, 1.96, 3.6, frame); }
  H.box(0, 6.4, 0, 14.3, 0.24, 0.5, frame); H.box(0, 2.6, 2.02, 13.6, 0.24, 0.16, stripe);
  // Its platform, one track, and a white train that waits there; it is part of the station.
  P.box(-0.2, 0, -2.75, 14.6, 0.75, 1.3, platform); P.box(-0.2, 0.68, -2.16, 14.7, 0.14, 0.2, edge); P.box(-0.2, 0, -1.05, 14.82, GROUND + 0.07, 2, bed);
  for (const t of [-0.5, 0.5]) P.box(-0.2, 0, -1.15 + t, 14.62, GROUND + 0.28, 0.16, steel); for (let i = 0; i < 10; i++) P.box(-6.7 + i * 1.45, 0, -1.15, 0.34, GROUND + 0.16, 1.5, tone(steel, 0.5));
  const car = (T, n) => { T.box(0, 0, 0, 1.2, 0.4, n, bed); T.box(0, 0.4, 0, 1.42, 1.35, n, train); T.box(0, 1.75, 0, 1.1, 0.22, n - 0.2, frame); T.box(0, 0.98, 0, 1.5, 0.46, n - 0.5, window); T.box(0, 0.56, 0, 1.48, 0.14, n + 0.04, stripe); };
  for (let i = 0; i < 2; i++) car(P.at(-5.5 + i * 3.3, 0.36, -1.15, Q), 3.1);
  P.box(-7.16, 0.75, -1.15, 0.24, 0.9, 1.1, core); P.box(-0.56, 0.75, -1.15, 0.14, 0.5, 1.0, core);
  // The portal looks at the crew: rings of light, one inside the other, in a white frame on steps.
  const G = P.at(0.3, 0, 1.9, FRONT), at = 4.15;
  G.box(0, 0, 0, 8.6, 0.5, 2.6, wall); G.box(0, 0, 0, 7.6, 0.9, 2.1, frame);
  [[7.4, 1.1, frame], [6.5, 1.24, gate], [5.9, 1.36, deep], [4.7, 1.48, heart], [4.1, 1.6, deep], [2.5, 1.72, core]].forEach(([w, thick, m]) => octagon(G, 0, at, 0, w, thick, m));
  for (const t of [-1, 1]) { G.box(t * 3.85, 0.5, 0, 0.9, 4.6, 1.3, wall); G.box(t * 3.85, 5.1, 0, 1.2, 0.4, 1.6, frame); G.box(t * 3.85, 5.5, 0, 0.5, 0.9, 0.5, gate); G.box(t * 3.85, 1.6, 0.68, 0.3, 2.8, 0.14, stripe); }
  G.box(0, at + 3.8, 0, 2.2, 0.5, 1.3, frame); G.cone(0, at + 4.3, 0, 0.9, 1.2, 0.9, gate); // the crown over it
  // The nose of the arriving train, on a track that ends before the crew.
  G.box(0, 0, 2.6, 2.6, GROUND + 0.1, 5, bed); for (const t of [-0.5, 0.5]) G.box(t, 0, 2.6, 0.16, GROUND + 0.3, 4.8, steel); for (let i = 0; i < 3; i++) G.box(0, 0, 1.6 + i * 1.5, 1.7, GROUND + 0.2, 0.34, tone(steel, 0.5));
  const T = G.at(0, 0.9, 2.05); car(T, 2.7); T.gable(0, 0.44, 1.35, 1.38, 1.24, 1.5, train); T.box(0, 0.7, 1.7, 1.0, 0.22, 0.4, core); G.box(0, 0.36, 2.2, 0.9, 0.56, 2.6, tone(steel, 0.6));
  // The departures board, a signal and the mast that carries the network.
  const B = P.at(-5.4, 0, 4.2, FRONT / 2); for (const t of [-1, 1]) B.box(t * 1.4, 0, 0, 0.24, 3.6, 0.24, IRON); B.box(0, 1.9, 0, 3.6, 1.9, 0.3, frame); B.box(0, 2.02, 0.1, 3.3, 1.66, 0.24, board); for (let i = 0; i < 3; i++) { B.box(-0.5, 2.26 + i * 0.5, 0.19, 1.9, 0.18, 0.12, i ? CYAN : edge); B.box(1.15, 2.26 + i * 0.5, 0.19, 0.5, 0.18, 0.12, GREEN); }
  P.box(6.9, 0, 1.5, 0.26, 3.6, 0.26, IRON); P.box(6.9, 2.5, 1.5, 0.7, 1.4, 0.5, board); P.box(6.9, 3.4, 1.76, 0.36, 0.34, 0.12, RED); P.box(6.9, 2.7, 1.76, 0.36, 0.34, 0.12, GREEN);
  P.box(6.7, 0, -6.9, 1.3, 1.2, 1.3, wall); for (let i = 0; i < 4; i++) P.box(6.7, 1.2 + i * 2.5, -6.9, 0.7 - i * 0.12, 2.5, 0.7 - i * 0.12, i % 2 ? frame : steel); P.spike(6.7, 11.8, -6.9, 1.5, 0.7, frame); P.box(6.7, 11.8, -6.9, 0.2, 1.2, 0.2, frame); P.box(6.7, 13, -6.9, 0.5, 0.42, 0.5, CYAN); P.drum(6.7, 8.2, -6.9, 1.8, 0.22, 1.8, gate); P.drum(6.7, 5.7, -6.9, 2.2, 0.22, 2.2, gate);
  lamp(P, -3.2, 6.6, glow('#bcd4ff'), 3); lamp(P, 6.4, 3.4, glow('#bcd4ff'), 3); bench(P, -6.8, 1.6, Q); planter(P, -6.9, 6.2, 1, 1.8, LEAF, null); fir(P, 3.9, -0.4, 2.4);
}
const LANDMARKS = { nexus, mall, engineering, archive, observatory, industrial, residential, botanical, midnight, dreamscape, backrooms, hypernet };

// --- Between the islands ----------------------------------------------------------------------------
const PANEL = 7; // bridges and tracks are laid in level pieces about this long, each a small step on
// Calls draw(pen, length, i, n) for every piece of the way from a to b; the pen looks along the way.
function pieces(lists, k, a, b, draw) {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), n = Math.max(1, Math.round(l / PANEL)), yaw = Math.atan2(dx, dz);
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; draw(pen(lists, lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), yaw, k), l / n, i, n); }
  return n;
}
const BRIDGE = { deck: paint('#5f578f'), under: paint('#352d66'), rail: paint('#9d95c6'), post: paint('#7a729f'), edge: glow('#8f7dff', 0.5), flow: glow('#7fe9ff', 0.9), pier: paint('#6b5b8c') };
// A walk bridge: a railed deck with a lit seam. A long one rests on a rock of its own half way.
function bridge(lists, k, a, b, rails) {
  const [p, q] = bridgeEnds(a, b), { deck, under, rail, post, edge, flow, pier } = BRIDGE;
  pieces(lists, k, p, q, (P, l, i, n) => {
    P.box(0, -0.34, 0, 2.7, 0.34, l + 0.02, deck); P.box(0, -0.8, 0, 1.3, 0.5, l - 0.08, under); if (i) P.box(0, -0.58, -l / 2, 2.9, 0.26, 0.5, under);
    P.box(0, -0.2, 0, 2.86, 0.14, l * 0.62, edge); P.box(0, 0, 0, 0.3, 0.05, l * 0.42, flow);
    for (const s of [-1.16, 1.16]) { P.box(s, 0.98, 0, 0.18, 0.2, l + 0.02, rail); P.box(s, -0.1, -l / 2, 0.24, 1.54, 0.24, post); P.box(s, -0.1, 0, 0.16, 1.1, 0.16, post); if (i === n - 1) P.box(s, -0.1, l / 2, 0.24, 1.54, 0.24, post); }
    if (n > 6 && i === Math.floor(n / 2)) { P.drum(0, -2, -l / 2, 4.6, 1.3, 4.6, pier, 0.3); P.drum(0, -4, -l / 2, 3.4, 2.1, 3.4, tone(pier, 0.8), 0.9); P.spike(0, -3.9, -l / 2, 3.2, 5, tone(pier, 0.66)); for (const s of [-1.9, 1.9]) { P.box(s, -0.8, -l / 2, 0.24, 3.4, 0.24, IRON); P.drum(s, 2.6, -l / 2, 0.6, 0.5, 0.6, WARM); P.cone(s, 3.1, -l / 2, 0.9, 0.3, 0.9, IRON); } }
    // Every other piece carries the posts of the tracks that run beside it.
    if (i % 2 === 1 || n < 3) for (const { side, up } of rails) { P.box(side / 2, -0.62, 0, Math.abs(side) + 0.56, 0.3, 0.6, under); P.box(side, -0.62, 0, 0.42, up - 0.02, 0.42, STEEL); P.box(side, up - 1.2, 0, 1.1, 0.34, 0.6, STEEL); }
  });
  for (const [end, other] of [[p, q], [q, p]]) { const E = pen(lists, end[0], end[1], end[2], Math.atan2(other[0] - end[0], other[2] - end[2]), k); E.keel(0, -0.7, 0.5, 2.3, 2.4, 3.6, tone(under, 1.25)); E.box(0, -0.06, -0.38, 3.1, 0.12, 0.7, flow); }
}
// The track of one service: a beam with a strip in the line's colour on top, where the train stands.
function rails(lists, k, service) {
  const line = glow(service.color, 0.85), beam = blend(paint(service.color), DARK, 0.62), joint = blend(beam, STEEL, 0.55), up = RAIL_UP[service.id];
  // How far the beam lies under its strip, and the two tops of the round piece where a track turns:
  // chosen so that no two colours meet at one height where a sloping track ends on a level one.
  const [sunk, beamTop, lineTop] = up > 5 ? [0.1, -0.09, 0] : [0.145, -0.131, 0.015];
  const lay = (a, b) => pieces(lists, k, a, b, (P, l, i, n) => {
    P.box(0, -0.72, 0, 0.8, 0.72 - sunk, l + 0.02, beam); P.box(0, -sunk - 0.02, 0, 0.46, sunk + 0.02, l + 0.02, line);
    const step = (a[1] - b[1]) / n; // where the track falls or climbs, a collar holds two pieces together
    if (i && Math.abs(step) > 0.03) P.box(0, Math.min(0, step) - 0.84, -l / 2, 1, Math.abs(step) + 0.9, 0.5, joint);
  });
  const node = ([x, y, z]) => { const N = pen(lists, x, y, z, 0.2, k); N.drum(0, -0.74, 0, 1.06, 0.74 + beamTop, 1.06, beam); N.drum(0, -0.14, 0, 0.62, 0.14 + lineTop, 0.62, line); };
  service.stops.forEach((id, i) => {
    const s = STOPS.get(service.id + '|' + id), next = service.loop || i < service.stops.length - 1 ? service.stops[(i + 1) % service.stops.length] : null, gates = Object.values(s.gate);
    const run = rimRun(id, gates[0], gates.length > 1 ? gates[1] : s.end), points = run.map((q) => railPoint(service.id, id, q));
    points.forEach((p, j) => { node(p); if (j) lay(points[j - 1], p); });
    if (next) lay(railPoint(service.id, id, s.gate[next]), railPoint(service.id, next, STOPS.get(service.id + '|' + next).gate[id]));
    // Posts inside the kerb hold the piece that goes round the island.
    run.forEach((q, j) => { if (j && Math.abs(q - run[j - 1]) > 0.12) post(id, (q + run[j - 1]) / 2 === s.stop ? q : (q + run[j - 1]) / 2); if (Math.abs(q - s.stop) > 0.3) post(id, q); });
    station(edgePen(lists, k, id, s.stop), line, up, [1, 2].includes(((Math.floor(s.stop) % 4) + 4) % 4));
    if (s.end !== null) { const [a, b] = points.slice(-2), B = pen(lists, b[0], b[1], b[2], Math.atan2(b[0] - a[0], b[2] - a[2]), k); B.box(0, 0, 0.2, 1.3, 1, 0.5, STEEL); B.box(0, 0.3, -0.1, 0.9, 0.34, 0.14, RED); }
  });
  function post(id, q) {
    // Not on a bridge, and not in the lift of the other line's station.
    const apart = (o) => { const d = Math.abs(o - q) % 4; return Math.min(d, 4 - d) * half(id) * 2; };
    if (LANDINGS.get(id).some((l) => apart(l) < 2.2) || SERVICES.some((o) => o !== service && apart(STOPS.get(o.id + '|' + id)?.stop ?? NaN) < 1.4)) return;
    const E = edgePen(lists, k, id, q), [at, w, foot] = up > 5 ? [-1.15, 0.52, 0.97] : [-0.72, 0.42, 0.9];
    E.box(0, 0, at, w, up - 0.72, w, STEEL); E.box(0, 0, at, foot, 0.34, foot, IRON); E.box(0, up - 1.02, (1.5 + at) / 2, w - 0.1, 0.34, 1.5 - at + 0.5, STEEL);
  }
}
// A pen on the edge of an island at q, with v pointing straight out over the side.
function edgePen(lists, k, id, q) {
  const [x, z] = rim(id, q, 0), side = ((Math.floor(q) % 4) + 4) % 4;
  return pen(lists, x, spot(id).y, z, [3, 1, -1, -3][side] * Math.PI / 4, k);
}
const STATION = { floor: paint('#8f86c4'), roof: paint('#d8d0fa'), glass: glow('#7fb8ea', 0.5) };
// A stop on the side towards the front has only a small shelter, so it does not hide its island.
function station(E, line, up, front) {
  const { floor, roof, glass } = STATION, high = up > 5, w = high ? 7.4 : 8.2, c = high ? 3.1 : 3.5, top = up + 0.25;
  E.box(0, top - 0.42, -0.55, w, 0.42, 2.34, floor); E.box(0, top, 0.5, w, 0.06, 0.2, line); E.box(0, top - 0.3, -0.55, w + 0.16, 0.16, 2.5, line);
  for (const s of [-1, 1]) { E.box(s * c, 0, -1.02, 0.5, top - 0.42, 0.5, STEEL); E.box(s * c, 0, -1.02, 0.96, 0.34, 0.96, IRON); if (!front) E.box(s * (c - 0.5), top, -1.3, 0.22, 2.5, 0.22, STEEL); }
  E.box(0, top + 1, -1.44, w - 0.3, 0.14, 0.12, roof);
  const tall = top + (front ? 1.7 : 2.3);
  E.box(0, 0, -1.02, 1.2, tall, 1.14, glass); for (const a of [-1, 1]) for (const b of [-1, 1]) E.box(a * 0.6, 0, -1.02 + b * 0.585, 0.16, tall + 0.04, 0.16, roof); // the lift up to the platform
  if (front) { E.box(0, tall, -0.75, 2.6, 0.16, 1.9, line); E.gable(0, tall + 0.16, -0.75, 2.5, 0.4, 1.9, roof); return; }
  E.gable(0, top + 2.5, -0.55, w - 0.4, 0.55, 2.7, roof); E.box(0, top + 2.4, -0.55, w - 0.3, 0.14, 2.5, line); E.box(c - 1.3, top + 1.55, 0.3, 1.5, 0.6, 0.18, line); E.box(c - 1.3, top + 1.66, 0.4, 1.2, 0.38, 0.12, DARK);
}
// The south lift: a gantry on each island and a cable between them. The cabin is drawn by buildLive.
function lift(lists, k, service) {
  const [a, b] = service.stops, ends = liftEnds(a, b), line = glow(service.color, 0.85), yaw = Math.atan2(ends[1][0] - ends[0][0], ends[1][2] - ends[0][2]), l = Math.hypot(ends[1][0] - ends[0][0], ends[1][2] - ends[0][2]);
  ends.forEach((e, i) => {
    const y = spot(service.stops[i]).y, up = e[1] - y, G = pen(lists, e[0], y, e[2], yaw + (i ? Math.PI : 0), k);
    for (const s of [-1.75, 1.75]) { G.box(s, 0, 0, 0.9, 0.4, 0.9, IRON); G.box(s, 0.4, 0, 0.5, up + HANG - 0.2, 0.5, STEEL); G.box(s, up * 0.5, 0, 0.62, 0.3, 0.62, line); G.box(s, up + 1.3, 0, 0.62, 0.3, 0.62, line); }
    G.box(0, up + HANG + 0.2, 0, 4.4, 0.6, 0.9, STEEL); G.box(0, up + HANG + 0.34, 0, 4.5, 0.2, 1, line); G.box(0, up + HANG + 0.8, 0, 0.44, 0.4, 0.44, RED);
    G.drum(0, up + HANG - 0.2, 0, 1.1, 0.4, 1.1, IRON);
    // Its landing, with a stair tower of glass behind.
    G.box(0, up - 0.5, -0.35, 2.9, 0.42, 2.7, STATION.floor); G.box(0, up - 0.36, -0.35, 3, 0.14, 2.8, line); G.box(0, 0, -0.5, 1.3, up - 0.5, 1.3, STATION.glass); for (let n = 1; n < up / 1.5; n++) G.box(0, n * 1.5, -0.5, 1.44, 0.16, 1.44, STATION.roof);
    for (const s of [-1.36, 1.36]) G.box(s, up - 0.08, -0.5, 0.12, 1.1, 2.2, STEEL); G.box(0, up - 0.08, -1.62, 2.7, 1.1, 0.12, STEEL);
  });
  const C = pen(lists, (ends[0][0] + ends[1][0]) / 2, ends[0][1] + HANG, (ends[0][2] + ends[1][2]) / 2, yaw, k);
  for (const s of [-0.5, 0.5]) C.box(s, -0.06, 0, 0.13, 0.13, l, IRON);
}
// A gate is a plot that nothing is built on: an outline, an arch without light, a dotted way to it.
const PLOT = { top: paint('#2d2552'), mark: glow('#b6a8f0', 0.62), frame: paint('#6f659f'), dark: paint('#463c74') };
function gate(lists, k, g) {
  const s = gateSpot(g.side), from = spot(g.from), P = pen(lists, s.x, s.y, s.z, TURN, k), W = GATE_R / Math.SQRT2, rand = random('gate ' + g.side), { top, mark, frame, dark } = PLOT;
  P.box(0, -0.4, 0, W * 2, 0.4, W * 2, top); P.box(0, -1.3, 0, W * 1.76, 0.96, W * 1.76, dark, 0.03); P.drum(0, -2.9, 0, W * 1.5, 1.8, W * 1.5, tone(dark, 0.8), 0.5); P.drum(0, -4.8, 0, W * 1.05, 2.1, W * 1.05, tone(dark, 0.66), 1); P.spike(0, -4.6, 0, W * 0.9, 5.4, tone(dark, 0.56));
  for (let i = 0; i < 3; i++) { const t = rand(0, 6.28); P.spike(Math.cos(t) * W * 0.55, -2.6, Math.sin(t) * W * 0.55, 1.8, rand(2.4, 3.8), tone(dark, 0.7), t); }
  for (let i = 0; i < 4; i++) { const E = P.at(0, 0, 0, i * Q); for (const t of [-0.62, 0, 0.62]) E.box(t * W, 0, W - 0.4, W * 0.36, 0.09, 0.22, mark); E.box(W - 0.4, 0, W - 0.4, 0.3, 1.2, 0.3, frame); E.box(W - 0.4, 1.2, W - 0.4, 0.4, 0.26, 0.4, mark); }
  const A = P.at(-0.9, 0, -0.9, FRONT); for (const t of [-1, 1]) { A.box(t * 2.1, 0, 0, 1.1, 0.4, 1.1, dark); A.box(t * 2.1, 0.4, 0, 0.7, 4.2, 0.7, frame); } A.box(0, 4.6, 0, 5.4, 0.7, 0.9, frame); A.gable(0, 5.3, 0, 5.4, 0.7, 0.9, dark); A.box(0, 0.4, 0, 3.5, 4.2, 0.16, paint('#1b1538')); A.box(0, 0, 0, 3.5, 0.3, 1.3, dark);
  const dx = s.x - from.x, dz = s.z - from.z, l = Math.abs(dx) + Math.abs(dz), t0 = from.r / l + 0.02, t1 = 1 - GATE_R / l - 0.02, n = Math.max(1, Math.round((t1 - t0) * Math.hypot(dx, dz) / 1.9));
  for (let i = 0; i <= n; i++) { const t = lerp(t0, t1, n ? (i + 0.5) / (n + 1) : 0.5); pen(lists, from.x + dx * t, lerp(from.y, s.y, t) - 0.1, from.z + dz * t, Math.atan2(dx, dz), k).box(0, 0, 0, 0.34, 0.14, 0.9, mark); }
}

// --- The cloud sea ----------------------------------------------------------------------------------
// Its colours are kept below those of the islands, so the islands stand out against it.
const SEAS = {
  night: { deep: '#2a1d55', low: '#33255f', mid: '#3e2d6d', high: '#4d3a80', warm: '#5b3f84' },
  dawn: { deep: '#8f7cb8', low: '#a48cc2', mid: '#bd9fcb', high: '#d9b2cb', warm: '#efc4bd' },
  day: { deep: '#a094d2', low: '#aea3dc', mid: '#bcb1e6', high: '#cfc5f0', warm: '#dcc8ec' },
  dusk: { deep: '#4b50a2', low: '#565ab0', mid: '#6864ba', high: '#8074c2', warm: '#a586c2' },
};
function sea(lists, k, phase, effects) {
  const c = Object.fromEntries(Object.entries(SEAS[phase]).map(([n, hex]) => [n, paint(hex)])), rand = random('sea'), P = pen(lists, 0, SEA, 0, 0, k);
  const STEP = { full: 68, balanced: 82, low: 104 }[effects] ?? 68, REACH = 380, WIND = -0.3, far = (r) => 1 + 1.1 * (r / REACH) ** 2;
  P.box(0, -9, 0, 9000, 3, 9000, c.deep);
  // Banks of cloud drawn out by the wind, cut like paper: flat sheets in three heights. One height has
  // one colour, so sheets that overlap grow together. Some banks catch the light and lie a little higher.
  // Towards the horizon they grow and lie farther apart, so they reach the haze before they end; there
  // each is three sheets and not five, for nobody can tell.
  for (let z = -REACH, row = 0; z <= REACH; z += STEP * 0.8, row++) for (let x = -REACH + (row % 2) * STEP / 2; x <= REACH; x += STEP) {
    const f = far(Math.hypot(x, z)); if (Math.hypot(x, z) > REACH) continue;
    const w = f * STEP * rand(0.6, 1.05), B = P.at(f * (x + rand(-0.35, 0.35) * STEP), -6, f * (z + rand(-0.35, 0.35) * STEP), WIND + rand(-0.12, 0.12)), s = rand() < 0.5 ? -1 : 1, top = rand() < 0.25 ? 3 : 2.7, m = top === 3 ? c.warm : c.high;
    B.drum(0, 0, 0, w * 2.1, 0.9, w * 0.62, c.low);
    B.drum(s * w * 0.36, 0, w * 0.1, w * 1.2, 1.8, w * 0.44, c.mid);
    if (Math.hypot(x, z) < 290) { B.drum(-s * w * 0.34, 0, -w * 0.07, w * 1.3, 1.8, w * 0.32, c.mid); B.drum(s * w * 0.04, 0, w * 0.01, w * 0.66, top, w * 0.15, m); }
    B.drum(s * w * 0.3, 0, w * 0.11, w * 0.74, top, w * 0.22, m);
  }
  // Rocks too small to carry anything, drifting between the islands.
  const drift = effects === 'low' ? 5 : 11, stone = paint('#6a5a94');
  for (let i = 0, tries = 0; i < drift && tries < 200; tries++) {
    const x = rand(-88, 88), z = rand(-105, 118); if ([...SPOTS.values()].some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 7) || BRIDGES.some(([a, b]) => { const [p, q] = bridgeEnds(a, b), t = Math.min(1, Math.max(0, ((x - p[0]) * (q[0] - p[0]) + (z - p[2]) * (q[2] - p[2])) / ((q[0] - p[0]) ** 2 + (q[2] - p[2]) ** 2))); return Math.hypot(x - lerp(p[0], q[0], t), z - lerp(p[2], q[2], t)) < 9; })) continue;
    const w = rand(2.2, 5), R = pen(lists, x, rand(-12, -4), z, rand(0, 6), k);
    R.drum(0, -w * 0.24, 0, w, w * 0.24, w, tone(stone, 1.12)); R.drum(0, -w * 0.6, 0, w * 0.74, w * 0.4, w * 0.74, tone(stone, 0.86), 0.5); R.spike(0, -w * 0.56, 0, w * 0.7, w * 0.9, tone(stone, 0.7)); R.drum(0, 0, 0, w * 0.8, 0.12, w * 0.8, LEAF_DARK, 0.3); if (i % 2) fir(R, w * 0.1, 0, w * 0.8, LEAF_DARK); else bush(R, 0, 0.1, w * 0.4, LEAF);
    i++;
  }
}

// --- The whole map ----------------------------------------------------------------------------------
const PHASES = ['night', 'dawn', 'day', 'dusk'];
const LAMPS = { night: 0.6, dusk: 0.66, dawn: 0.8, day: 0.86 }; // the renderer brightens lights at night
// The service deck under a walkway: a water pipe and a power conduit on hangers, with a junction box
// halfway. Scenery, like the flat map's: it says nothing about the work.
const PIPE = paint('#3f8f86'), CONDUIT = glow('#5ce0c6', 0.55), HANGER = paint('#5b5488');
function serviceDeck(lists, k, a, b) {
  const [p, q] = bridgeEnds(a, b), dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz), n = Math.max(1, Math.round(l / (PANEL * 2))), yaw = Math.atan2(dx, dz);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, long = l / n, P = pen(lists, lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t), yaw, k);
    P.box(-0.62, -2.3, 0, 0.52, 0.52, long + 0.02, PIPE); P.box(0.62, -2.16, 0, 0.24, 0.24, long * 0.9, CONDUIT);
    P.box(0, -1.86, -long / 2, 1.7, 0.2, 0.22, HANGER);
    for (const u of [-0.62, 0.62]) P.box(u, -1.9, -long / 2, 0.12, 1.2, 0.12, HANGER);
    if (i === n >> 1) { P.box(0, -2.77, 0, 2.3, 0.9, 1.5, HANGER); P.box(0, -2.5, 0.78, 1.2, 0.34, 0.06, CONDUIT); }
  }
}
// A door to a hidden room: a small floating step with a lit doorway, and dashes from its district.
function hiddenDoor(lists, k, door) {
  const s = doorSpot(door.id), from = spot(door.in), P = pen(lists, s.x, s.y, s.z, TURN, k), m = glow(door.color), stone = paint('#4b4378'), dark = paint('#2c2650');
  P.box(0, -0.4, 0, 5, 0.4, 5, stone); P.drum(0, -1.7, 0, 4.2, 1.3, 4.2, dark, 0.4); P.spike(0, -1.6, 0, 3.2, 3.8, tone(dark, 0.8));
  const D = P.at(-0.3, 0, -0.3, FRONT);
  for (const u of [-1.05, 1.05]) D.box(u, 0, 0, 0.36, 3.6, 0.5, tone(paint(door.color), 0.7));
  D.box(0, 3.6, 0, 2.5, 0.36, 0.6, tone(paint(door.color), 0.7)); D.box(0, 0.1, 0, 1.7, 3.5, 0.14, m); D.box(0, 0, 0.9, 1.7, 0.12, 1.2, stone); D.box(0.5, 1.6, 0.12, 0.16, 0.16, 0.12, dark);
  const dx = s.x - from.x, dz = s.z - from.z, t0 = from.r / (Math.abs(dx) + Math.abs(dz)) + 0.03, n = 6;
  for (let i = 0; i < n; i++) { const t = lerp(t0, 0.86, (i + 0.5) / n); if (t < 0.9 && t0 < 0.86) pen(lists, from.x + dx * t, lerp(from.y, s.y, t) - 0.1, from.z + dz * t, Math.atan2(dx, dz), k).box(0, 0, 0, 0.24, 0.12, 0.6, m); }
}
// layers: the ids of the system layers (LAYERS of the flat map) that are drawn. As there, the service
// deck starts switched off.
export function buildMap({ phase = 'night', effects = 'full', layers = ['concourse', 'transit', 'hidden'] } = {}) {
  const ph = PHASES.includes(phase) ? phase : 'night', k = LAMPS[ph], full = effects !== 'low', lists = [[], [], [], []];
  sea(lists, k, ph, effects);
  for (const d of DISTRICTS) {
    const s = spot(d.id), P = pen(lists, s.x, s.y, s.z, TURN, k), rand = random(d.id), base = island(P, d, rand, full);
    P.floor = base.ground; // what a lamp shines on; a landmark with a lawn or a carpet says so
    LANDMARKS[d.id](P, { ...base, rand, full });
  }
  const lines = SERVICES.filter((s) => s.kind !== 'lift'), joined = (s, a, b) => trackOf(s.id, a, b) !== null;
  const on = (id) => layers.includes(id);
  if (on('concourse')) for (const [a, b] of BRIDGES) bridge(lists, k, a, b, (on('transit') ? lines : []).filter((s) => joined(s, a, b)).map((s) => ({ side: -sideOf(a, b), up: RAIL_UP[s.id] })));
  if (on('service')) for (const [a, b] of BRIDGES) serviceDeck(lists, k, a, b);
  if (on('transit')) for (const s of SERVICES) if (s.kind === 'lift') lift(lists, k, s); else rails(lists, k, s);
  if (on('hidden')) for (const d of HIDDEN_DOORS) hiddenDoor(lists, k, d);
  for (const g of GATES) gate(lists, k, g);
  return { lists };
}

// --- What moves or changes ---------------------------------------------------------------------------
// The crew stands in two rows behind the south corner of its island, like pieces on a board.
const PLACES = [[4.6, 0], [4.6, -2.3], [4.6, 2.3], [6.9, 0], [6.9, -2.3], [6.9, 2.3]];
const CREW = { skin: hexRgb('#f2c9a0'), bottom: hexRgb('#2c2750'), hair: hexRgb('#3b2a44'), base: paint('#3a3168'), plain: '#8f86c9' };
const CHOSEN = glow('#ffe7a8'), ALERT = glow('#ffc04d');
// The marks are pale on the flat map; a light that pale is only white here, so its colour is made deeper.
const badge = (hex) => { const m = glow(hex); return { ...m, rgb: m.rgb.map((c) => 0.72 * c ** 2.6) }; };
function pawn(lists, k, person, s, S, i, picked) {
  const [back, aside] = PLACES[i], c = Math.SQRT1_2, P = pen(lists, s.x, s.y, s.z, TURN, k), u = S - (back - aside) * c, v = S - (back + aside) * c;
  const x = s.x + (u - v) * c, z = s.z + (u + v) * c, y = s.y + 0.34, top = hexRgb(/^#[0-9a-f]{6}$/i.test(person.color) ? person.color : CREW.plain);
  P.drum(u, 0, v, 1.5, 0.34, 1.5, picked ? CHOSEN : { ...CREW.base, rgb: CREW.base.rgb.map((n, j) => n * 0.6 + top[j] * 0.3) });
  figure(lists[MESH.box], x, y, z, 0, { ...CREW, top }, 0, 1.7);
  // Someone at work, stuck, in review or waiting has the flat map's mark over the head; someone idle has none.
  const mark = Object.hasOwn(PAWN_BADGE, person.status ?? '') ? PAWN_BADGE[person.status] : null;
  if (mark) P.box(u, 3.9, v, 0.85, 0.85, 0.85, badge(mark));
  if (picked) { P.drum(u, 0, v, 2.3, 0.28, 2.3, tone(CHOSEN, 0.6)); P.spike(u, mark ? 6.1 : 5, v, 0.9, 1.1, CHOSEN); }
  return { id: person.id, x, y, z };
}
// A ring of light round the edge of the chosen island.
function ring(lists, k, id) {
  const s = spot(id), S = half(id);
  for (let i = 0; i < 4; i++) {
    const E = pen(lists, s.x, s.y, s.z, TURN + i * Q, k);
    E.box(0, -1.36, S + 0.5, S * 2 + 1.5, 0.36, 0.5, CHOSEN); E.box(0, 0, S - 0.66, S * 2 - 1.6, 0.1, 0.22, CHOSEN);
    E.box(S + 0.5, -1.5, S + 0.5, 0.9, 0.7, 0.9, CHOSEN); E.box(S + 0.5, -0.8, S + 0.5, 0.26, 3, 0.26, tone(CHOSEN, 0.8));
  }
}
function beacon(lists, k, id, beat) {
  const s = spot(id), S = half(id), B = pen(lists, s.x, s.y, s.z, TURN, k * lerp(0.6, 1.25, beat)).at(-S + 1.15, 0, S - 1.15), w = lerp(1.2, 1.5, beat);
  B.drum(0, 0, 0, 1.4, 0.4, 1.4, IRON); B.box(0, 0.4, 0, 0.3, 5.4, 0.3, IRON); B.box(0, 2.6, 0, 0.42, 0.4, 0.42, ALERT); B.box(0, 4, 0, 0.42, 0.4, 0.42, ALERT);
  B.spike(0, 6.9, 0, w, w * 0.9, ALERT); B.cone(0, 6.9, 0, w, w * 0.9, w, ALERT);
}
// The cube over the Nexus: a block of light held by a white frame.
function cube(lists, k, time) {
  const s = spot('nexus'), { u, v, h, size } = CUBE, C = pen(lists, s.x, s.y, s.z, TURN, k).at(u, h + Math.sin(time * 0.7) * 0.22, v, 0.5 + time * 0.3), e = size / 2;
  C.box(0, 0, 0, size, size, size, glow('#7ff0ff', 0.9));
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) C.box(a * e, -0.1, b * e, 0.36, size + 0.2, 0.36, WHITE);
  for (const y of [-0.14, size - 0.2]) for (const t of [-1, 1]) { C.box(0, y, t * e, size - 0.3, 0.34, 0.34, WHITE); C.box(t * e, y, 0, 0.34, 0.34, size - 0.3, WHITE); }
}
const CAR = { floor: paint('#2b2550'), roof: paint('#f3efff'), front: glow('#fff3cf'), back: glow('#ff6a6a', 0.8) };
const COUPLED = 3.9; // from the middle of one car to the middle of the next
// The train of the ride the state holds: three cars on the rail, or the cabin under its cable. Its
// windows take the colour of the district ahead, as on the flat map.
function train(lists, k, ride) {
  const service = SERVICES.find((s) => s.id === (ride?.service?.id ?? ride?.service)), way = service && trackOf(service.id, ride.from, ride.to);
  if (!way) return;
  const p = Math.min(1, Math.max(0, Number.isFinite(ride.p) ? ride.p : 0)), at = p * lengthOf(way), line = paint(service.color), next = DISTRICTS.find((d) => d.id === (ride.ahead ?? ride.to)) ?? DISTRICTS.find((d) => d.id === ride.to), window = glow(next.color, 1);
  if (service.kind === 'lift') {
    const { x, y, z, yaw } = along(way, at), C = pen(lists, x, y, z, yaw, k);
    C.box(0, 0, 0, 2.2, 0.3, 2.5, CAR.floor); C.box(0, 0.3, 0, 2.1, 2.1, 2.4, line); C.box(0, 1.05, 0, 2.2, 0.8, 2.1, window); C.box(0, 1.05, 0, 1.8, 0.8, 2.5, window); C.box(0, 2.4, 0, 2.3, 0.26, 2.6, CAR.roof); C.gable(0, 2.66, 0, 1.6, 0.4, 2, CAR.roof);
    C.box(0, 3, 0, 0.24, HANG - 3, 0.24, IRON); C.box(0, HANG - 0.1, 0, 1.4, 0.24, 0.9, CAR.floor); C.box(0, 0.5, 1.22, 0.9, 0.22, 0.12, CAR.front);
    return;
  }
  for (const i of [-1, 0, 1]) {
    const { x, y, z, yaw } = along(way, at + i * COUPLED), C = pen(lists, x, y, z, yaw, k);
    C.box(0, 0, 0, 0.9, 0.42, 2.9, CAR.floor); C.box(0, 0.36, 0, 1.6, 1.5, 3.5, line); C.box(0, 1.0, 0, 1.68, 0.6, 3.1, window); C.box(0, 0.52, 0, 1.66, 0.16, 3.54, CAR.roof); C.box(0, 1.86, 0, 1.4, 0.24, 3.3, CAR.roof); C.box(0, 2.1, 0, 0.7, 0.2, 1.3, CAR.floor);
    if (i < 1) C.box(0, 0.5, COUPLED / 2, 1.1, 1.1, 0.8, CAR.floor);
    if (i === 1) { C.gable(0, 0.4, 1.75, 1.5, 1.2, 1.3, line); C.box(0, 0.62, 2.0, 1.1, 0.24, 0.5, CAR.front); C.box(0, 1.1, 1.74, 1.2, 0.5, 0.2, window); }
    if (i === -1) C.box(0, 0.62, -1.76, 1.1, 0.22, 0.14, CAR.back);
  }
}
// What the case of the silver ticket leaves beside the southern bridge: a strip, the market, a garden.
function caseIsle(lists, k, mark) {
  if (!['silver', 'market', 'garden'].includes(mark)) return;
  const a = spot('botanical'), b = spot('hypernet'), yaw = Math.atan2(b.x - a.x, b.z - a.z), P = pen(lists, CASE_AT[0] / 4, (a.y + b.y) / 2 - 0.3, CASE_AT[1] / 2, yaw, k), dark = paint('#3a3152');
  if (mark === 'silver') { P.box(0, -0.4, 0, 2, 0.4, 10, dark); P.box(0, 0, 0, 1.4, 0.16, 9.6, glow('#dfe6f5', 0.9)); P.box(0, 0.1, 0, 0.4, 0.14, 9.2, glow('#ffffff')); return; }
  const plot = mark === 'garden', T = P.at(0, 0, 0, TURN - yaw), top = plot ? paint('#3f9a62') : paint('#544a78');
  T.box(0, -0.6, 0, 6.6, 0.6, 6.6, plot ? SOIL : dark); T.box(0, 0, 0, 6, 0.12, 6, top); T.drum(0, -2.2, 0, 5.4, 1.7, 5.4, tone(dark, 1.3), 0.3); T.spike(0, -2.1, 0, 4.4, 4.4, dark);
  for (let i = 0; i < 4; i++) T.at(0, 0, 0, i * Q).box(0, 0, 3.12, 5.6, 0.14, 0.18, plot ? glow('#9fe0b4') : glow('#ff6fd8', 0.7));
  if (plot) { tree(T, -1.5, -1.4, 3.6, LEAF, 0); tree(T, 1.6, -1.2, 3, LEAF_LIGHT, 1); bench(T, 0.6, 1.4, FRONT); bush(T, -1.8, 1.6, 1.1, LEAF_LIGHT); return; }
  for (const [u, v, c] of [[-1.7, -0.6, '#ff6fd8'], [0.4, -1.7, '#ffd27a'], [1.6, 0.8, '#7fe9ff']]) { T.box(u, 0, v, 1.7, 1, 1.1, WOOD, 0.1); T.box(u, 1, v, 1.5, 0.24, 0.9, glow(c, 0.8), 0.1); T.gable(u, 2.1, v, 2.1, 0.6, 1.7, paint(c), 0.1); for (const t of [-0.85, 0.85]) T.box(u + t, 0, v, 0.12, 2.1, 0.12, IRON, 0.1); }
  lamp(T, -1.6, 1.9, WARM, 2.6);
}
export function buildLive({ crew, picked = null, selected = null, alerts, ride = null, caseMark = null, time = 0, still = false } = {}) {
  const lists = [[], [], [], []], pawns = [], k = 0.75, now = still || !Number.isFinite(time) ? 0 : time, here = new Map();
  for (const person of crew ?? []) {
    const s = person && spot(person.district), i = here.get(person?.district) ?? 0;
    if (!s || i >= PAWN_MAX) continue;
    here.set(person.district, i + 1);
    pawns.push(pawn(lists, k, person, s, half(person.district), i, picked !== null && person.id === picked));
  }
  if (spot(selected)) ring(lists, k, selected);
  for (const id of new Set(alerts ?? [])) if (spot(id)) beacon(lists, k, id, still ? 1 : 0.5 + 0.5 * Math.sin(now * 2.2));
  cube(lists, k, now);
  train(lists, k, ride);
  caseIsle(lists, k, caseMark);
  return { lists, pawns };
}

// --- Light ------------------------------------------------------------------------------------------
// A low warm sun from the front left and the violet of the sky from everywhere else.
const SKIES = {
  night: { sun: [-0.62, 0.66, 0.42], sunColor: [0.5, 0.5, 0.74], ambient: [0.42, 0.38, 0.6], fog: '#2f2160', zenith: '#0b0824', fogDensity: 0.00095, night: 1 },
  dawn: { sun: [-0.72, 0.5, 0.4], sunColor: [0.72, 0.52, 0.46], ambient: [0.5, 0.44, 0.58], fog: '#c79bb8', zenith: '#5b5aa6', fogDensity: 0.0009, night: 0.3 },
  day: { sun: [-0.55, 0.74, 0.4], sunColor: [0.68, 0.62, 0.5], ambient: [0.5, 0.49, 0.62], fog: '#c3b3e8', zenith: '#7b86d8', fogDensity: 0.0008, night: 0.06 },
  dusk: { sun: [-0.8, 0.42, 0.42], sunColor: [0.92, 0.54, 0.36], ambient: [0.44, 0.35, 0.5], fog: '#7c4a78', zenith: '#2b1b52', fogDensity: 0.0009, night: 0.75 },
};
export function skyFor(phase) {
  const s = SKIES[phase] ?? SKIES.night, l = Math.hypot(...s.sun);
  return { sun: s.sun.map((c) => c / l), sunColor: [...s.sunColor], ambient: [...s.ambient], fog: hexRgb(s.fog), zenith: hexRgb(s.zenith), fogDensity: s.fogDensity, night: s.night, wet: 0 };
}
