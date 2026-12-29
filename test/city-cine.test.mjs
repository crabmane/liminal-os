// The Cinematic look of the Infinite City (M20): the same city in finer shapes, lit by a sun, a moon
// and lamps. What a window draws of it is checked by scripts/accept-city.js. Here the numbers behind
// it are: the city it shows is the city there is, the light is where the hour says, and a device that
// cannot draw it, or not fast enough, keeps a lighter look.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { cityView } from '../src/ui/city/view.mjs';
import { createWorld, boundsOf } from '../src/ui/city/world.mjs';
import { buildBlock, PRESETS, AUTO, envAt } from '../src/ui/city/scene.mjs';
import { LEVELS } from '../src/ui/city/cine/pipeline.mjs';
import { createRenderer, STRIDE, KIND, MESH } from '../src/ui/city/gl.mjs';
import { SHAPES, FINE, CORNER, makeShapes } from '../src/ui/city/cine/meshes.mjs';
import { MATERIALS, MATERIAL_TABLE, FRONT_IDS, FRONT_TABLE, FRONTS, MAT, windowsOf } from '../src/ui/city/cine/materials.mjs';
import { fineBlock, fineRoom, fineFigure, fineSeated, carLamps, dress, lists } from '../src/ui/city/cine/build.mjs';
import { BAKE, LAYERS as SURFACES } from '../src/ui/city/cine/bake.mjs';
import { sunAt, lightAt, throughAir, MOON } from '../src/ui/city/cine/light.mjs';
import { lampTable, TILES, PER_TILE, MAX_LAMPS } from '../src/ui/city/cine/lamps.mjs';
import { cameraFor } from '../src/ui/city/camera.mjs';
import { createDetail, drawsInSoftware, worthTrying, beatOf } from '../src/ui/city/cine/detail.mjs';
import { LOOKS } from '../src/core/city/looks.mjs';
const prefsFile = createRequire(import.meta.url)('../src/core/city-prefs.js');

const SEED = city.DEFAULT_SEED;
const finite = (list) => { for (const v of list) if (!Number.isFinite(v)) return false; return true; };
const rows = (list) => { const out = []; for (let i = 0; i < list.length; i += STRIDE) out.push(list.slice(i, i + STRIDE)); return out; };

// ---- the shapes ----------------------------------------------------------------------------------------
test('every shape is whole triangles of finite numbers, faces outward, and is close to the size of a unit box', () => {
  const shapes = makeShapes();
  assert.equal(shapes.length, SHAPES.length);
  assert.deepEqual([FINE.box, FINE.wedge, FINE.cyl, FINE.cone], [MESH.box, MESH.wedge, MESH.cyl, MESH.cone], 'the city\'s own four solids keep their places');
  shapes.forEach((data, k) => {
    const id = SHAPES[k], corners = data.length / CORNER;
    assert.ok(Number.isInteger(corners / 3) && corners > 0, id + ' is whole triangles');
    assert.ok(finite(data), id);
    assert.ok(corners < 20000, id + ' is not heavier than it needs to be: ' + corners);
    // The side a triangle shows (by the order of its corners) is the side its normals point to. A face seen from both sides (a leaf, a blade) is left out.
    let wrong = 0, sided = 0;
    for (let i = 0; i < data.length; i += 3 * CORNER) {
      const p = (n, j) => data[i + n * CORNER + j]; if (p(0, 6) >= 100) continue;
      const a = [0, 1, 2].map((j) => p(1, j) - p(0, j)), b = [0, 1, 2].map((j) => p(2, j) - p(0, j)), g = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const n = [7, 8, 9].map((j) => p(0, j) + p(1, j) + p(2, j)), area = Math.hypot(...g); if (area < 1e-7) continue;
      sided++; if (g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0) wrong++;
    }
    assert.ok(wrong <= sided * 0.01, `${id}: ${wrong} of ${sided} triangles face in`);
    let lo = 9, hi = -9; for (let i = 1; i < data.length; i += CORNER) { lo = Math.min(lo, data[i]); hi = Math.max(hi, data[i]); }
    assert.ok(lo > -0.4 && hi < 1.4 && hi - lo > 0.1, `${id} stands between its foot and its head: ${lo} to ${hi}`);
  });
});

test('every building style has a front in the Cinematic look, in the order the shader is told of it', () => {
  assert.deepEqual([...FRONT_IDS].sort(), Object.keys(LOOKS).sort());
  assert.ok(MATERIALS.length <= 40 && FRONT_IDS.length * 2 <= 40, 'the tables fit the shader\'s');
  assert.ok(finite(MATERIAL_TABLE()) && finite(FRONT_TABLE()));
  // glsl.mjs names four styles by number.
  assert.deepEqual([3, 10, 11, 16].map((i) => FRONT_IDS[i]), ['hall', 'apartment', 'house', 'abandoned']);
  for (const id of FRONT_IDS) { assert.ok(MAT[FRONTS[id].wall] !== undefined, id); const w = windowsOf(FRONTS[id], 17.3); assert.ok(w.n >= 1 && Math.abs(w.n * w.w - 17.3) < 1e-9); }
});

