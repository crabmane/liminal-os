// The furniture, the finishes and the ready-made rooms: every entry follows the format the views rely on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, GROUPS, WALLS, FLOORS, VIEWS, MOODS, part } from '../src/core/home/catalog.mjs';
import { wallRects, floorRects, viewRects } from '../src/core/home/finish.mjs';
import { IDEAS, starterRoom } from '../src/core/home/ideas.mjs';
import { emptyRoom, change, validRoom, levels, blocked, footprint } from '../src/core/home/room.mjs';
import { MESH_IDS } from '../src/core/city/meshes.mjs';

const HEX = /^#[0-9a-f]{6}$/, TOL = 0.03;
const unique = (list) => new Set(list).size === list.length;
// Whether a rectangle given as lower left corner and size lies inside another, both [x, y, w, h].
const within = ([x, y, w, h], [x0, y0, W, H]) => x >= x0 - TOL && y >= y0 - TOL && x + w <= x0 + W + TOL && y + h <= y0 + H + TOL;

test('the catalogue has enough pieces in every group, with good ids', () => {
  assert.ok(CATALOG.length >= 85, `${CATALOG.length} pieces`);
  assert.ok(unique(CATALOG.map((p) => p.id)));
  for (const p of CATALOG) { assert.match(p.id, /^[a-z]+(_[a-z]+)*$/); assert.ok(GROUPS.some((g) => g.id === p.group), p.id); assert.match(p.name, /^[A-Z]([^A-Z]|PC)*$/, p.id); assert.ok(p.find, p.id); }
  for (const g of GROUPS) assert.ok(CATALOG.filter((p) => p.group === g.id).length >= 4, g.id);
});

test('every solid is a known shape inside its piece, with declared colours', () => {
  for (const p of CATALOG) {
    const [W, H, D] = p.size, used = new Set();
    for (const [mesh, x, y, z, sx, sy, sz, c, kind] of p.solids) {
      assert.ok(MESH_IDS.includes(mesh), `${p.id} ${mesh}`);
      assert.ok([undefined, 'glow', 'water'].includes(kind), `${p.id} ${kind}`);
      assert.ok(sx > 0 && sy > 0 && sz > 0, `${p.id} has a flat solid`);
      assert.ok(Math.abs(x) + sx / 2 <= W / 2 + TOL && y >= -TOL && y + sy <= H + TOL && z - sz / 2 >= -D / 2 - TOL && z + sz / 2 <= D / 2 + 0.05, `${p.id} sticks out at ${x}, ${y}, ${z}`);
      if (c.startsWith('$')) used.add(c); else assert.match(c, HEX, p.id);
      if (c === '$screen') assert.equal(kind, 'glow', p.id);
    }
    assert.deepEqual([...used].sort(), Object.keys(p.colors).sort(), p.id);
    assert.ok(Object.keys(p.colors).every((s) => ['$a', '$b', '$c', '$screen'].includes(s)), p.id);
    for (const hex of Object.values(p.colors)) assert.match(hex, HEX, p.id);
  }
});

test('tops, seats, boards, pictures, panes and lights belong to their piece', () => {
  for (const p of CATALOG) {
    const [W, H, D] = p.size, floor = [-W / 2, -D / 2, W, D], front = [-W / 2, 0, W, H];
    for (const [x, z, w, d, h] of p.tops) assert.ok(within([x - w / 2, z - d / 2, w, d], floor) && h >= 0 && h <= H + TOL, `${p.id} top`);
    for (const [x, z, w, d] of p.feet) assert.ok(within([x - w / 2, z - d / 2, w, d], floor), `${p.id} feet`);
    if (p.seat) { const [x, y, z] = p.seat; assert.ok(Math.abs(x) <= W / 2 && y > 0 && y <= H && Math.abs(z) <= D / 2, `${p.id} seat`); }
    assert.equal(!!p.seat, p.use === 'sit' || p.use === 'lie', `${p.id} seat and use`);
    for (const r of [p.text, p.picture, p.pane]) if (r) assert.ok(within([r.x - r.w / 2, r.y, r.w, r.h], front) && Math.abs(r.z) <= D / 2 + TOL && r.w > 0 && r.h > 0, `${p.id} rectangle`);
    if (p.picture) assert.equal(p.picture.w, p.picture.h, p.id);
    if (p.light) { const [x, y, z, reach, power] = p.light; assert.ok(p.switch && p.solids.some((s) => s[8] === 'glow'), `${p.id} light`); assert.ok(reach >= 1 && reach <= 6 && power >= 0.5 && power <= 1.6 && Math.abs(x) <= W && y >= 0 && y <= H + TOL && Math.abs(z) <= D / 2 + 0.6, `${p.id} light values`); }
    if (p.use === 'lamp') assert.ok(p.light, p.id);
    if (['tv', 'radio', 'arcade', 'fish', 'pc', 'lamp'].includes(p.use)) assert.ok(p.switch, p.id);
    if (p.sits === 'wall') assert.ok(p.y !== null && p.y >= 0 && p.y + H <= 2.6, `${p.id} hangs too high`);
    else assert.ok(H <= 2.6, p.id);
  }
});

test('there is enough of each special kind', () => {
  const n = (f) => CATALOG.filter(f).length;
  assert.ok(n((p) => p.use === 'pc') >= 3);
  assert.ok(n((p) => p.text) >= 3);
  assert.ok(n((p) => p.picture) >= 5);
  assert.ok(n((p) => p.pane) >= 4);
  for (const use of ['lamp', 'sit', 'lie', 'tv', 'radio', 'arcade', 'fish', 'cat', 'shelf']) assert.ok(n((p) => p.use === use) >= 1, use);
});

