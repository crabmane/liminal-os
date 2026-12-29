// A room as its owner furnished it. interior() makes a room from its building and spaces.mjs adds
// its doors; this file lays the owner's changes over that: generated pieces taken out and pieces
// of the kit stood in. It is pure like the rest: the same room and the same changes give the same
// room. Two things never change, whatever is asked: a door, and the chair or bench an agent's seat
// is on. And a furnished room has to stay a room one can use: the way in, every door, the
// terminal and every seat must still be reached on foot.
import { part, hits, collide } from './kit.mjs';

const WALKER = 0.45;     // the walker's radius, as roomSolid has it
const POINT_REACH = 1.2; // how near the walker has to get to the terminal (well inside interior.mjs REACH)
const DOOR_REACH = 0.5;  // and to a door: the walker stands in it, so nothing may stand in front of one
const SEAT_REACH = 1.1;  // and to a seat

// The name a generated piece goes by in the saved city: its part and where it stands.
export const partKey = (p) => `${p.part}@${p.x},${p.z}`;

// Why a generated piece stays whatever the owner asks: 'door', 'seat', or null when it may go.
export function fixedPiece(room, p) {
  if (p.own) return null;
  if (p.part === 'door_frame') return 'door';
  if (!p.y && room.seats.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 0.3)) return 'seat';
  return null;
}

// The room with an owner's changes laid over it. edit is { added, removed } or nothing.
export function furnish(room, edit) {
  if (!edit) return room;
  const gone = new Set(edit.removed ?? []), kept = [], taken = [];
  for (const p of room.parts) (gone.has(partKey(p)) && !fixedPiece(room, p) ? taken : kept).push(p);
  // What stood on a piece that was taken out goes with it: the terminal on a desk.
  const parts = kept.filter((p) => !(p.y > 0 && taken.some((t) => !t.y && hits(t.part, t.x, t.z, t.rot, p.x, p.z, 0))));
  for (const f of edit.added ?? []) parts.push({ part: f.part, x: f.x, z: f.z, rot: f.rot ?? 0, y: 0, own: f.id });
  return { ...room, parts };
}

// Every piece of a room as a list an owner can act on. ref is what the store takes: the id of a
// piece the owner placed, or the key of a generated one.
export function roomPieces(room) {
  return room.parts.map((p) => ({ ref: p.own ?? partKey(p), part: p.part, name: part(p.part)?.name ?? p.part, x: p.x, z: p.z, rot: p.rot ?? 0, own: !!p.own, raised: p.y > 0, fixed: fixedPiece(room, p) }));
}

// The footprint of a piece on the floor: boxes [x0, z0, x1, z1], or a circle [x, z, r] for a round part.
function footprint(p) {
  const k = part(p.part);
  if (!k) return { boxes: [], round: null };
  return k.round ? { boxes: [], round: [p.x, p.z, k.round] } : { boxes: collide(p.part, p.x, p.z, p.rot ?? 0), round: null };
}
function solidOf(room) {
  const boxes = [], rounds = [];
  for (const p of room.parts) { if (p.y) continue; const f = footprint(p); boxes.push(...f.boxes); if (f.round) rounds.push(f.round); }
  return (x, z, r = WALKER) => {
    if (x - r < 0 || x + r > room.w || z - r < 0 || z + r > room.d) return true;
    for (const [x0, z0, x1, z1] of boxes) if (x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1) return true;
    for (const [cx, cz, cr] of rounds) if ((x - cx) * (x - cx) + (z - cz) * (z - cz) < (cr + r) * (cr + r)) return true;
    return false;
  };
}

// Where a walker who comes in by the street door can get to: the ids of the points in reach, and
// which seats are. A flood over a grid of `step` metres, with the walker's own width.
export function roomReach(room, step = 0.3) {
  const solid = solidOf(room), key = (i, j) => i * 4096 + j, start = [Math.round(room.spawn.x / step), Math.round(room.spawn.z / step)];
  const points = new Set(), seats = new Set();
  if (solid(room.spawn.x, room.spawn.z)) return { entry: false, points, seats, cells: 0 };
  const seen = new Set([key(start[0], start[1])]), queue = [start];
  for (let n = 0; n < queue.length; n++) {
    const [i, j] = queue[n], x = i * step, z = j * step;
    for (const p of room.points) if (!points.has(p.id) && Math.hypot(p.x - x, p.z - z) <= (p.kind === 'app' ? POINT_REACH : DOOR_REACH)) points.add(p.id);
    room.seats.forEach((s, at) => { if (!seats.has(at) && Math.hypot(s.x - x, s.z - z) <= SEAT_REACH) seats.add(at); });
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj, k = key(a, b);
      if (a < 0 || b < 0 || seen.has(k) || solid(a * step, b * step)) continue;
      seen.add(k); queue.push([a, b]);
    }
  }
  return { entry: true, points, seats, cells: queue.length };
}

// A furnished room that can no longer be used is refused in words. plain is the same room as it
// was generated; whatever could be reached in it has to be reached still. Nothing is returned for
// a room that passes.
export function checkFurnished(plain, room) {
  const was = roomReach(plain), now = roomReach(room);
  if (was.entry && !now.entry) throw Error('That would stand in the doorway. The way in stays clear.');
  const cut = room.points.find((p) => was.points.has(p.id) && !now.points.has(p.id));
  if (cut) throw Error(`That would block the way to “${cut.label}”. Every door and the terminal stay in reach.`);
  for (const seat of was.seats) if (!now.seats.has(seat)) throw Error('That would block the way to a seat. Every seat stays in reach.');
}

// Whether a piece the owner wants to stand somewhere fits: inside the walls, and on free floor.
// others are the room's parts without the piece itself.
export function checkPiece(room, piece, others = room.parts) {
  const mine = footprint(piece), eps = 0.02;
  const inside = ([x0, z0, x1, z1]) => x0 >= -eps && z0 >= -eps && x1 <= room.w + eps && z1 <= room.d + eps;
  const bound = mine.round ? [[mine.round[0] - mine.round[2], mine.round[1] - mine.round[2], mine.round[0] + mine.round[2], mine.round[1] + mine.round[2]]] : mine.boxes;
  if (!bound.every(inside)) throw Error('That would stand in a wall. A piece of furniture stays inside the room.');
  const touch = (a, b) => a[0] < b[2] - eps && b[0] < a[2] - eps && a[1] < b[3] - eps && b[1] < a[3] - eps;
  for (const o of others) {
    if (o.y) continue;
    const f = footprint(o), theirs = f.round ? [[f.round[0] - f.round[2], f.round[1] - f.round[2], f.round[0] + f.round[2], f.round[1] + f.round[2]]] : f.boxes;
    if (bound.some((a) => theirs.some((b) => touch(a, b)))) throw Error(`${part(o.part)?.name ?? 'Something'} already stands there.`);
  }
}