test('each surface is a small program of its own: one that held them all took Direct3D\'s compiler a minute and a half', () => {
  assert.deepEqual(Object.keys(BAKE), [...SURFACES.map((l) => 'bake ' + l.id), 'bake relief']);
  for (const [name, fs] of Object.entries(BAKE)) { assert.ok(fs.startsWith('#version 300 es'), name); assert.ok(!/undefined|uLayer/.test(fs), name); assert.ok(fs.length < 3600, `${name}: ${fs.length} characters`); }
  assert.equal(new Set(Object.values(BAKE)).size, SURFACES.length + 1, 'no two are the same');
});

// ---- the same city --------------------------------------------------------------------------------------
test('a fine block holds the same buildings, doors, signs and windows alight as the plain one', () => {
  for (const [cx, cz] of [[0, -1], [0, 0], [1, 0], [3, -4], [-5, 6]]) {
    const block = city.blockOf(SEED, cx, cz, null), lit = (b) => (b.id === block.buildings[0]?.id ? 0.75 : null);
    for (const lod of [0, 1]) {
      const fine = fineBlock(block, { lit, lod }), plain = buildBlock(block, { preset: PRESETS.ps2, lit, lod });
      assert.equal(fine.length, SHAPES.length);
      for (const list of fine) { assert.equal(list.length % STRIDE, 0); assert.ok(finite(list)); }
      const body = (made, b) => rows(made[MESH.box]).find((r) => Math.abs(r[0] - (b.x + b.w / 2)) < 0.01 && Math.abs(r[2] - (b.z + b.d / 2)) < 0.01 && Math.abs(r[3] - b.w) < 0.01 && Math.abs(r[5] - b.d) < 0.01 && Math.abs(r[4] - b.h) < 0.3);
      for (const b of block.buildings) {
        const one = body(fine, b), other = body(plain, b);
        assert.ok(one && other, b.id + ' stands in both');
        assert.equal(one[10], other[10], b.id + ' has windows in both or in neither');
        if (one[10] === KIND.building) { assert.ok(Math.abs(one[11] - other[11]) < 1e-6, b.id + ': the same share of its windows is alight'); assert.equal(one[12], other[12], 'and the same ones'); assert.equal(FRONT_IDS[one[13]], b.style); }
      }
      // A door stands at every building's door, and a lit sign over it where the building opens something: in both looks, near and far.
      const near = (made, b, test) => made.some((list, k) => rows(list).some((r) => Math.hypot(r[0] - b.door[0], r[2] - b.door[1]) < 1.6 && test(r, k)));
      for (const b of block.buildings) for (const [look, made] of [['fine', fine], ['plain', plain]]) {
        assert.ok(near(made, b, (r) => r[1] < 0.5 && r[4] > 2 && r[4] < 3.2 && Math.max(r[3], r[5]) < 2.6), `${look} ${lod}: ${b.id} has its door`);
        if (look === 'fine') assert.equal(near(made, b, (r) => r[10] === KIND.glow && Math.abs(r[1] - 3.15) < 0.35 && r[4] > 0.5 && r[4] < 1.2), !!city.opensOf(b), `${b.id} ${lod}: a lit sign over the door when it opens something, and only then`);
      }
    }
  }
  // The same block twice is the same block.
  const again = city.blockOf(SEED, 0, 0, null);
  assert.deepEqual(fineBlock(again), fineBlock(again));
});

test('nothing is put where the city has nothing: no grass on a stair or a path, no machinery a walker could walk through, no lit sign on a building that opens nothing', () => {
  let stairs = 0, hotels = 0, roofs = 0;
  const lone = { part: 'road_piece', x: 0, z: 0, rot: 1, id: 'own.path', owner: true };
  for (let cz = -7; cz <= 7; cz++) for (let cx = -7; cx <= 7; cx++) {
    let block = city.blockOf(SEED, cx, cz, null);
    if (block.pattern === 'park') { const x = cx * 64 + 30, z = cz * 64 + 44; block = { ...block, props: [...block.props, { ...lone, x, z }] }; }
    const made = fineBlock(block), grass = rows(made[FINE.turf]);
    for (const p of block.props) if (['subway_entrance', 'road_piece', 'walk_piece'].includes(p.part)) {
      const [w, , d] = city.part(p.part).size, wide = p.rot % 2 ? d : w, deep = p.rot % 2 ? w : d; if (block.pattern === 'park') stairs++;
      for (const g of grass) assert.ok(Math.abs(g[0] - p.x) >= wide / 2 || Math.abs(g[2] - p.z) >= deep / 2, 'grass on ' + p.part);
    }
    for (const b of block.buildings) {
      if (b.style === 'hotel') { hotels++; if (!city.opensOf(b)) assert.ok(!made.some((list) => rows(list).some((r) => r[10] === KIND.glow && r[1] > 5 && r[4] > 3 && Math.hypot(r[0] - b.door[0], r[2] - b.door[1]) < 12)), b.id + ' is vacant and has no lit sign'); }
      const roof = city.roofOf(b); if (!roof) continue; roofs++;
      const plain = buildBlock(block, { preset: PRESETS.ps2 }), units = (list) => rows(list).filter((r) => r[1] > roof.y - 0.6 && r[1] < roof.y + 1 && Math.abs(r[3] - 2.2) < 0.01 && Math.abs(r[5] - 2.2) < 0.01 && Math.abs(r[0] - b.x - b.w / 2) < b.w / 2 && Math.abs(r[2] - b.z - b.d / 2) < b.d / 2).length;
      if (roofs < 40) assert.ok(units(made[FINE.block]) <= units(plain[MESH.box]), b.id + ' has no machinery of its own on a roof one can walk on');
    }
  }
  assert.ok(stairs > 3 && hotels > 3 && roofs > 40, [stairs, hotels, roofs].join());
});

