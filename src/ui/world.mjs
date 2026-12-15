// One continuous station: the hand-built atrium at the origin and generated wings tiled
// around its east and south sides. Geometry, walking rules and the overseer camera; no DOM.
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

// The overseer camera: a focus tile at the centre of the 720 by 460 frame, and a zoom. HOME
// frames the atrium exactly as the station has always been drawn, so it needs no transform.
export const HOME = Object.freeze([39 / 7, 39 / 7]);
export const ZOOM = Object.freeze({ min: 0.6, max: 2.25 });
export const clampZoom = (z) => Math.min(ZOOM.max, Math.max(ZOOM.min, Number.isFinite(z) ? z : 1));
const REACH = ORIGIN[0] + (MAX_WING + 1) * SIZE;
export const clampFocus = ([x, y]) => [Math.min(REACH, Math.max(-REACH, +x || 0)), Math.min(REACH, Math.max(-REACH, +y || 0))];
// The world-pixel rectangle a camera shows; `pad` adds frame pixels round the 720 by 460 frame
// (a window wider or taller than the frame shows that much more of the world).
export function frameOf(focus = HOME, zoom = 1, pad = [0, 0]) {
  const z = clampZoom(zoom), [a, b] = iso(...focus);
  const width = (VIEW[0] + 2 * pad[0]) / z, height = (VIEW[1] + 2 * pad[1]) / z;
  return { left: a - width / 2, top: b - height / 2, width, height };
}
// A drag or key press moves the picture by (dx, dy) frame pixels; this is the focus tile after it.
export function panBy([x, y], dx, dy, zoom = 1) {
  const z = clampZoom(zoom), d = -dx / z / 28, s = -dy / z / 14;
  return clampFocus([x + (s + d) / 2, y + (s - d) / 2]);
}
// The tile under a point of the frame, for a camera at `focus` and `zoom`.
export function tileAt(focus, zoom, px, py) {
  const z = clampZoom(zoom), [a, b] = iso(...focus);
  const d = (a + (px - VIEW[0] / 2) / z - 360) / 28, s = (b + (py - VIEW[1] / 2) / z - 74) / 14;
  return [Math.floor((s + d) / 2), Math.floor((s - d) / 2)];
}

// Wings whose diamond touches the camera frame (a frameOf rectangle, or the top-left corner of a
// 720 by 460 frame) grown by `margin` pixels, back to front.
export function wingsInView(camera, margin = 0) {
  const r = Array.isArray(camera) ? { left: camera[0], top: camera[1], width: VIEW[0], height: VIEW[1] } : camera;
  const left = r.left - margin, right = r.left + r.width + margin;
  const top = r.top - margin, bottom = r.top + r.height + margin;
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
