// The patterns of the walls and the floor and the scene outside a window, as flat rectangles both
// views draw: [u, v, su, sv, colour, glow]. u and v are the lower left corner in metres, u along the
// surface and v up it (or, for a floor, towards the near wall). Pure: the same finish gives the same list.
export const tone = (hex, k) => '#' + [1, 3, 5].map((i) => Math.min(255, Math.max(0, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('');
// A small number that is always the same for the same place, 0 to 1.
export const grain = (i, j = 0, k = 0) => { const s = Math.sin(i * 12.9898 + j * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };

export function wallRects(finish, length, height) { return [[0, 0, length, height, finish.a, false]]; }
export function floorRects(finish, w, d) {
  const out = [], wide = 0.25;
  for (let i = 0; i * wide < w; i++) for (let z = -grain(i) * 1.6, j = 0; z < d; z += 1.6, j++) { const z0 = Math.max(0, z), z1 = Math.min(d, z + 1.6); if (z1 > z0) out.push([i * wide, z0, Math.min(wide, w - i * wide), z1 - z0, tone(grain(i, j) > 0.5 ? finish.a : finish.b, 0.94 + 0.12 * grain(i, j, 1)), false]); }
  return out;
}
export function viewRects(view, w, h, seed = 0) { return [[0, 0, w, h, '#1b2140', true]]; }