test('street lamps give light where they stand; a block far off is drawn with less', () => {
  const block = city.blockOf(SEED, 0, -1, null), near = fineBlock(block, { lod: 0 }), far = fineBlock(block, { lod: 1 });
  const posts = block.props.filter((p) => p.part === 'streetlight');
  assert.ok(posts.length > 0);
  for (const p of posts) assert.ok(near.lights.some((l) => l[0] === p.x && l[2] === p.z && l[1] > 4 && l[3] > 10), 'the lamp at ' + p.x + ', ' + p.z);
  for (const l of near.lights) assert.ok(l.length === 13 && finite(l) && l[3] > 0 && l[4] >= 0 && l[11] >= 0);
  // A theme's own lamps: the lantern takes the theme's colour, and so does its light.
  const noir = fineBlock(block, { lod: 0, theme: city.THEMES.noir }), warmth = (l) => l[4] / l[6]; assert.ok(warmth(noir.lights.find((l) => l[3] === 17)) < warmth(near.lights.find((l) => l[3] === 17)) * 0.9); assert.notDeepEqual(rows(noir[FINE.streetlamp])[0].slice(6, 9), rows(near[FINE.streetlamp])[0].slice(6, 9));
  const lantern = makeShapes()[FINE.streetlamp]; let takes = 0; for (let i = 0; i < lantern.length; i += CORNER) if (lantern[i + 6] === -1) takes++; assert.ok(takes > 0 && takes < lantern.length / CORNER / 2, 'the lantern is coloured by the city, the post is not');
  const solids = (made) => made.reduce((n, list) => n + list.length / STRIDE, 0);
  assert.ok(solids(far) < solids(near) * 0.6, `${solids(far)} of ${solids(near)}`);
});

test('the box around a fine block holds all it draws', () => {
  for (const [cx, cz] of [[0, 0], [3, -4], [1, 2]]) {
    const made = fineBlock(city.blockOf(SEED, cx, cz, null)), box = boundsOf(made, [0, 0, 1, 1, 1, 0], 1.8), shapes = makeShapes();
    made.forEach((list, k) => {
      for (const r of rows(list)) {
        const c = Math.cos(r[9]), s = Math.sin(r[9]); let over = 0;
        for (let i = 0; i < shapes[k].length; i += CORNER) {
          const px = shapes[k][i] * r[3], pz = shapes[k][i + 2] * r[5], x = r[0] + px * c + pz * s, z = r[2] - px * s + pz * c, y = r[1] + shapes[k][i + 1] * r[4];
          over = Math.max(over, box[0] - x, x - box[2], box[1] - z, z - box[3], y - box[4], box[5] - y);
        }
        assert.ok(over <= 0.01, `${SHAPES[k]} at ${r[0]}, ${r[2]} is ${over} m outside`);
      }
    });
  }
});

test('the world gives a fine look its shapes and lamps, and the others the four solids they had', () => {
  const w = createWorld(); w.set({ seed: SEED, edits: null, preset: PRESETS.ps2 });
  const plain = w.around(36, 52, 1); assert.equal(plain.meshes.length, 4); assert.deepEqual(plain.lamps ?? [], []);
  w.set({ preset: PRESETS.cine });
  const fine = w.around(36, 52, 1);
  assert.equal(fine.changed, true); assert.equal(fine.meshes.length, SHAPES.length); assert.equal(fine.spans.length, 9); assert.ok(fine.lamps.length > 0);
  fine.meshes.forEach((m, k) => assert.equal(fine.spans.reduce((n, s) => n + s.n[k], 0), m.count, SHAPES[k]));
  w.set({ preset: PRESETS.ps2 }); assert.equal(w.around(36, 52, 1).meshes.length, 4);
});

test('every room has walls, a floor, a ceiling and lamps in the fine look, and all of its furniture', () => {
  let seen = 0; const kinds = new Set();
  for (const b of city.directory(SEED)) {
    const room = city.roomOf(SEED, null, city.buildingById(SEED, null, b.id)); if (!room || kinds.has(room.kind)) continue; kinds.add(room.kind); seen++;
    const made = fineRoom(room); made.forEach((list) => assert.ok(finite(list) && list.length % STRIDE === 0, room.kind));
    const boxes = rows(made[MESH.box]); assert.ok(boxes.some((r) => Math.abs(r[1] + 0.3) < 1e-6) && boxes.some((r) => Math.abs(r[1] - room.h) < 1e-6), room.kind);
    assert.ok(made.lights.length > 0 && made.lights.every((l) => l[1] <= room.h + 0.01 && l[0] >= 0 && l[0] <= room.w && l[2] >= 0 && l[2] <= room.d), room.kind + ' is lit from inside');
    // Each part adds solids of its own to the room, close to where it stands.
    for (const p of room.parts) {
      const without = fineRoom({ ...room, parts: room.parts.filter((x) => x !== p) }), count = (m) => m.reduce((n, list) => n + rows(list).filter((r) => Math.hypot(r[0] - p.x, r[2] - p.z) < 3).length, 0);
      assert.ok(count(made) > count(without), `${room.kind}: ${p.part}`);
    }
  }
  assert.ok(seen >= 5, [...kinds].join());
});

