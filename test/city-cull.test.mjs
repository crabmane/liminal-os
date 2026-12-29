// M19 of the Infinite City: blocks the camera cannot see are not drawn. The rule these tests keep
// is that leaving a block out never changes the picture: a block is dropped only when nothing it
// draws can reach the screen, and everything else is drawn exactly once.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as city from '../src/core/city/index.mjs';
import { outOfView, runsInView } from '../src/ui/city/cull.mjs';
import { createWorld, boundsOf } from '../src/ui/city/world.mjs';
import { cameraFor } from '../src/ui/city/camera.mjs';
import { createRenderer, STRIDE } from '../src/ui/city/gl.mjs';
import { PRESETS, envAt } from '../src/ui/city/scene.mjs';

const SEED = city.DEFAULT_SEED, CHUNK = city.CHUNK;
const worldFor = (preset = PRESETS.ps2) => { const w = createWorld(); w.set({ seed: SEED, edits: null, preset }); return w; };
const SPAWN = { x: 36, z: 52 };
const walker = (yaw, pitch = 0, at = SPAWN) => ({ mode: 'first', player: { ...at, yaw, pitch }, free: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, zoom: 70, fov: 70, back: 6 });
// Every camera the city has, from several places and turned several ways.
function cameras(radius) {
  const out = [];
  for (const at of [SPAWN, { x: 1, z: 1 }, { x: -200.5, z: 330.25 }, { x: 63.9, z: 63.9 }]) {
    for (let k = 0; k < 8; k++) for (const pitch of [-1.2, -0.4, 0, 0.5, 1.3]) {
      const yaw = k * Math.PI / 4 + 0.13;
      out.push(['first', cameraFor(walker(yaw, pitch, at), 16 / 9, radius)]);
      out.push(['third', cameraFor({ ...walker(yaw, pitch, at), mode: 'third' }, 4 / 3, radius)]);
      out.push(['free', cameraFor({ ...walker(0, 0, at), mode: 'free', free: { x: at.x + 20, y: 5 + k * 30, z: at.z - 15, yaw, pitch } }, 21 / 9, radius)]);
    }
    for (const zoom of [18, 70, 240]) for (const pan of [[0, 0], [90, -40]]) {
      out.push(['top', cameraFor({ ...walker(0, 0, at), mode: 'top', zoom, pan }, 16 / 9, radius)]);
      out.push(['iso', cameraFor({ ...walker(0, 0, at), mode: 'iso', zoom, pan }, 16 / 9, radius)]);
    }
  }
  return out;
}
// Where the shader puts a corner of an instance: the same sum as the vertex shader in gl.mjs.
function corners(m, i) {
  const c = Math.cos(m[i + 9]), s = Math.sin(m[i + 9]), out = [];
  for (let k = 0; k < 8; k++) {
    const px = (k & 1 ? 0.5 : -0.5) * m[i + 3], py = (k & 2 ? 1 : 0) * m[i + 4], pz = (k & 4 ? 0.5 : -0.5) * m[i + 5];
    out.push([c * px + s * pz + m[i], py + m[i + 1], -s * px + c * pz + m[i + 2]]);
  }
  return out;
}
const clip = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]];
const onScreen = ([x, y, z, w]) => w > 0 && Math.abs(x) <= w && Math.abs(y) <= w && Math.abs(z) <= w;

test('a block behind the walker is left out, the block underfoot and the blocks ahead are kept', () => {
  const world = worldFor(), { spans } = world.around(SPAWN.x, SPAWN.z, 3);
  assert.equal(spans.length, 49);
  const at = (i, j) => spans[(j + 3) * 7 + (i + 3)]; // around() lists rows of z, each from west to east
  // yaw 0 looks along the camera's forward; find which way that is from the matrix itself.
  const cam = cameraFor(walker(0), 16 / 9, 3), ahead = [Math.round(cam.target[0] - cam.eye[0]), Math.round(cam.target[2] - cam.eye[2])];
  assert.equal(Math.abs(ahead[0]) + Math.abs(ahead[1]), 1, 'yaw 0 looks along one axis');
  assert.equal(outOfView(cam.viewProj, at(0, 0).box), false, 'the block underfoot is drawn');
  assert.equal(outOfView(cam.viewProj, at(ahead[0], ahead[1]).box), false, 'the next block ahead is drawn');
  assert.equal(outOfView(cam.viewProj, at(2 * ahead[0], 2 * ahead[1]).box), false, 'and the one beyond it');
  assert.equal(outOfView(cam.viewProj, at(-2 * ahead[0], -2 * ahead[1]).box), true, 'two blocks behind is not');
  assert.equal(outOfView(cam.viewProj, at(-3 * ahead[0], -3 * ahead[1]).box), true);
  // Turned right round, the same two blocks swap.
  const back = cameraFor(walker(Math.PI), 16 / 9, 3);
  assert.equal(outOfView(back.viewProj, at(-2 * ahead[0], -2 * ahead[1]).box), false);
  assert.equal(outOfView(back.viewProj, at(2 * ahead[0], 2 * ahead[1]).box), true);
});

