// One continuous station: the hand-built atrium at the origin and generated wings tiled
// around its east and south sides. Geometry, walking rules and the follow camera; no DOM.
import { SIZE, createChunk } from './expedition.mjs';
import { inHood, hoodChunk } from './neighborhood.mjs';

export const ATRIUM = 12;                      // the atrium owns tiles 0..11 on both axes
// World tile of wing (0,0), local tile (0,0). Its west gate lands on (12,8), the tile
// east of the Passage Gate, so the gate is a real doorway.
export const ORIGIN = Object.freeze([12, 5]);
export const VIEW = Object.freeze([720, 460]);
const MAX_WING = 4096;
const WIDE = SIZE * 28, TALL = SIZE * 14;      // half extents of one wing's diamond on screen
export const iso = (x, y, z = 0) => [360 + 28 * (x - y), 74 + 14 * (x + y) - z];

const whole = (x, y) => Number.isSafeInteger(x) && Number.isSafeInteger(y);
export const inAtrium = (x, y) => whole(x, y) && x >= 0 && y >= 0 && x < ATRIUM && y < ATRIUM;
// Wings never reach north-west of the atrium's far corner: the dome is drawn there.
export const wingExists = (cx, cy) => whole(cx, cy) &&
  Math.abs(cx) <= MAX_WING && Math.abs(cy) <= MAX_WING && (cx >= 0 || cy >= 1);
// A building stands on the 2 by 2 block south-east of a wing's crossing. The crossing, the
// four gates and the nook stay open, so a building never cuts a wing off from its neighbours.
export const FOOTPRINT = Object.freeze([4, 4, 2]);
export const inFootprint = (x, y) => x >= FOOTPRINT[0] && y >= FOOTPRINT[1] && x < FOOTPRINT[0] + FOOTPRINT[2] && y < FOOTPRINT[1] + FOOTPRINT[2];
export const tileOf = (cx, cy, x = 0, y = 0) => [ORIGIN[0] + cx * SIZE + x, ORIGIN[1] + cy * SIZE + y];
export function locate(x, y) {
  if (!whole(x, y) || (x < ATRIUM && y < ATRIUM)) return null;
  const cx = Math.floor((x - ORIGIN[0]) / SIZE), cy = Math.floor((y - ORIGIN[1]) / SIZE);
  if (!wingExists(cx, cy)) return null;
  return { cx, cy, x: x - ORIGIN[0] - cx * SIZE, y: y - ORIGIN[1] - cy * SIZE, hub: cx === 0 && cy === 0, hood: inHood(cx, cy) };
}

// `atrium(x, y)` answers for the hand-built floor; the four wing slots south of it hold the
// hand-built Crew Neighborhood, the same in every world; every other tile comes from the seeded wings.
// `building(cx, cy)` answers whether the owner has built in that wing; its footprint is not walkable.
export function openWorld({ seed = 'after-hours', worldId = 'local', atrium = () => false, building = () => false } = {}) {
  const wings = new Map();
  const wing = (cx, cy) => {
    if (inHood(cx, cy)) return hoodChunk(cx, cy);
    const id = cx + ':' + cy;
    let found = wings.get(id);
    if (!found) {
      if (wings.size >= 1024) wings.clear();
      found = createChunk(seed, cx, cy, worldId);
      wings.set(id, found);
    }
    return found;
  };
  const walkable = (x, y) => {
    if (inAtrium(x, y)) return !!atrium(x, y);
    const at = locate(x, y);
    if (at && !at.hub && !at.hood && inFootprint(at.x, at.y) && building(at.cx, at.cy)) return false;
    return !!at && wing(at.cx, at.cy).grid[at.y][at.x];
  };
  // Shortest four-way route, searched inside a box around both ends so one click can
  // never search the whole station. Returns the steps after `from`, or [] when there is none.
  const path = (from, to, reach = 2 * SIZE) => {
    if (!walkable(...from) || !walkable(...to)) return [];
    const x0 = Math.min(from[0], to[0]) - reach, y0 = Math.min(from[1], to[1]) - reach;
    const w = Math.abs(from[0] - to[0]) + 2 * reach + 1, h = Math.abs(from[1] - to[1]) + 2 * reach + 1;
    if (w * h > 40000) return [];
    const at = (x, y) => (y - y0) * w + (x - x0);
    const want = at(...to), came = new Map([[at(...from), -1]]), queue = [from];
    for (let i = 0; i < queue.length; i++) {
      const [x, y] = queue[i], here = at(x, y);
      if (here === want) {
        const trail = [];
        for (let n = here; came.get(n) !== -1; n = came.get(n)) trail.unshift([x0 + n % w, y0 + Math.floor(n / w)]);
        return trail;
      }
      for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (a < x0 || b < y0 || a >= x0 + w || b >= y0 + h || came.has(at(a, b)) || !walkable(a, b)) continue;
        came.set(at(a, b), here);
        queue.push([a, b]);
      }
    }
    return [];
  };
  return { seed, worldId, key: worldId + '\n' + seed, wing, walkable, path, building };
}

// The classic framing holds while the walker is inside the atrium. Outside, the view follows
// with a dead zone, so a short walk does not scroll the whole station.
const ZONE = Object.freeze([260, 170, 460, 300]);
export function cameraFor(x, y, previous = [0, 0]) {
  if (inAtrium(x, y)) return [0, 0];
  const [a, b] = iso(x + .5, y + .5);
  const sx = a - previous[0], sy = b - previous[1];
  return [previous[0] + (sx < ZONE[0] ? sx - ZONE[0] : sx > ZONE[2] ? sx - ZONE[2] : 0),
    previous[1] + (sy < ZONE[1] ? sy - ZONE[1] : sy > ZONE[3] ? sy - ZONE[3] : 0)];
}

// Wings whose diamond touches the camera frame grown by `margin` pixels, back to front.
export function wingsInView(camera, margin = 0) {
  const left = camera[0] - margin, right = camera[0] + VIEW[0] + margin;
  const top = camera[1] - margin, bottom = camera[1] + VIEW[1] + margin;
  const tile = (sx, sy) => { const d = (sx - 360) / 28, s = (sy - 74) / 14; return [(s + d) / 2, (s - d) / 2]; };
  const corners = [tile(left, top), tile(right, top), tile(left, bottom), tile(right, bottom)];
  const span = (axis) => corners.map((c) => Math.floor((c[axis] - ORIGIN[axis]) / SIZE));
  const cols = span(0), rows = span(1), found = [];
  for (let cy = Math.min(...rows); cy <= Math.max(...rows); cy++) {
    for (let cx = Math.min(...cols); cx <= Math.max(...cols); cx++) {
      if (!wingExists(cx, cy)) continue;
      const [x, y] = tileOf(cx, cy), [mx, my] = iso(x + SIZE / 2, y + SIZE / 2);
      const px = Math.max(left, Math.min(right, mx)), py = Math.max(top, Math.min(bottom, my));
      if (Math.abs(px - mx) / WIDE + Math.abs(py - my) / TALL <= 1) found.push([cx, cy]);
    }
  }
  return found.sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]) || a[0] - b[0]);
}