test('a person faces the way the plain figure faces, sits lower than they stand, and walks with their legs', () => {
  const look = { skin: [0.8, 0.6, 0.5], top: [0.6, 0.2, 0.2], bottom: [0.2, 0.2, 0.3], hair: [0.1, 0.1, 0.1], hat: 'cap' };
  const at = (make, ...more) => { const out = lists(); make(out, 10, 0.2, 20, ...more); return out; };
  const stand = at(fineFigure, 0, look, 0), step = at(fineFigure, 0, look, 1.2), sit = at(fineSeated, 0, look), east = at(fineFigure, Math.PI / 2, look, 0);
  for (const made of [stand, step, sit, east]) made.forEach((list) => assert.ok(finite(list)));
  assert.equal(stand[FINE.leg].length / STRIDE, 2); assert.equal(stand[FINE.head].length / STRIDE, 1);
  assert.ok(sit[FINE.head][1] < stand[FINE.head][1] - 0.2);
  assert.notDeepEqual(rows(step[FINE.leg]).map((r) => r[11]), rows(stand[FINE.leg]).map((r) => r[11]), 'the hips turn with the step');
  // The peak of the cap is on the side the face is: north at yaw 0, east at a quarter turn (a yaw turns the way the walker's does).
  const peak = (made) => { const r = rows(made[FINE.block]).at(-1); return [r[0] - 10, r[2] - 20]; };
  assert.ok(peak(stand)[1] < -0.05 && Math.abs(peak(stand)[0]) < 0.01); assert.ok(peak(east)[0] > 0.05 && Math.abs(peak(east)[1]) < 0.01);
});

test('plain solids laid in the street get a material; what is lit stays lit; a car\'s lamps shine ahead of it', () => {
  const list = [0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, /**/ 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, KIND.glow, 0, 0, 0];
  dress(list); assert.ok(list[13] > 0); assert.equal(list[STRIDE + 10], KIND.glow); assert.equal(list[STRIDE + 13], 0);
  const lamps = []; carLamps(lamps, { part: 'car', x: 5, z: 7, rot: 0 });
  assert.equal(lamps.length, 2); const [head, tail] = lamps;
  assert.ok((head[2] - 7) * (tail[2] - 7) < 0 && head[8] === 0 && Math.sign(head[10]) === Math.sign(head[2] - 7), 'white ahead and pointing ahead, red behind');
  assert.ok(tail[4] > tail[5] * 5);
});

// ---- the light -----------------------------------------------------------------------------------------
test('the sun rises in the east, stands in the south at noon and sets in the west; the moon lights the night', () => {
  const [six, noon, dusk] = [7, 12, 17].map(sunAt);
  assert.ok(six[0] > 0.5 && six[1] > 0 && noon[1] > 0.7 && noon[2] > 0.3 && Math.abs(noon[0]) < 0.01 && dusk[0] < -0.5);
  for (let h = 0; h < 24; h += 0.25) {
    const l = lightAt(h); assert.ok(finite([...l.sun, ...l.light, ...l.sunLight, l.day, l.night, l.haze, l.seeFar, l.lift]), 'at ' + h); assert.ok(Math.abs(Math.hypot(...l.from) - 1) < 1e-6);
    assert.ok(l.light.every((v) => v >= 0) && Math.abs(l.day + l.night - 1) < 1e-9);
  }
  assert.deepEqual(lightAt(23).from, MOON); assert.equal(lightAt(23).night, 1); assert.equal(lightAt(12).day, 1);
  const low = throughAir(sunAt(6.6)), high = throughAir(sunAt(12)); assert.ok(low[2] / low[0] < high[2] / high[0] * 0.7, 'a low sun is redder');
  // Clouds take the sun's shadows away; snow and rain say so to the ground.
  const sky = (choice, season = 'summer') => city.skyOf({ seed: SEED, date: new Date(2026, 5, 1), choice, season });
  assert.ok(lightAt(12, sky('overcast')).light[0] < lightAt(12).light[0] * 0.2); assert.ok(lightAt(12, sky('rain')).wet > 0.5 && lightAt(12, sky('rain')).snow === 0); assert.ok(lightAt(12, sky('snow', 'winter')).snow > 0.5);
  assert.ok(lightAt(12, sky('fog')).seeFar < lightAt(12).seeFar / 2);
});