test('every solid a block draws stands inside the box the block is judged by', () => {
  for (const preset of [PRESETS.ps2, PRESETS.lite]) {
    const world = worldFor(preset);
    for (const [x, z] of [[SPAWN.x, SPAWN.z], [-500, 900], [4000, -2500]]) {
      const { spans, meshes } = world.around(x, z, 3);
      let checked = 0;
      for (const span of spans) {
        const [x0, z0, x1, z1, top, low] = span.box;
        meshes.forEach((mesh, n) => {
          for (let k = span.at[n]; k < span.at[n] + span.n[n]; k++) for (const [cx, cy, cz] of corners(mesh.data, k * STRIDE)) {
            assert.ok(cx >= x0 && cx <= x1 && cz >= z0 && cz <= z1 && cy <= top && cy >= low, `a corner at ${cx}, ${cy}, ${cz} is outside its block's box ${span.box}`);
            checked++;
          }
        });
        // A block's box is its own ground and little more: a box that swallowed its neighbours would
        // keep the test honest and cull nothing.
        assert.ok(x1 - x0 <= CHUNK + 24 && z1 - z0 <= CHUNK + 24, `a block's box is ${x1 - x0} by ${z1 - z0}`);
      }
      assert.ok(checked > 5000, 'the check looked at the city, not at nothing: ' + checked);
    }
  }
  assert.deepEqual(boundsOf([new Float32Array(0)], 'nothing'), 'nothing', 'a block with no solids keeps the box it was given');
  // A solid turned on the spot takes the room its turned shape needs: a beam 10 long and 2 wide.
  const beam = (rot) => { const m = new Float32Array(STRIDE); m.set([100, 3, 200, 10, 4, 2]); m[9] = rot; return boundsOf([m]).map((v) => Math.round(v * 100) / 100); };
  assert.deepEqual(beam(0), [94.75, 198.75, 105.25, 201.25, 7.25, 2.75]);
  assert.deepEqual(beam(Math.PI / 2), [98.75, 194.75, 101.25, 205.25, 7.25, 2.75]);
  const across = beam(Math.PI / 4), half = Math.round((12 / 2 / Math.SQRT2 + 0.25) * 100) / 100;
  assert.deepEqual(across.slice(0, 4), [100 - half, 200 - half, 100 + half, 200 + half]);
});

test('no block that is left out has a single corner of a solid on the screen, from any camera', () => {
  const world = worldFor();
  let dropped = 0, kept = 0, seenCorners = 0, state = 12345;
  const rand = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648; // the same points every run
  for (const at of [SPAWN, { x: 1, z: 1 }, { x: -200.5, z: 330.25 }, { x: 63.9, z: 63.9 }]) {
    world.touch(); // two of these places are in the same block: ask for its solids again all the same
    const { spans, meshes } = world.around(at.x, at.z, 3);
    for (const [mode, cam] of cameras(3)) {
      for (const span of spans) {
        if (!outOfView(cam.viewProj, span.box)) { kept++; continue; }
        dropped++;
        // Anywhere at all inside a dropped box is off the screen, not only where a solid happens to be.
        const [x0, z0, x1, z1, top, low] = span.box;
        for (let k = 0; k < 6; k++) {
          const point = [x0 + (x1 - x0) * rand(), low + (top - low) * rand(), z0 + (z1 - z0) * rand()];
          if (onScreen(clip(cam.viewProj, point))) assert.fail(`${mode} camera: ${point} is inside a block left out and on the screen`);
        }
        meshes.forEach((mesh, n) => {
          // Every 7th solid of a dropped block: enough to catch a wrong side, cheap enough to run always.
          for (let k = span.at[n]; k < span.at[n] + span.n[n]; k += 7) for (const corner of corners(mesh.data, k * STRIDE)) {
            seenCorners++;
            if (onScreen(clip(cam.viewProj, corner))) assert.fail(`${mode} camera: a solid of a block left out is on the screen at ${corner}`);
          }
        });
      }
    }
  }
  assert.ok(dropped > 5000 && kept > 2000, `the cameras both drop and keep blocks: ${dropped} dropped, ${kept} kept`);
  assert.ok(seenCorners > 100000, 'corners looked at: ' + seenCorners);
});