test('every piece can be put in an empty room', () => {
  for (const p of CATALOG) assert.doesNotThrow(() => change(emptyRoom(), { do: 'add', part: p.id, x: 3.5, z: 3 }), p.id);
});

// Rectangles: inside the area, valid, not overlapping.
function checkRects(list, w, h, max, what) {
  assert.ok(list.length > 0 && list.length <= max, `${what}: ${list.length} rects`);
  let area = 0;
  list.forEach(([u, v, su, sv, c, glow], i) => {
    assert.match(c, HEX, what); assert.equal(typeof glow, 'boolean', what);
    assert.ok(su > 0 && sv > 0 && u >= -1e-9 && v >= -1e-9 && u + su <= w + 1e-6 && v + sv <= h + 1e-6, `${what}: outside at ${u}, ${v}`);
    area += su * sv;
    for (let j = 0; j < i; j++) { const [a, b, c2, d] = list[j]; assert.ok(Math.min(u + su, a + c2) - Math.max(u, a) < 1e-5 || Math.min(v + sv, b + d) - Math.max(v, b) < 1e-5, `${what}: overlap at ${u}, ${v}`); }
  });
  assert.ok(Math.abs(area - w * h) < 1e-3, `${what}: covers ${area} of ${w * h}`);
}
test('walls, floors and views are bounded, tidy and different from each other', () => {
  assert.ok(WALLS.length >= 10 && FLOORS.length >= 10 && VIEWS.length >= 6 && MOODS.length <= 7);
  for (const id of ['warm', 'day', 'dusk', 'night']) assert.ok(MOODS.some((m) => m.id === id), id);
  for (const m of MOODS) assert.match(m.tint, HEX);
  for (const list of [WALLS, FLOORS, VIEWS, MOODS]) assert.ok(unique(list.map((x) => x.id)));
  for (const f of WALLS) for (const [w, h] of [[14, 4.4], [4, 2.6], [7.5, 3], [13.5, 3.6]]) {
    const out = wallRects(f, w, h); checkRects(out, w, h, 420, f.id);
    assert.ok(out.every((r) => r[2] <= 1.001 && r[3] <= 1.001), `${f.id}: a cell over 1 m`);
  }
  for (const f of FLOORS) for (const [w, d] of [[14, 12], [4, 4], [7.5, 5.5]]) {
    const out = floorRects(f, w, d); checkRects(out, w, d, 1400, f.id);
    assert.ok(out.every((r) => r[2] <= 1.001 && r[3] <= 1.001), `${f.id}: a cell over 1 m`);
  }
  for (const v of VIEWS) for (const [w, h] of [[2.24, 1.14], [1.06, 1.06], [0.56, 0.56], [0.68, 1.76], [1.18, 0.82]]) for (const seed of [0, 17, 93]) checkRects(viewRects(v.id, w, h, seed), w, h, 90, v.id);
  const same = (list) => assert.equal(new Set(list.map((x) => JSON.stringify(x))).size, list.length);
  same(WALLS.map((f) => wallRects({ ...f, a: '#808080', b: '#404040' }, 7, 3)));
  same(FLOORS.map((f) => floorRects({ ...f, a: '#808080', b: '#404040' }, 7, 6)));
  same(VIEWS.map((v) => viewRects(v.id, 1.2, 1.2, 5)));
  assert.deepEqual(viewRects('city', 1, 1, 4), viewRects('city', 1, 1, 4));
});

test('every ready-made room is valid, furnished sensibly and has room to stand', () => {
  assert.ok(IDEAS.length >= 7 && unique(IDEAS.map((i) => i.id)));
  for (const idea of IDEAS) {
    const room = validRoom(idea.room());
    assert.deepEqual(room, idea.room(), idea.id);
    if (idea.id === 'empty') { assert.equal(room.things.length, 0); continue; }
    const lv = levels(room), pcs = room.things.filter((t) => part(t.part).use === 'pc' && part(t.part).sits === 'top');
    assert.ok(pcs.some((t) => lv.get(lv.get(t.id).under)?.y === 0 && part(room.things.find((o) => o.id === lv.get(t.id).under).part).group === 'tables'), `${idea.id}: no PC on a desk`);
    const solid = room.things.filter((t) => { const p = part(t.part); return p.sits === 'floor' && p.blocks; });
    for (let i = 0; i < solid.length; i++) for (let j = 0; j < i; j++) {
      const a = footprint(solid[i]), b = footprint(solid[j]);
      assert.ok(Math.min(a[2], b[2]) - Math.max(a[0], b[0]) <= 0.05 || Math.min(a[3], b[3]) - Math.max(a[1], b[1]) <= 0.05, `${idea.id}: ${solid[i].part} overlaps ${solid[j].part}`);
    }
    // Things meant for a desk or a shelf rest on one; only the cat, the pet and books may sit on the floor.
    for (const t of room.things) if (part(t.part).sits === 'top' && !['cat_station', 'robot_pet', 'books_stack'].includes(t.part)) assert.ok(lv.get(t.id).y > 0, `${idea.id}: ${t.part} is on the floor`);
    assert.ok(room.things.some((t) => part(t.part).light), idea.id);
  }
});

test('the starter room leaves the owner a free spot near the middle', () => {
  const room = starterRoom(), x = room.size.w / 2, z = room.size.d / 2;
  assert.equal(blocked(room, x, z), null);
});