// The lamps a tile is told of are all that can light it: from any camera, every spot of the picture a
// lamp reaches is in a tile that knows the lamp.
test('every lamp is known to every part of the picture its light can fall in, close up and from far above', () => {
  const table = lampTable(), knows = (tx, ty, i) => { const o = (ty * TILES[0] + tx) * PER_TILE; for (let k = 0; k < table.tiles[o]; k++) if (table.tiles[o + 1 + k] === i) return true; return table.tiles[o] === PER_TILE - 1; };
  const L = (x, y, z, reach, power = 30, always = 0) => [x, y, z, reach, power, power, power, 0.2, 0, -1, 0, 1, always];
  const player = { x: 36, z: 52, yaw: 0.7, pitch: -0.1 }, free = { x: 0, y: 40, z: 0, yaw: 0.3, pitch: -0.5 };
  for (const mode of ['first', 'third', 'iso', 'top', 'free']) {
    const cam = cameraFor({ mode, player, free, zoom: 90, back: 6, fov: 70, base: 0, pan: [0, 0] }, 16 / 9, 4), V = cam.viewProj, lamps = [];
    for (let i = 0; i < 90; i++) lamps.push(L(cam.focus[0] + Math.sin(i * 2.4) * (i * 0.9), 1 + i % 6, cam.focus[1] + Math.cos(i * 2.4) * (i * 0.9), 3 + i % 15));
    lamps.push(L(cam.eye[0], cam.eye[1], cam.eye[2], 5)); // one the camera is inside of
    const n = table.sort(lamps, [], { viewProj: V, eye: cam.eye, focus: cam.focus, half: cam.half ?? 0, night: 1 }); assert.ok(n > 10, mode + ' ' + n);
    for (let i = 0; i < n; i++) { const [x, y, z, reach] = table.data.slice(i * 12, i * 12 + 4);
      for (let k = 0; k < 60; k++) { const a = k * 2.399, h = 1 - 2 * (k + 0.5) / 60, r = Math.sqrt(1 - h * h) * reach * 0.98, p = [x + Math.cos(a) * r, y + h * reach * 0.98, z + Math.sin(a) * r], w = V[3] * p[0] + V[7] * p[1] + V[11] * p[2] + V[15]; if (w <= 0) continue;
        const sx = ((V[0] * p[0] + V[4] * p[1] + V[8] * p[2] + V[12]) / w + 1) / 2, sy = ((V[1] * p[0] + V[5] * p[1] + V[9] * p[2] + V[13]) / w + 1) / 2; if (sx < 0 || sx >= 1 || sy < 0 || sy >= 1) continue;
        assert.ok(knows(Math.floor(sx * TILES[0]), Math.floor(sy * TILES[1]), i), `${mode}: lamp ${i} at ${sx}, ${sy}`); } }
  }
  // From the corner above at night the lamps that count are those around the spot looked at, not those low in the picture, and by the cut they fade.
  const cam = cameraFor({ mode: 'iso', player, free, zoom: 420, back: 6, fov: 70, base: 0, pan: [0, 0] }, 16 / 9, 4), many = [];
  for (let j = -60; j < 60; j++) for (let i = -60; i < 60; i++) many.push(L(cam.focus[0] + i * 12, 5, cam.focus[1] + j * 12, 17));
  assert.equal(table.sort(many, [], { viewProj: cam.viewProj, eye: cam.eye, focus: cam.focus, half: cam.half, night: 1 }), MAX_LAMPS);
  let x = 0, z = 0; for (let i = 0; i < MAX_LAMPS; i++) { x += table.data[i * 12] / MAX_LAMPS; z += table.data[i * 12 + 2] / MAX_LAMPS; } assert.ok(Math.hypot(x - cam.focus[0], z - cam.focus[1]) < 12, `${x}, ${z}`);
  assert.equal(Math.round(table.data[4]), 30); assert.ok(table.data[(MAX_LAMPS - 1) * 12 + 4] < 1, 'the last one kept gives next to nothing');
  // A ceiling's lamps have their place in a tile before the small lights of screens, whatever is nearer.
  const first = cameraFor({ mode: 'first', player: { x: 9, z: 16, yaw: 0, pitch: 0 }, free, zoom: 70, back: 6, fov: 70, base: 0, pan: [0, 0] }, 16 / 9, 0), room = Array.from({ length: 60 }, (_, i) => L(9 + (i % 5) * 0.2, 1.4, 12, 6, 0.5, 1)); room.push(L(9, 3.8, 4, 9, 13, 1));
  table.sort(room, [], { viewProj: first.viewProj, eye: first.eye, focus: first.focus, night: 0 }); const big = [...Array(table.count).keys()].find((i) => table.data[i * 12 + 4] === 13), mid = (7 * TILES[0] + 12) * PER_TILE; assert.ok(table.tiles[mid] === PER_TILE - 1 && table.tiles[mid + 1] === big);
  assert.equal(table.sort([L(36, 5, 40, 17)], [], { viewProj: first.viewProj, eye: first.eye, focus: first.focus, night: 0 }), 0, 'a street lamp is off by day');
});