test('a walker looking along the street draws well under the whole loaded city, a map from above only what is under it', () => {
  const world = worldFor(), { spans } = world.around(SPAWN.x, SPAWN.z, 3);
  const total = spans.reduce((sum, s) => sum + s.n.reduce((a, b) => a + b, 0), 0);
  for (let k = 0; k < 8; k++) {
    const view = runsInView(cameraFor(walker(k * Math.PI / 4), 16 / 9, 3).viewProj, spans);
    const drawn = view.runs.flat().reduce((sum, [, n]) => sum + n, 0);
    assert.equal(view.total, 49);
    assert.ok(view.seen < 30, `looking ${k}/8 of a turn round, ${view.seen} of 49 blocks are in view`);
    assert.ok(drawn < total * 0.7 && drawn > 0, `${drawn} of ${total} solids`);
  }
  // Straight down from the walker's eye, almost nothing but the block underfoot.
  const down = runsInView(cameraFor(walker(0, -1.45), 16 / 9, 3).viewProj, spans);
  assert.ok(down.seen <= 9, 'looking at the ground: ' + down.seen);
  // The closest map shows 18 m either side of the walker: a block or two, never the 49.
  const map = runsInView(cameraFor({ ...walker(0), mode: 'top', zoom: 18 }, 16 / 9, 3).viewProj, spans);
  assert.ok(map.seen >= 1 && map.seen <= 6, 'the closest map: ' + map.seen);
  // The widest map is why so many blocks were loaded: it keeps nearly all of them. The screen is
  // wider than it is tall, so the rows of blocks beyond its top and bottom edges are left out.
  const wide = cameraFor({ ...walker(0), mode: 'top', zoom: 420 }, 16 / 9, 3), far = worldFor().around(SPAWN.x, SPAWN.z, wide.radius);
  const widest = runsInView(wide.viewProj, far.spans);
  assert.ok(widest.seen >= far.spans.length * 0.8 && widest.seen <= far.spans.length, `the widest map: ${widest.seen} of ${far.spans.length}`);
});

test('what is drawn is every solid of the blocks in view, once, and neighbours in the buffer are one run', () => {
  const world = worldFor(), { spans, meshes } = world.around(SPAWN.x, SPAWN.z, 3);
  // The spans tile each joined buffer end to end, in order, with nothing between and nothing left over.
  meshes.forEach((mesh, n) => {
    let next = 0;
    for (const s of spans) { assert.equal(s.at[n], next); next += s.n[n]; }
    assert.equal(next, mesh.count, 'mesh ' + n);
  });
  for (const [, cam] of cameras(3).slice(0, 60)) {
    const view = runsInView(cam.viewProj, spans), seen = spans.filter((s) => !outOfView(cam.viewProj, s.box));
    assert.equal(view.seen, seen.length);
    view.runs.forEach((runs, n) => {
      const drawn = new Uint8Array(meshes[n].count);
      for (const [first, count] of runs) { assert.ok(count > 0); for (let k = first; k < first + count; k++) drawn[k]++; }
      const want = new Uint8Array(meshes[n].count);
      for (const s of seen) want.fill(1, s.at[n], s.at[n] + s.n[n]);
      assert.deepEqual(drawn, want, 'mesh ' + n);
      for (let r = 1; r < runs.length; r++) assert.ok(runs[r][0] > runs[r - 1][0] + runs[r - 1][1], 'two runs that touch were not joined');
    });
  }
  // Everything in view is one run per mesh; nothing in view is no run at all.
  const all = runsInView(cameraFor({ ...walker(0), mode: 'top', zoom: 420 }, 16 / 9, 3).viewProj, spans);
  assert.deepEqual(all.runs.map((r) => r.length), meshes.map((m) => (m.count ? 1 : 0)));
  const none = runsInView(cameraFor({ ...walker(0), mode: 'free', free: { x: 5000, y: 40, z: 5000, yaw: 0, pitch: 0 } }, 16 / 9, 3).viewProj, spans);
  assert.deepEqual([none.seen, none.runs.flat().length], [0, 0]);
});

