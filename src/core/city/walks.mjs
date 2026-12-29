// How a character gets from where it was to where its recorded state puts it now.
// A walk is scenery between two recorded states: it begins when the state changes, ends at the new
// place, and is never a state of its own. Nothing here reads or writes anything; it is geometry.
import { interior, roomSolid } from './interior.mjs';

export const WALK_PACE = 1.5;   // metres a second
export const WALK_LIMIT = 140;  // the longest way walked on the street; a farther move is a cut
const BUDGET = 8000;            // grid cells looked at before a search gives up

const keyOf = (p) => `${p.space}|${p.buildingId}|${p.x}|${p.z}|${p.seated ? 1 : 0}`;
export const samePlace = (a, b) => !!a && !!b && keyOf(a) === keyOf(b);

// A way from one point to another that keeps clear of whatever solid(x, z) names, over a grid of
// `step` metres. box is [x0, z0, x1, z1]; without one the search stays within `pad` metres of the
// two points. Returns the points to walk through (the first is `from`, the last is `to`), or null
// when there is no way inside the box or the search budget. The two ends may stand in something
// (a seat at a desk, a spot against a wall); everything between them is clear.
export function pathOn(solid, from, to, { step = 1, pad = 10, box = null, budget = BUDGET } = {}) {
  const x0 = box ? box[0] : Math.min(from[0], to[0]) - pad, z0 = box ? box[1] : Math.min(from[1], to[1]) - pad;
  const x1 = box ? box[2] : Math.max(from[0], to[0]) + pad, z1 = box ? box[3] : Math.max(from[1], to[1]) + pad;
  const cols = Math.max(1, Math.round((x1 - x0) / step)) + 1, rows = Math.max(1, Math.round((z1 - z0) / step)) + 1;
  if (cols * rows > 400000) return null;
  const cell = (p) => [Math.min(cols - 1, Math.max(0, Math.round((p[0] - x0) / step))), Math.min(rows - 1, Math.max(0, Math.round((p[1] - z0) / step)))];
  const [si, sj] = cell(from), [gi, gj] = cell(to), start = sj * cols + si, goal = gj * cols + gi;
  if (start === goal) return [from, to];
  const blocked = new Map();
  const free = (i, j) => {
    const n = j * cols + i;
    if (n === start || n === goal) return true;
    let b = blocked.get(n);
    if (b === undefined) { b = !!solid(x0 + i * step, z0 + j * step); blocked.set(n, b); }
    return !b;
  };
  const h = (i, j) => { const dx = Math.abs(i - gi), dz = Math.abs(j - gj); return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz); };
  // A small binary heap of [f, node].
  const heap = [], cost = new Map([[start, 0]]), came = new Map(), done = new Set();
  const push = (f, n) => { heap.push([f, n]); let k = heap.length - 1; while (k > 0) { const up = (k - 1) >> 1; if (heap[up][0] <= heap[k][0]) break; [heap[up], heap[k]] = [heap[k], heap[up]]; k = up; } };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } }
    return top;
  };
  push(h(si, sj), start);
  let looked = 0;
  while (heap.length) {
    const [, n] = pop();
    if (done.has(n)) continue;
    done.add(n);
    if (n === goal) {
      const cells = [];
      for (let at = goal; at !== undefined; at = came.get(at)) cells.push(at);
      cells.reverse();
      const points = cells.map((c) => [x0 + (c % cols) * step, z0 + Math.floor(c / cols) * step]);
      points[0] = [from[0], from[1]]; points[points.length - 1] = [to[0], to[1]];
      return straighten(points);
    }
    if (++looked > budget) return null;
    const i = n % cols, j = Math.floor(n / cols), g = cost.get(n);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= cols || b >= rows || !free(a, b)) continue;
      // No cutting a corner between two solids.
      if (di && dj && (!free(i + di, j) || !free(i, j + dj))) continue;
      const m = b * cols + a, ng = g + (di && dj ? 1.4142 : 1);
      if (ng < (cost.get(m) ?? Infinity)) { cost.set(m, ng); came.set(m, n); push(ng + h(a, b), m); }
    }
  }
  return null;
}
// Points in a straight line with their neighbours are dropped, so a way is its corners.
function straighten(points) {
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = out[out.length - 1], b = points[i], c = points[i + 1];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) > 1e-9) out.push(b);
  }
  out.push(points[points.length - 1]);
  return out;
}