// ---- what a machine can carry ------------------------------------------------------------------------------
test('detail goes down on a slow machine and up on a quick one, does not swing, and says when even the least is too much', () => {
  const run = (d, dt, seconds) => { for (let t = 0; t < seconds; t += dt) d.frame(dt); return d.level; };
  assert.equal(run(createDetail(), 1 / 60, 30), 3, 'a quick machine ends at the most');
  assert.equal(run(createDetail(), 1 / 30, 30), 0, 'a slow one at the least');
  assert.equal(run(createDetail(), 1 / 48, 30), 2, 'one that keeps up stays');
  const d = createDetail({ start: 2 });
  for (let i = 0; i < 40; i++) run(d, d.level === 3 ? 1 / 30 : 1 / 60, 3);
  assert.equal(d.level, 2); assert.equal(d.top, 2, 'the step that was too much is not tried again');
  const slow = createDetail({ start: 1 }); run(slow, 0.2, 4); assert.equal(slow.level, 0); assert.equal(slow.tooMuch, false); run(slow, 0.2, 8); assert.equal(slow.tooMuch, true);
  const fair = createDetail({ start: 0 }); run(fair, 1 / 30, 30); assert.equal(fair.tooMuch, false, 'thirty frames a second is not too slow');
  // A screen that shows fewer frames a second is not a slow card. Half of its frames missed is.
  for (const hz of [24, 30, 50, 60, 144]) assert.equal(run(createDetail({ screen: 1 / hz }), 1 / hz, 40), 3, hz + ' a second on a screen of ' + hz);
  assert.equal(run(createDetail({ screen: 1 / 30 }), 1 / 15, 40), 0); const tv = createDetail({ screen: 1 / 24, start: 0 }); run(tv, 1 / 24, 30); assert.equal(tv.tooMuch, false);
  assert.equal(run(createDetail({ screen: 0.3 }), 0.3, 40), 0, 'a machine that was slow before is not taken for a slow screen');
  assert.equal(beatOf([1 / 60]), null); assert.equal(beatOf([...Array(30).fill(1 / 30), 0.2, 0.25, 0.21]), 1 / 30);
  assert.equal(createDetail().frame(NaN), 2); assert.equal(createDetail().frame(0), 2);
});

test('a processor drawing in place of a graphics card is known by its name', () => {
  for (const name of ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version)', 'ANGLE (VMware, VMware SVGA 3D Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (VirtualBox Graphics Adapter (WDDM) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Parallels, Parallels Display Adapter (WDDM) Direct3D11 vs_5_0 ps_5_0, D3D11)']) assert.equal(drawsInSoftware(name), true, name);
  for (const name of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'V3D 7.1.10.2', 'Mesa Intel(R) UHD Graphics 620']) assert.equal(drawsInSoftware(name), false, name);
  assert.equal(drawsInSoftware(''), null); assert.equal(drawsInSoftware(undefined), null);
  assert.equal(worthTrying('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)'), true); assert.equal(worthTrying('ANGLE (Broadcom, V3D 7.1.10.2, OpenGL ES 3.1)'), false, 'a Raspberry Pi keeps Enhanced PS2 unless asked'); assert.equal(worthTrying('SwiftShader'), false); assert.equal(worthTrying(undefined), false);
});

test('a file from before the choice "Automatic" is read as it was meant', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-cine-')), file = path.join(dir, prefsFile.FILE), put = (v) => fs.writeFileSync(file, JSON.stringify(v));
  try {
    assert.equal(prefsFile.load(dir).preset, AUTO);
    put({ preset: 'ps2', fov: 80 }); assert.deepEqual([prefsFile.load(dir).preset, prefsFile.load(dir).fov], [AUTO, 80], 'what every old file said');
    put({ preset: 'lite' }); assert.equal(prefsFile.load(dir).preset, 'lite', 'an owner\'s own choice stays');
    prefsFile.save(dir, { ...prefsFile.load(dir), preset: 'ps2' }); assert.equal(prefsFile.load(dir).preset, 'ps2', 'and so does Enhanced PS2 chosen since');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---- in the window ------------------------------------------------------------------------------------------
async function open({ name, fine, prefs = {}, step = 100, low = false } = {}) {
  const { document } = parseHTML('<!doctype html><html' + (low ? ' data-effects="low"' : '') + '><body><section id="city-layer" hidden></section></body></html>'), layer = document.getElementById('city-layer');
  const said = [], frames = [], up = [], asked = [], state = { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, found: [], canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } };
  let kept = city.normalizePrefs({ clock: 'night', season: 'summer', weather: 'clear', ...prefs }), clock = 0;
  const card = { stats: { instances: 1, width: 1, height: 1, blocks: 1, blocksInView: 1, level: 'high' }, name, draw: (f) => { frames.push(f); return true; }, upload: (mesh, data, n, at = 0) => up.push([at, mesh, n]), spans() {}, lamps: (l) => { card.lit = l; } };
  if (fine) card.fine = (on) => { asked.push(on); return on ? fine(asked.filter(Boolean).length) : false; };
  const view = cityView({ layer, renderer: () => card, call: async (what, change) => (what === 'cityPrefsGet' ? kept : what === 'cityPrefsSet' ? (kept = city.mergePrefs(kept, change)) : state), say: (m) => said.push(m), hasPanel: () => true, open() {}, finder() {}, room() {} });
  await view.open(); const tick = (n = 1, dt = step) => { for (let i = 0; i < n; i++) view.frame(clock += dt); };
  return { layer, view, card, said, frames, up, asked, tick, data: () => layer.dataset, pick: layer.querySelector('select[aria-label="City graphics"]') };
}
const CARD = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)';