// A stand-in for WebGL2 that records what is asked to be drawn and from where in the bound buffer.
function fakeCanvas() {
  const calls = [], state = { buffer: null, vao: null };
  const pointers = new Map(); // vao -> { loc: [buffer, offset] }
  const own = {
    getShaderParameter: () => true, getProgramParameter: () => true, getUniformLocation: (p, name) => name, getExtension: () => null,
    createBuffer: () => ({ id: 'buffer' }), createVertexArray: () => ({ id: 'vao' }), createShader: () => ({}), createProgram: () => ({}),
    bindBuffer(target, b) { state.buffer = b; },
    bindVertexArray(v) { state.vao = v; },
    vertexAttribPointer(loc, size, type, norm, stride, offset) { if (!pointers.has(state.vao)) pointers.set(state.vao, {}); pointers.get(state.vao)[loc] = [state.buffer, offset, stride]; },
    drawArraysInstanced(mode, first, verts, count) { calls.push({ vao: state.vao, count, verts, at: { ...(pointers.get(state.vao) ?? {}) } }); },
    drawArrays() {},
  };
  const gl = new Proxy(own, { get: (t, k) => (k in t ? t[k] : /^[A-Z_0-9]+$/.test(String(k)) ? 1 : () => {}) });
  return { canvas: { width: 0, height: 0, getContext: () => gl, addEventListener() {} }, calls };
}
const frameFor = (cam, more = {}) => ({ viewProj: cam.viewProj, cam: cam.fogFrom, fogScale: cam.fogScale, pitch: cam.pitch, env: envAt(12), preset: PRESETS.ps2, time: 0, cssWidth: 800, cssHeight: 450, dpr: 1, ...more });

test('the renderer draws the city as the runs in view, and whole when told to or when it is not the city', () => {
  const { canvas, calls } = fakeCanvas(), renderer = createRenderer(canvas);
  const world = worldFor(), { spans, meshes } = world.around(SPAWN.x, SPAWN.z, 3);
  const total = meshes.reduce((sum, m) => sum + m.count, 0);
  meshes.forEach((mesh, i) => renderer.upload(i, mesh.data, mesh.count, 0));
  renderer.spans(spans);
  // Two people in layer 1: they are not the city, and are drawn whatever the camera sees.
  renderer.upload(0, new Float32Array(2 * STRIDE), 2, 1);
  const cam = cameraFor(walker(0), 16 / 9, 3), view = runsInView(cam.viewProj, spans), want = view.runs.flat().reduce((sum, [, n]) => sum + n, 0);
  assert.ok(want < total, 'this camera leaves blocks out');

  calls.length = 0;
  assert.equal(renderer.draw(frameFor(cam)), true);
  assert.equal(renderer.stats.instances, want + 2);
  assert.deepEqual([renderer.stats.blocks, renderer.stats.blocksInView], [49, view.seen]);
  assert.equal(calls.reduce((sum, c) => sum + c.count, 0), want + 2);
  // Each run is drawn from where it starts in the block-after-block buffer: 56 bytes an instance,
  // with the four parts of an instance at their own places in it.
  const runs = view.runs.flat();
  assert.equal(calls.length, runs.length + 1, 'one draw a run, and one for the people');
  runs.forEach(([first, count], k) => {
    assert.equal(calls[k].count, count);
    assert.deepEqual([1, 2, 3, 4].map((loc) => calls[k].at[loc][1] - first * STRIDE * 4), [0, 12, 24, 40], 'run ' + k);
    assert.ok([1, 2, 3, 4].every((loc) => calls[k].at[loc][2] === STRIDE * 4));
  });
  assert.ok(runs.some(([first]) => first > 0), 'some run starts past the start of its buffer');

  // Told not to cull (the benchmark's switch): everything, one draw a mesh, from the start of the buffer.
  calls.length = 0;
  renderer.draw(frameFor(cam, { cull: false }));
  assert.equal(renderer.stats.instances, total + 2);
  assert.deepEqual([renderer.stats.blocks, renderer.stats.blocksInView], [49, 49]);
  assert.ok(calls.slice(0, -1).every((c) => c.at[1][1] === 0), 'a whole mesh is drawn from the start of its buffer');
  assert.equal(calls.length, meshes.filter((m) => m.count).length + 1);

  // A room takes the city's place in layer 0: it has no blocks and is always drawn whole, even though
  // the last city frame left the pointers in the middle of a buffer.
  renderer.draw(frameFor(cam));
  const room = new Float32Array(30 * STRIDE);
  renderer.spans(null);
  meshes.forEach((mesh, i) => renderer.upload(i, i === 0 ? room : new Float32Array(0), i === 0 ? 30 : 0, 0));
  calls.length = 0;
  renderer.draw(frameFor(cam));
  assert.equal(renderer.stats.instances, 32);
  assert.deepEqual([renderer.stats.blocks, renderer.stats.blocksInView], [0, 0]);
  assert.equal(calls[0].count, 30);
  assert.equal(calls[0].at[1][1], 0, 'the room is drawn from the start of its buffer');
  // An empty list is the same as none: nothing is ever hidden for want of spans.
  renderer.spans([]);
  renderer.draw(frameFor(cam));
  assert.equal(renderer.stats.instances, 32);
});

