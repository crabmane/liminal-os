// Everything that can stand in the owner's room: original low-poly furniture, each piece made of the
// four unit solids of the city (src/core/city/meshes.mjs), plus the finishes, the light and what lies
// outside the windows. One table, read by the 2D view, the 3D view and the checks. Data only.
//
// A piece's origin is the centre of its base; +y is up and its front faces +z (south), in metres.
// A solid is [mesh, x, y, z, sx, sy, sz, colour, kind]: the base centre of the solid inside the piece,
// its size, a "#rrggbb" or a "$slot" the owner can recolour, and an optional kind ('glow' is lit when
// the piece is on, 'water'). A wedge has its ridge along x. Ids never change once shipped: saved rooms
// refer to them.
//
// sits:   'floor' (default), 'rug' (flat, under everything), 'top' (small: rests on a desk, a shelf or
//         the floor), 'wall' (hangs on a wall, back flat against it) or 'ceiling' (hangs down).
// tops:   surfaces small things rest on: [x, z, w, d, height].
// feet:   what stops the owner walking: [x, z, w, d]; the whole footprint unless given.
// use:    what the owner can do with it. switch: it can be turned on and off. light: [x, y, z, reach, strength].
// text:   a board to write on, picture: a face that shows one of the owner's pictures, pane: a window's
//         glass; each { x, y, z, w, h } is a rectangle that faces +z, x and y its lower middle.
const P = (id, group, name, size, solids, extra = {}) => {
  const sits = extra.sits ?? 'floor';
  return Object.freeze({ id, group, name, size: Object.freeze(size), solids: Object.freeze(solids.map((s) => Object.freeze(s))), colors: Object.freeze(extra.colors ?? {}), sits,
    tops: Object.freeze((extra.tops ?? []).map((t) => Object.freeze(t))), blocks: extra.blocks ?? (sits === 'floor' && size[1] > 0.3), feet: Object.freeze((extra.feet ?? [[0, 0, size[0], size[2]]]).map((f) => Object.freeze(f))),
    use: extra.use ?? null, switch: !!extra.switch, on: extra.on ?? !!extra.switch, seat: extra.seat ? Object.freeze(extra.seat) : null, light: extra.light ? Object.freeze(extra.light) : null,
    text: extra.text ? Object.freeze(extra.text) : null, picture: extra.picture ? Object.freeze(extra.picture) : null, pane: extra.pane ? Object.freeze(extra.pane) : null, y: extra.y ?? null, find: extra.find ?? '' });
};
export const GROUPS = Object.freeze([['beds', 'Beds'], ['seats', 'Seats'], ['tables', 'Desks and tables'], ['storage', 'Shelves and storage'], ['screens', 'Screens and sound'], ['lights', 'Lights'], ['plants', 'Plants'],
  ['walls', 'On the wall'], ['windows', 'Windows and doors'], ['rugs', 'Rugs'], ['small', 'Small things'], ['fun', 'Fun'], ['build', 'Building pieces']].map(([id, name]) => Object.freeze({ id, name })));

export const CATALOG = Object.freeze([
  P('desk_night', 'tables', 'Night desk', [1.6, 0.75, 0.75], [['box', 0, 0.7, 0, 1.6, 0.05, 0.75, '$a'], ['box', -0.74, 0, 0, 0.06, 0.7, 0.7, '$b'], ['box', 0.74, 0, 0, 0.06, 0.7, 0.7, '$b'], ['box', 0, 0.35, -0.34, 1.42, 0.35, 0.03, '$b']],
    { colors: { $a: '#8a5a34', $b: '#3a2c26' }, tops: [[0, 0, 1.6, 0.75, 0.75]], find: 'computer table' }),
  P('pc_tower', 'screens', 'Nightdesk PC', [0.62, 0.56, 0.6], [['box', 0, 0, -0.08, 0.5, 0.08, 0.42, '$a'], ['box', 0, 0.08, -0.1, 0.56, 0.46, 0.38, '$a'], ['box', 0, 0.14, 0.09, 0.44, 0.33, 0.02, '$screen', 'glow'], ['box', 0, 0, 0.21, 0.52, 0.035, 0.17, '$b']],
    { sits: 'top', use: 'pc', switch: true, colors: { $a: '#d8cfb8', $b: '#b9ae95', $screen: '#8ff0d0' }, light: [0, 0.35, 0.3, 2.2, 0.7], find: 'computer desktop' }),
  P('lamp_floor', 'lights', 'Floor lamp', [0.46, 1.75, 0.46], [['cyl', 0, 0, 0, 0.34, 0.04, 0.34, '$b'], ['cyl', 0, 0.04, 0, 0.05, 1.36, 0.05, '$b'], ['cyl', 0, 1.36, 0, 0.46, 0.39, 0.46, '$a', 'glow']],
    { use: 'lamp', switch: true, colors: { $a: '#ffd79a', $b: '#33363d' }, light: [0, 1.5, 0, 4.5, 1.2], feet: [[0, 0, 0.3, 0.3]] }),
]);

const F = (id, name, a, b) => Object.freeze({ id, name, a, b });
export const WALLS = Object.freeze([F('paint', 'Plain paint', '#6f5a7d', '#5d4a6b')]);
export const FLOORS = Object.freeze([F('planks', 'Planks', '#8a6344', '#7a5539')]);
export const VIEWS = Object.freeze([F('city', 'Night city')]);
// The light of the whole room, before any lamp: how bright, and its colour.
const M = (id, name, base, tint) => Object.freeze({ id, name, base, tint });
export const MOODS = Object.freeze([M('warm', 'Warm evening', 0.62, '#ffe0b8'), M('day', 'Daylight', 0.95, '#f4f7ff'), M('dusk', 'Violet dusk', 0.5, '#cdb4ff'), M('night', 'Lamps only', 0.26, '#a9b8ff')]);

const BY_ID = new Map(CATALOG.map((p) => [p.id, p]));
export const part = (id) => BY_ID.get(id) ?? null;