test('left to choose, the city is Cinematic on a graphics card, drawn plainly until that look is made', async () => {
  const ui = await open({ name: CARD, fine: (n) => (n < 4 ? 'wait' : true) });
  assert.deepEqual([...ui.pick.querySelectorAll('option')].map((o) => o.value), [AUTO, ...Object.keys(PRESETS), 'flat']);
  // The list is as wide as its longest name, and "Close city" stands after it: a longer one pushed that button under the Comms desk on Windows.
  for (const o of ui.pick.querySelectorAll('option')) assert.ok(o.textContent.length <= 'Modern atmospheric'.length, o.textContent);
  ui.tick(3); assert.equal(ui.data().look, 'making'); assert.equal(ui.data().preset, 'ps2'); assert.equal(ui.frames.at(-1).preset, PRESETS.ps2, 'the city is on screen while it waits'); assert.equal(ui.frames.length, 3);
  ui.up.length = 0; ui.tick(1); assert.equal(ui.data().look, 'fine'); assert.equal(ui.data().preset, 'cine');
  assert.equal(new Set(ui.up.filter(([layer]) => layer === 0).map(([, mesh]) => mesh)).size, SHAPES.length, 'the city goes up again in the new look\'s shapes');
  const f = ui.frames.at(-1); assert.equal(f.preset, PRESETS.cine); assert.equal(f.hours, 23); assert.equal(f.indoor, null); assert.equal(f.level, 2); assert.ok(Math.abs(Math.hypot(...f.forward) - 1) < 1e-9 && finite([...f.eye, ...f.focus, f.aspect, f.zoomScale, f.now]));
  assert.ok(ui.card.lit.length > 0, 'the street lamps are light'); assert.equal(ui.view.where().preset, 'cine'); assert.equal(ui.view.prefs().preset, AUTO, 'the choice kept is "Automatic"');
  // Into a room: its own lamps, and what the room is for the light.
  const b = city.directory(SEED).find((x) => x.id === 'enterprise.office') ?? city.directory(SEED)[0], door = city.doorStep(b); ui.view.stand(door[0], door[1]); ui.tick(2);
  const e = new ui.layer.ownerDocument.defaultView.Event('keydown', { bubbles: true, cancelable: true }); e.key = 'r'; ui.layer.querySelector('.city-canvas').dispatchEvent(e); ui.tick(2);
  assert.ok(ui.data().inside); const room = ui.frames.at(-1).indoor; assert.ok(room.w > 0 && room.d > 0 && room.h > 0 && /^#/.test(room.wall)); assert.ok(ui.card.lit.every((l) => l[0] <= room.w && l[2] <= room.d));
  // And back to a lighter look by name: at once, and the plain solids again.
  ui.view.setPreset('ps1'); ui.up.length = 0; ui.tick(2); assert.equal(ui.data().look, 'plain'); assert.equal(ui.frames.at(-1).preset, PRESETS.ps1); assert.equal(ui.asked.at(-1), false); assert.ok(ui.up.every(([, mesh]) => mesh < 4)); assert.ok(ui.up.some(([layer, , n]) => layer === 0 && n > 20), 'the room goes up again in plain solids'); assert.equal(ui.frames.at(-1).lamps, undefined);
});

test('whoever waits long for the look is told once what is going on; a short wait passes in silence', async () => {
  const long = await open({ name: CARD, fine: (n) => (n < 200 ? 'wait' : true) }); long.tick(40); assert.equal(long.said.filter((m) => /being made ready/.test(m)).length, 0); long.tick(100); assert.equal(long.said.filter((m) => /being made ready/.test(m)).length, 1); assert.equal(long.data().preset, 'ps2');
  long.tick(70); assert.equal(long.data().preset, 'cine'); assert.equal(long.said.filter((m) => /being made ready/.test(m)).length, 1);
});

test('where the processor draws, "Automatic" stays Enhanced PS2 and never asks; Cinematic can still be asked for by name', async () => {
  for (const name of ['SwiftShader', 'V3D 7.1.10.2', undefined, '']) { const ui = await open({ name, fine: () => true }); ui.tick(4); assert.equal(ui.data().preset, 'ps2'); assert.deepEqual(ui.asked, []); }
  const ui = await open({ name: 'SwiftShader', fine: () => true, prefs: { preset: 'cine' } }); ui.tick(2);
  assert.equal(ui.data().preset, 'cine'); assert.equal(ui.frames.at(-1).level, 0, 'at the least detail to begin with');
});

test('a device that cannot draw it keeps a lighter look and is told why once; so is one whose driver gives up', async () => {
  const ui = await open({ name: CARD, fine: () => false, prefs: { preset: 'cine' } }); ui.tick(5);
  assert.equal(ui.data().preset, 'modern'); assert.equal(ui.asked.length, 1); assert.equal(ui.said.filter((m) => /cannot be drawn on this device/.test(m)).length, 1);
  const none = await open({ name: CARD, prefs: { preset: 'cine' } }); none.tick(2); assert.equal(none.data().preset, 'modern', 'a renderer without the look at all');
  const quiet = await open({ name: CARD, fine: () => false }); quiet.tick(3); assert.equal(quiet.data().preset, 'ps2'); assert.ok(!quiet.said.some((m) => /cannot be drawn/.test(m)), 'nobody asked for it, so nobody is told');
  const breaks = await open({ name: CARD, fine: () => true }); breaks.tick(2); assert.equal(breaks.data().preset, 'cine'); breaks.card.whyNotFine = 'lost'; breaks.tick(2); assert.equal(breaks.data().preset, 'ps2'); assert.equal(breaks.data().look, 'plain'); assert.ok(!breaks.said.some((m) => /cannot be drawn/.test(m)));
  const chosen = await open({ name: CARD, fine: () => true, prefs: { preset: 'cine' } }); chosen.tick(2); chosen.card.whyNotFine = 'lost'; chosen.tick(5); assert.equal(chosen.data().preset, 'modern'); assert.equal(chosen.said.filter((m) => /cannot be drawn on this device/.test(m)).length, 1, 'whoever chose it is told, once');
});

test('a card that cannot keep up: "Automatic" goes back to the lighter look, a choice by name stays', async () => {
  const auto = await open({ name: CARD, fine: () => true, step: 200 }); auto.tick(4); assert.equal(auto.data().preset, 'cine'); auto.tick(100); assert.equal(auto.data().preset, 'ps2'); assert.equal(auto.said.filter((m) => /too slow on this device/.test(m)).length, 1, 'and says so'); auto.tick(30); assert.equal(auto.data().preset, 'ps2', 'and does not swing back');
  const named = await open({ name: CARD, fine: () => true, step: 200, prefs: { preset: 'cine' } }); named.tick(104); assert.equal(named.data().preset, 'cine'); assert.ok(named.said.some((m) => /Enhanced PS2/.test(m) && /lighter/.test(m)), 'it is told what is lighter');
});

test('a renderer whose card keeps no light in floating-point pictures says so and draws as before', () => {
  const gl = new Proxy({ getExtension: () => null, getContextAttributes: () => ({}), getProgramParameter: () => true, getShaderParameter: () => true, getParameter: () => 'V3D 4.2', isContextLost: () => false }, { get: (t, k) => (k in t ? t[k] : /^[A-Z_0-9]+$/.test(String(k)) ? 1 : () => ({})) });
  const r = createRenderer({ width: 0, height: 0, getContext: () => gl, addEventListener() {} });
  assert.equal(r.name, 'V3D 4.2'); assert.equal(r.fine(true), false); assert.match(r.whyNotFine, /floating-point/); assert.equal(r.fine(true), false); assert.equal(r.fine(false), false);
});

test('closing the city lets the look rest, and opening it again looks afresh at what the machine can carry', async () => {
  const ui = await open({ name: CARD, fine: () => true, step: 1000 / 60 }); ui.tick(30); assert.equal(ui.frames.at(-1).level, 2);
  ui.tick(120, 1000 / 20); assert.equal(ui.frames.at(-1).level, 0, 'busy for a while');
  ui.view.close(); assert.equal(ui.asked.at(-1), false, 'what it drew into is given back');
  await ui.view.open(); ui.up.length = 0; ui.tick(3); assert.equal(ui.data().look, 'fine'); assert.equal(ui.data().preset, 'cine'); assert.equal(ui.frames.at(-1).level, 2);
  assert.ok(ui.up.some(([layer, mesh, n]) => layer === 0 && mesh > 3 && n > 0), 'the city goes up again');
});

test('a session of low effects keeps the lightest look through every other choice, until a look is chosen', async () => {
  const ui = await open({ name: CARD, fine: () => true, low: true }); ui.tick(2); assert.equal(ui.data().preset, 'lite');
  await ui.view.setPrefs({ mode: 'third', fov: 80 }); ui.tick(3); assert.equal(ui.data().preset, 'lite'); assert.deepEqual(ui.asked, []); assert.equal(ui.view.prefs().fov, 80);
  ui.view.setPreset('cine'); await new Promise((done) => setTimeout(done, 0)); ui.tick(3); assert.equal(ui.data().preset, 'cine');
});

test('a lower level of detail draws a smaller picture, and the best one draws every pixel', () => {
  const gl = new Proxy({ getExtension: () => ({}), getContextAttributes: () => ({}), getProgramParameter: () => true, getShaderParameter: () => true, getParameter: () => 'V3D 4.2', isContextLost: () => false, checkFramebufferStatus: () => 1 }, { get: (t, k) => (k in t ? t[k] : /^[A-Z_0-9]+$/.test(String(k)) ? 1 : () => ({})) });
  const r = createRenderer({ width: 1000, height: 500, getContext: () => gl, addEventListener() {} });
  let fine = r.fine(true); for (let i = 0; i < 500 && fine === 'wait'; i++) fine = r.fine(true);
  assert.equal(fine, true, r.whyNotFine);
  const drawn = [0, 1, 2, 3].map((level) => {
    r.draw({ viewProj: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), cam: [0, 0, 0], eye: [0, 2, 0], forward: [0, 0, 1], focus: [0, 0], half: 0, hours: 12, sky: null, preset: PRESETS.cine, env: envAt(12), time: 0, now: level, cssWidth: 1000, cssHeight: 500, dpr: 1, level, lamps: [], aspect: 2, fogScale: 1, pitch: 0 });
    return [r.stats.width, r.stats.height];
  });
  assert.deepEqual(drawn, LEVELS.map((l) => [Math.round(drawn[3][0] * l.scale), Math.round(drawn[3][1] * l.scale)]));
  for (let i = 1; i < 4; i++) assert.ok(drawn[i - 1][0] < drawn[i][0] && drawn[i - 1][1] < drawn[i][1], 'level ' + (i - 1) + ' is smaller than level ' + i);
});