// ---- in the window --------------------------------------------------------------------------------
test('the city hands the renderer its blocks, takes them away for a room, and has a switch to draw everything', async () => {
  const { parseHTML } = await import('linkedom');
  const { cityView } = await import('../src/ui/city/view.mjs');
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const layer = document.getElementById('city-layer'), log = [], frames = [];
  const state = { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, found: [], canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } };
  const stats = { instances: 12, width: 1, height: 1, blocks: 49, blocksInView: 7 };
  const renderer = () => ({ stats, draw: (frame) => { frames.push(frame); return true; },
    upload: (mesh, data, n, index = 0) => { if (index === 0) log.push(['upload', mesh, n]); },
    spans: (list) => log.push(['spans', list]) });
  const kept = city.normalizePrefs({});
  let covered = false;
  const view = cityView({ layer, renderer, covered: () => covered, call: async (name) => (name.startsWith('cityPrefs') ? kept : state), say: () => {}, hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  const key = (k) => { const e = new document.defaultView.Event('keydown', { bubbles: true, cancelable: true }); e.key = k; layer.querySelector('.city-canvas').dispatchEvent(e); };
  let clock = 0;
  const tick = (n = 1) => { for (let i = 0; i < n; i++) view.frame(clock += 100); };
  await view.open(); tick(3);

  // The city went up block after block, and the list of where each block lies came with it.
  const first = log.findIndex(([what]) => what === 'spans');
  assert.ok(first >= 4, 'the four meshes are uploaded before their blocks are named');
  assert.deepEqual(log.slice(first - 4, first).map(([what, mesh]) => [what, mesh]), [['upload', 0], ['upload', 1], ['upload', 2], ['upload', 3]]);
  const spans = log[first][1], side = 2 * PRESETS[layer.dataset.preset].radius + 1;
  assert.equal(spans.length, side * side);
  log.slice(first - 4, first).forEach(([, mesh, n]) => assert.equal(spans.reduce((sum, s) => sum + s.n[mesh], 0), n, 'the blocks add up to the mesh that was uploaded'));
  assert.equal(frames.at(-1).cull, true);

  // The benchmark's switch: every loaded block is drawn while it is set, and only then.
  layer.dataset.cull = 'off'; tick(1);
  assert.equal(frames.at(-1).cull, false);
  delete layer.dataset.cull; tick(1);
  assert.equal(frames.at(-1).cull, true);
  // What the last frame drew is on the layer once a second, for the benchmark to read.
  tick(12);
  assert.equal(layer.dataset.blocks, '7/49'); assert.equal(layer.dataset.solids, '12');

  // Under the owner's own room nothing is drawn, and the city goes on where it was.
  covered = true; const n = frames.length, at = view.where(); tick(5); assert.equal(frames.length, n);
  covered = false; tick(1); assert.equal(frames.length, n + 1); assert.deepEqual([view.where().x, view.where().z], [at.x, at.z]);

  // Into a room: the blocks are taken away before the room's solids take their place.
  const office = city.directory(SEED).find((b) => b.id === 'enterprise.office') ?? city.directory(SEED)[0], door = city.doorStep(office);
  assert.equal(view.stand(door[0], door[1]), true); tick(2);
  const before = log.length;
  key('r'); tick(2);
  assert.ok(layer.dataset.inside, 'the walker is inside');
  const since = log.slice(before), cleared = since.findIndex(([what, list]) => what === 'spans' && list === null);
  assert.ok(cleared >= 0, 'the renderer was told the city is gone');
  assert.ok(since.slice(0, cleared).every(([what]) => what !== 'upload'), 'and told before the room went up');
  assert.ok(since.slice(cleared + 1).some(([what]) => what === 'upload'));
  assert.ok(since.slice(cleared + 1).every(([what]) => what !== 'spans'), 'a room has no blocks');

  // And out again: the city goes back up with its blocks.
  const inRoom = log.length;
  key('r'); tick(2);
  assert.equal(layer.dataset.inside, undefined);
  const back = log.slice(inRoom).filter(([what]) => what === 'spans');
  assert.equal(back.length, 1);
  assert.equal(back[0][1].length, side * side);
});