// The spot on the walk just outside a building's door.
export function doorStep(building) {
  const out = building.rot === 0 ? [0, 1] : building.rot === 2 ? [0, -1] : building.rot === 1 ? [-1, 0] : [1, 0];
  return [building.door[0] + out[0] * 0.9, building.door[1] + out[1] * 0.9];
}
const length = (points) => { let n = 0; for (let i = 1; i < points.length; i++) n += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); return n; };

// The way from one place to another as legs, each in one space:
//   [{ space: 'street' | 'room', buildingId, points: [[x, z], ...], metres }]
// A room's points are in that room's own coordinates, as people's places are. prev and next are
// places as peopleOf gives them. building(id) returns a building of the city; streetSolid(x, z)
// says whether something stands there on the street. Returns null when there is nothing to walk
// (the same place), when a building is unknown, or when the street part is too far or has no way:
// the character is then simply at its new place, as before.
export function walkBetween(prev, next, { building, streetSolid, room = interior }) {
  if (!prev || !next || samePlace(prev, next)) return null;
  const a = building(prev.buildingId), b = building(next.buildingId);
  if (!a || !b) return null;
  const legs = [];
  const inRoom = (of, from, to) => {
    const r = room(of);
    if (!r) return;
    const points = pathOn((x, z) => roomSolid(r, x, z, 0.3), from, to, { step: 0.5, box: [0, 0, r.w, r.d] }) ?? [from, to];
    legs.push({ space: 'room', buildingId: of.id, points, metres: length(points) });
  };
  const exitOf = (of) => { const p = room(of)?.points.find((x) => x.kind === 'exit'); return p ? [p.x, p.z] : null; };
  const onStreet = (from, to) => {
    const far = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (far < 0.05) return true;
    if (far > WALK_LIMIT) return false;
    const points = pathOn(streetSolid, from, to, { step: 1, pad: 14 });
    if (!points) return false;
    legs.push({ space: 'street', buildingId: null, points, metres: length(points) });
    return true;
  };
  let at = [prev.x, prev.z];
  // Within one room: another pose on the same spot (sitting, then standing) is no walk at all, and
  // another spot is walked across the room, not out by the door and in again.
  if (prev.space === 'room' && next.space === 'room' && prev.buildingId === next.buildingId) {
    if (Math.hypot(next.x - prev.x, next.z - prev.z) < 0.05) return null;
    inRoom(a, at, [next.x, next.z]);
    return legs.length ? legs : null;
  }
  if (prev.space === 'room') { const exit = exitOf(a); if (!exit) return null; inRoom(a, at, exit); at = doorStep(a); }
  if (next.space === 'room') {
    const exit = exitOf(b);
    if (!exit) return null;
    if (!onStreet(at, doorStep(b))) return null;
    inRoom(b, exit, [next.x, next.z]);
  } else if (!onStreet(at, [next.x, next.z])) return null;
  return legs.length ? legs : null;
}
export const walkLength = (legs) => legs.reduce((n, l) => n + l.metres, 0);

// Where a walker is after `metres` along its legs: { space, buildingId, x, z, yaw, done }.
// yaw is the way it faces, as a place's yaw is. Past the end it stands at the last point.
export function walkAt(legs, metres) {
  let left = Math.max(0, metres);
  for (let n = 0; n < legs.length; n++) {
    const leg = legs[n];
    if (left > leg.metres && n < legs.length - 1) { left -= leg.metres; continue; }
    const p = leg.points;
    for (let i = 1; i < p.length; i++) {
      const dx = p[i][0] - p[i - 1][0], dz = p[i][1] - p[i - 1][1], d = Math.hypot(dx, dz);
      if (left <= d || i === p.length - 1) {
        const t = d ? Math.min(1, left / d) : 1;
        return { space: leg.space, buildingId: leg.buildingId, x: p[i - 1][0] + dx * t, z: p[i - 1][1] + dz * t, yaw: Math.atan2(dx, -dz), done: n === legs.length - 1 && i === p.length - 1 && left >= d };
      }
      left -= d;
    }
    return { space: leg.space, buildingId: leg.buildingId, x: p[0][0], z: p[0][1], yaw: 0, done: n === legs.length - 1 };
  }
  return null;
}
