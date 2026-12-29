import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { DISTRICTS, GATES, SERVICES } from '../src/ui/colony-map.mjs';
import { project } from '../src/ui/city/math.mjs';
import { PAWN_MAX, spot } from '../src/ui/map3d/scene.mjs';
import { HOME, LIMITS, cameraOf, corners, createMap3d, fitDistance, inside } from '../src/ui/map3d/view.mjs';

// The 3D colony map without a graphics card: a stand-in renderer writes down what it was asked to
// draw. The picture itself is checked in the real window by scripts/accept-ui.js.
const W = 1180, H = 720;
function stage({ make, still = false, wanted = () => true, area = () => null, display = { effects: 'full' } } = {}) {
  const { document, window } = parseHTML('<!doctype html><html data-lighting="night"><body><div class="canvas"></div></body></html>');
  const frames = [], calls = [], drawn = [], uploads = [];
  const layer = document.querySelector('.canvas');
  Object.defineProperty(document, 'defaultView', { configurable: true, value: { requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; }, cancelAnimationFrame() { frames.length = 0; } } });
  const renderer = { lost: false, disposed: false, stats: { draws: 0 }, upload: (mesh, data, count, at) => uploads.push({ mesh, count, layer: at, ok: data.every(Number.isFinite) }), draw: (f) => { drawn.push(f); return true; }, dispose() { this.disposed = true; } };
  const map = createMap3d({ layer, display: () => display, still: () => still, wanted, area,
    on: { district: (id) => calls.push(['district', id]), enter: (id) => calls.push(['enter', id]), crew: (id) => calls.push(['crew', id]), lost: (why, focused) => calls.push(['lost', why, focused]) },
    make: make ?? (() => renderer) });
  let now = 0;
  const tick = (ms = 40) => { now += ms; for (const fn of frames.splice(0)) fn(now); };
  const up = () => { const why = map.show(); const c = map.canvas(); if (c) c.getBoundingClientRect = () => ({ left: 0, top: 0, width: W, height: H }); return why; };
  const send = (type, x, y, over = {}) => { const e = new window.Event(type, { bubbles: true }); Object.assign(e, { pointerId: 1, button: 0, clientX: x, clientY: y, ...over }); (over.on ?? map.canvas()).dispatchEvent(e); return e; };
  return { document, layer, map, renderer, frames, calls, drawn, uploads, tick, up, send, window };
}
const status = Object.fromEntries(DISTRICTS.map((d) => [d.id, { short: d.id + ' line', alert: d.id === 'industrial' }]));
const state = { selected: 'archive', status, crew: [{ id: 'ada', district: 'nexus', color: '#ff9c5a' }, { id: 'bo', district: 'mall', color: null }], picked: null, ride: null, caseMark: null };

test('at home the whole colony stands inside the part of the picture no window covers', () => {
  for (const free of [{ x0: -1, x1: 1, y0: -1, y1: 1 }, { x0: -0.98, x1: 0.36, y0: -0.7, y1: 0.75 }, { x0: -0.4, x1: 0.9, y0: -0.5, y1: 0.8 }]) {
    const aspect = W / H, { distance, centre } = fitDistance({ aspect, free }), cam = cameraOf(HOME, { aspect, distance, centre });
    for (const d of DISTRICTS) for (const p of corners(spot(d.id))) {
      const s = project(cam.viewProj, ...p);
      assert.ok(s && s[0] >= free.x0 - 1e-3 && s[0] <= free.x1 + 1e-3 && s[1] >= free.y0 - 1e-3 && s[1] <= free.y1 + 1e-3, `${d.id} ${s}`);
    }
  }
});

test('the 3D map stands where the flat map stands: left is left, and what is nearer the bottom is nearer', () => {
  const cam = cameraOf(HOME, { aspect: W / H, ...fitDistance({ aspect: W / H, free: { x0: -1, x1: 1, y0: -1, y1: 1 } }) });
  const at = (id) => { const s = spot(id); return project(cam.viewProj, s.x, s.y, s.z); };
  for (const a of DISTRICTS) for (const b of DISTRICTS) {
    if (a.at[0] - b.at[0] > 110) assert.ok(at(a.id)[0] > at(b.id)[0], `${a.id} is right of ${b.id}`);
    if (a.at[1] - b.at[1] > 60) assert.ok(at(a.id)[1] < at(b.id)[1], `${a.id} is below ${b.id}`);
  }
});

test('the sky meets the cloud sea where the ground ends, at every tilt', () => {
  for (const tilt of [LIMITS.tilt[0], 0.3, HOME.tilt]) for (const centre of [[0, 0], [-0.3, 0.12]]) {
    const cam = cameraOf({ ...HOME, tilt }, { aspect: W / H, distance: 400, centre });
    // The renderer's own sum for the height `y` of the picture (0 at the bottom): nothing at the horizon.
    const y = (cam.horizon + 1) / 2;
    assert.ok(Math.abs(y * 1.4 - 0.2 + cam.pitch * 0.6) < 1e-9);
    const far = project(cam.viewProj, 0, 0, -200000);
    if (far) assert.ok(Math.abs(far[1] - cam.horizon) < 0.01, `${far[1]} ${cam.horizon}`);
  }
});

test('a point is inside an outline or outside it, whatever order the outline comes in', () => {
  const square = [[0, 0], [10, 10], [10, 0], [0, 10], [5, 5]];
  assert.deepEqual([[5, 5], [1, 9], [11, 5], [-1, 5], [5, 10.5]].map(([x, y]) => inside(square, x, y)), [true, true, false, false, false]);
  assert.equal(inside([[0, 0], [1, 1]], 0.5, 0.5), false, 'a line has no inside');
});

test('the map shows the state it is handed: names, live words, the selection and the alerts', () => {
  const s = stage();
  assert.equal(s.up(), null);
  s.map.set(state); s.tick();
  const labels = [...s.layer.querySelectorAll('.map3d-label')];
  assert.deepEqual(labels.map((l) => l.dataset.district), DISTRICTS.map((d) => d.id));
  assert.deepEqual(labels.map((l) => l.querySelector('strong').textContent), DISTRICTS.map((d) => d.short));
  assert.equal(labels.find((l) => l.dataset.district === 'mall').querySelector('.map3d-status').textContent, 'MALL LINE');
  assert.deepEqual(labels.filter((l) => l.classList.contains('current')).map((l) => l.dataset.district), ['archive']);
  assert.deepEqual(labels.filter((l) => l.classList.contains('alert')).map((l) => l.dataset.district), ['industrial']);
  assert.equal(s.layer.querySelector('.map3d-labels').getAttribute('aria-hidden'), 'true', 'the district list under the map is the way in for a keyboard and a screen reader');
  assert.match(s.map.canvas().getAttribute('aria-label'), /twelve districts.*four gates lead to plots where nothing is built yet/);
  assert.ok(s.uploads.length && s.uploads.every((u) => u.ok), 'every number handed to the renderer is a number');
  assert.deepEqual([...new Set(s.uploads.map((u) => u.layer))].sort(), [0, 1]);
  assert.equal(s.drawn.length, 1);
  assert.ok([...s.drawn[0].viewProj].every(Number.isFinite));
  // Markup in a status is words, not markup.
  s.map.set({ ...state, status: { ...status, mall: { short: '<img src=x>' } } });
  assert.equal(s.layer.querySelectorAll('.map3d-label img').length, 0);
});

test('a press picks the district or the crew member under it, a drag turns the map and picks nothing', () => {
  const s = stage();
  s.up(); s.map.set(state); s.tick();
  const cam = () => cameraOf(s.map.camera(), { aspect: W / H, ...fitDistance({ aspect: W / H, free: { x0: -1, x1: 1, y0: 1 - (H - 34) / H * 2, y1: 1 } }) });
  const page = (x, y, z) => { const q = project(cam().viewProj, x, y, z); return [(q[0] + 1) / 2 * W, (1 - q[1]) / 2 * H]; };
  for (const id of ['backrooms', 'residential', 'hypernet', 'observatory']) {
    const at = spot(id), [x, y] = page(at.x, at.y, at.z);
    s.send('pointerdown', x, y); s.send('pointerup', x + 1, y + 1);
    assert.deepEqual(s.calls.at(-1), ['district', id]);
  }
  const before = s.calls.length;
  s.send('pointerdown', 10, 10); s.send('pointerup', 10, 10);
  assert.equal(s.calls.length, before, 'the sky is not a district');
  // A drag turns and tilts, inside its limits, and is not a press.
  const at = spot('nexus'), [x, y] = page(at.x, at.y, at.z);
  s.send('pointerdown', x, y); s.send('pointermove', x + 200, y + 4000); s.send('pointerup', x + 200, y + 4000);
  assert.equal(s.calls.length, before);
  assert.notEqual(s.map.camera().yaw, 0);
  assert.equal(s.map.camera().tilt, LIMITS.tilt[1]);
  s.map.reset();
  assert.deepEqual(s.map.camera(), { ...HOME });
  for (let i = 0; i < 90; i++) s.tick(16);
  // The other button moves the map and leaves its turn alone.
  s.send('pointerdown', 300, 300, { button: 2 }); s.send('pointermove', 360, 300, { button: 2 }); s.send('pointerup', 360, 300, { button: 2 });
  assert.deepEqual([s.map.camera().yaw, s.map.camera().x < 0, s.calls.length], [0, true, before]);
  s.map.reset();
  for (let i = 0; i < 40; i++) s.map.zoom(1.5);
  assert.equal(s.map.camera().zoom, LIMITS.zoom[1]);
  s.map.reset(); s.tick();
  // A label is pressed like its island.
  s.layer.querySelector('.map3d-label[data-district="mall"]').dispatchEvent(new s.window.Event('click'));
  assert.deepEqual(s.calls.at(-1), ['district', 'mall']);
});

test('an arrow key points where it points on the picture, whichever way the colony is turned', () => {
  const s = stage(), near = (a, b) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6, `${a} ${b}`);
  s.up();
  near(s.map.way(1, 0), [1, 0]); near(s.map.way(0, 1), [0, 1]);
  s.map.turn(Math.PI);
  near(s.map.way(1, 0), [-1, 0]); near(s.map.way(0, -1), [0, 1]);
});

test('nothing is drawn while nothing changes and nothing may move, nor while the map is out of sight', () => {
  const calm = stage({ still: true });
  calm.up(); calm.map.set(state);
  for (let i = 0; i < 5; i++) calm.tick();
  assert.equal(calm.drawn.length, 1, 'one picture for one state');
  assert.equal(calm.drawn[0].time, 0);
  calm.map.set({ ...state, selected: 'mall' }); calm.tick(); calm.tick();
  assert.equal(calm.drawn.length, 2, 'and one more when the state changes');
  let seen = false;
  const hidden = stage({ wanted: () => seen });
  hidden.up(); hidden.map.set(state);
  for (let i = 0; i < 5; i++) hidden.tick();
  assert.equal(hidden.drawn.length, 0);
  seen = true; hidden.tick(); hidden.tick();
  assert.equal(hidden.drawn.length, 2, 'it goes on when it is looked at again, and an animated map goes on by itself');
});

test('a computer that cannot keep up gets one good still picture, and a rough one while the colony is turned', () => {
  const quick = stage(); quick.up(); quick.map.set(state);
  for (let i = 0; i < 60; i++) quick.tick(34);
  assert.deepEqual([quick.map.stats().level, quick.drawn.at(-1).dpr, quick.drawn.length], [0, 2, 60], 'one that keeps up draws on, as sharp as it began');
  const slow = stage(); slow.up(); slow.map.set(state);
  for (let i = 0; i < 40; i++) slow.tick(120);
  assert.equal(slow.map.stats().level, 3);
  const count = slow.drawn.length;
  for (let i = 0; i < 10; i++) slow.tick(16);
  assert.equal(slow.drawn.length, count, 'nothing moves by itself any more');
  assert.equal(slow.drawn.at(-1).dpr, 1.5);
  slow.map.turn(0.5); slow.tick(16);
  assert.equal(slow.drawn.at(-1).dpr, 0.66, 'rough while it is turned');
  for (let i = 0; i < 80; i++) slow.tick(16);
  assert.equal(slow.drawn.at(-1).dpr, 1.5, 'and good again when it has come to rest');
  const rested = slow.drawn.length;
  for (let i = 0; i < 10; i++) slow.tick(16);
  assert.equal(slow.drawn.length, rested);
  // A long pause between two pictures is no sign of a slow computer.
  const calm = stage({ still: true }); calm.up(); calm.map.set(state); calm.tick();
  for (let i = 0; i < 12; i++) { calm.map.turn(0.1); calm.tick(5000); calm.tick(16); }
  assert.equal(calm.map.stats().level, 0);
});

test('the camera glides to where it was sent, the short way round, and with less motion it is there at once', () => {
  const s = stage(); s.up(); s.map.set(state); s.tick();
  const first = [...s.drawn.at(-1).viewProj];
  s.map.turn(0.6); s.tick(16);
  const second = [...s.drawn.at(-1).viewProj];
  assert.notDeepEqual(second, first);
  for (let i = 0; i < 90; i++) s.tick(16);
  const there = [...s.drawn.at(-1).viewProj];
  assert.notDeepEqual(there, second, 'it was not there with the first step');
  const calm = stage({ still: true }); calm.up(); calm.map.set(state); calm.tick(); calm.map.turn(0.6); calm.tick(16);
  assert.deepEqual([...calm.drawn.at(-1).viewProj].map((n) => n.toFixed(4)), there.map((n) => n.toFixed(4)));
  // From just left of straight behind to just right of it is a small turn, not a whole one.
  const round = stage(); round.up(); round.map.set(state); round.tick();
  round.map.turn(3.1); for (let i = 0; i < 120; i++) round.tick(16);
  const behind = round.drawn.at(-1).cam[2];
  round.map.turn(0.1); let front = -Infinity;
  for (let i = 0; i < 60; i++) { round.tick(16); front = Math.max(front, round.drawn.at(-1).cam[2]); }
  assert.ok(behind < 0 && front < behind + 5, 'the camera stayed behind the colony');
});

test('zooming keeps the place under the pointer, and a district chosen while near is brought to the middle', () => {
  const s = stage({ still: true }); s.up(); s.map.set(state); s.tick();
  const at = spot('observatory'), on = () => { const q = project(s.drawn.at(-1).viewProj, at.x, 0, at.z); return [(q[0] + 1) / 2 * W, (1 - q[1]) / 2 * H]; };
  const before = on();
  for (let i = 0; i < 4; i++) { s.map.zoom(1.18, ...before); s.tick(16); }
  assert.ok(Math.hypot(on()[0] - before[0], on()[1] - before[1]) < 45, `${before} ${on()}`);
  s.map.set({ ...state, selected: 'hypernet' }); s.tick(16);
  assert.deepEqual([s.map.camera().x, s.map.camera().z], [spot('hypernet').x, spot('hypernet').z]);
  s.map.reset(); s.tick(16);
  s.map.set({ ...state, selected: 'mall' });
  assert.deepEqual([s.map.camera().x, s.map.camera().z], [0, 0], 'from afar every district is in view already');
});

test('the hour and the effects are followed even when nothing else changes, and the four gates have their signs', () => {
  const s = stage({ still: true }); s.up(); s.map.set(state); s.tick(); s.tick();
  assert.equal(s.drawn.length, 1);
  s.document.documentElement.dataset.lighting = 'day'; s.tick(); s.tick();
  assert.equal(s.drawn.length, 2);
  assert.notDeepEqual(s.drawn[1].env, s.drawn[0].env);
  assert.deepEqual([...s.layer.querySelectorAll('[data-gate]')].map((g) => g.textContent), GATES.map((g) => g.side + ' gate · ' + g.name));
  const labels = s.layer.querySelector('.map3d-labels');
  assert.equal(labels.classList.contains('near'), false, 'from afar a sign is short');
  s.map.zoom(2); s.tick();
  assert.equal(labels.classList.contains('near'), true);
});

test('a layer that is switched off is not drawn, and takes its signs with it', () => {
  const s = stage({ still: true }), count = () => { const seen = {}; for (const u of s.uploads) if (u.layer === 0) seen[u.mesh] = u.count; return Object.values(seen).reduce((a, b) => a + b, 0); };
  const doors = () => [...s.layer.querySelectorAll('[data-door]')].map((d) => !d.hidden);
  s.up(); s.map.set({ ...state, layers: ['concourse', 'transit', 'hidden'] }); s.tick();
  const all = count(), uploads = s.uploads.filter((u) => u.layer === 0).length;
  assert.deepEqual(doors(), [true, true]);
  s.map.set({ ...state, layers: ['concourse', 'transit', 'hidden'], selected: 'mall' }); s.tick();
  assert.equal(s.uploads.filter((u) => u.layer === 0).length, uploads, 'the scenery is made again only when it changes');
  s.map.set({ ...state, layers: ['concourse', 'transit'] }); s.tick();
  assert.deepEqual(doors(), [false, false]);
  const open = count();
  assert.ok(open < all);
  s.map.set({ ...state, layers: ['transit'] }); s.tick();
  assert.ok(count() < open);
  // A ride is on the transit layer: with it off there is no car without a track.
  const live = () => s.uploads.filter((u) => u.layer === 1).slice(-4).reduce((a, u) => a + u.count, 0);
  const [service] = SERVICES.filter((x) => x.kind !== 'lift'), car = { service: service.id, from: service.stops[0], to: service.stops[1], p: 0.5, ahead: service.stops[1] };
  const none = live(); s.map.set({ ...state, layers: ['transit'], ride: car }); s.tick(); const riding = live();
  s.map.set({ ...state, layers: [], ride: car }); s.tick();
  assert.ok(riding > none && live() === none, `${none} ${riding} ${live()}`);
  s.map.set({ ...state, layers: ['concourse', 'transit', 'service'] }); s.tick();
  assert.ok(count() > open, 'the service deck hangs under the walkways');
});

test('a wheel or a drag that begins on a label is meant for the map, and a plain press stays the label\'s own', () => {
  const s = stage({ still: true }); s.up(); s.map.set(state); s.tick();
  let held = null, focused = 0; s.map.canvas().setPointerCapture = (id) => { held = id; }; s.map.canvas().focus = () => { focused++; };
  const label = s.layer.querySelector('.map3d-label[data-district="mall"]'), on = label.querySelector('strong');
  s.send('wheel', 400, 300, { on, deltaY: -1 });
  assert.ok(s.map.camera().zoom > 1, 'the wheel zooms');
  s.map.reset(); s.tick();
  s.send('pointerdown', 400, 300, { on });
  assert.equal(held, null, 'the label keeps the pointer until it is dragged, or it would never be clicked');
  s.send('pointermove', 402, 301, { on }); assert.equal(s.map.camera().yaw, 0);
  s.send('pointermove', 500, 300, { on }); assert.equal(held, 1);
  s.send('pointermove', 560, 300); s.send('pointerup', 560, 300);
  assert.notEqual(s.map.camera().yaw, 0, 'the drag turns the colony');
  assert.deepEqual([s.calls.length, focused], [0, 1], 'and picks nothing; the map has the keyboard now');
  s.send('pointerdown', 400, 300, { on }); s.send('pointerup', 400, 300, { on });
  assert.equal(s.calls.length, 0, 'the picture leaves a press to the label');
  label.dispatchEvent(new s.window.Event('click'));
  assert.deepEqual(s.calls, [['district', 'mall']]);
  // Pressed on a label and let go over something else, where the map hears nothing of it.
  const yaw = s.map.camera().yaw;
  s.send('pointerdown', 400, 300, { on, buttons: 1 }); s.send('pointermove', 600, 300, { buttons: 0 }); s.send('pointermove', 700, 300, { buttons: 0 });
  assert.equal(s.map.camera().yaw, yaw, 'a hand that holds nothing turns nothing');
  s.send('pointerdown', 400, 300, { on, buttons: 1 }); s.send('pointermove', 600, 300, { buttons: 1 }); s.send('pointerup', 600, 300, { buttons: 0 });
  assert.notEqual(s.map.camera().yaw, yaw);
});

test('a district pressed on the picture stays under the pointer, so a double press goes into that one', () => {
  const s = stage({ still: true }); s.up(); s.map.set(state); s.tick();
  s.map.zoom(2.5); s.tick();
  const from = s.map.camera(), pick = (id) => { s.map.set({ ...state, selected: id }); s.tick(); };
  s.layer.querySelector('.map3d-label[data-district="hypernet"]').dispatchEvent(new s.window.Event('click'));
  pick('hypernet');
  assert.deepEqual(s.map.camera(), from);
  // A press on the island itself, wherever it lies now.
  let hit = null; for (let y = 5; y < H && !hit; y += 10) for (let x = 5; x < W && !hit; x += 10) if (s.map.under(x, y)?.district && s.map.under(x, y).district !== 'hypernet') hit = [x, y, s.map.under(x, y).district];
  s.send('pointerdown', hit[0], hit[1]); s.send('pointerup', hit[0], hit[1]);
  assert.deepEqual(s.calls.at(-1), ['district', hit[2]]);
  pick(hit[2]);
  assert.deepEqual(s.map.camera(), from);
  // The list and the arrow keys still bring their choice to the middle, the same district too.
  pick('archive'); assert.deepEqual([s.map.camera().x, s.map.camera().z], [spot('archive').x, spot('archive').z]);
  pick(hit[2]); assert.deepEqual([s.map.camera().x, s.map.camera().z], [spot(hit[2]).x, spot(hit[2]).z]);
  // Asked for by name while it is the chosen one already: the page says so itself.
  s.map.slide(300, 0); s.map.centre(hit[2]); assert.deepEqual([s.map.camera().x, s.map.camera().z], [spot(hit[2]).x, spot(hit[2]).z]);
  s.map.reset(); s.map.centre('mall'); assert.deepEqual([s.map.camera().x, s.map.camera().z], [0, 0], 'from afar it is in view already');
});

test('a computer that was only busy for a moment gets its good picture back, and a slow one is asked less and less often', () => {
  const s = stage(); s.up(); s.map.set(state);
  const run = (ms, step) => { for (let i = 0; i < ms / step; i++) s.tick(step); }, level = () => s.map.stats().level;
  const slow = () => { for (let i = 0; i < 40 && level() < 3; i++) s.tick(120); };
  slow(); assert.equal(level(), 3);
  run(2000, 40); assert.equal(level(), 3, 'not at once');
  run(29000, 40); assert.equal(level(), 2);
  run(62000, 40); assert.equal(level(), 0, 'one level at a time, back to the best');
  // A try that lasted has worked: the next busy moment is a first one again.
  run(31000, 40);
  for (let n = 0; n < 3; n++) { slow(); run(29000, 40); assert.equal(level(), 3); run(3000, 40); assert.equal(level(), 2, 'half a minute each time'); run(92000, 40); assert.equal(level(), 0); }
  // One that is slow again after each try waits twice as long for the next.
  slow(); const waits = [];
  for (let n = 0; n < 4; n++) { let ms = 0; while (level() === 3 && ms < 1e6) { s.tick(40); ms += 40; } waits.push(Math.round(ms / 1000)); slow(); }
  assert.deepEqual(waits.map((w, i) => (i ? Math.round(w / waits[i - 1] * 10) / 10 : 1)), [1, 2, 2, 2], waits.join());
});

test('a crew member on the 3D map is called what the flat map calls them, and more than fit are a number', () => {
  const many = Array.from({ length: PAWN_MAX + 3 }, (_, i) => ({ id: 'm' + i, title: 'Crew ' + i + ' · active', district: 'mall', color: null, status: 'active' }));
  const s = stage({ still: true }); s.up(); s.map.set({ ...state, crew: [...many, { id: 'solo', title: 'Solo · idle', district: 'archive', color: null }] }); s.tick();
  const more = (id) => s.layer.querySelector(`.map3d-label[data-district="${id}"] .map3d-more`).textContent;
  assert.deepEqual([more('mall'), more('archive'), more('nexus')], ['+3 crew', '', '']);
  const seen = new Set();
  for (let y = 4; y < H; y += 8) for (let x = 4; x < W; x += 8) if (s.map.under(x, y)?.crew) { s.send('pointermove', x, y); seen.add(s.map.canvas().title); }
  assert.ok(seen.has('Solo · idle') && seen.has('Crew 0 · active'), [...seen].join());
  s.map.set(state); assert.equal(more('mall'), '');
});

test('where names lie over each other the farther one steps back', () => {
  const s = stage({ still: true }); s.up(); s.map.set(state); s.tick();
  for (const l of s.layer.querySelectorAll('.map3d-label')) Object.defineProperty(l, 'offsetWidth', { configurable: true, value: 120 });
  const behind = () => [...s.layer.querySelectorAll('.map3d-label.behind')].map((l) => l.dataset.district);
  s.map.tilt(-1); s.map.turn(0.4); s.map.zoom(0.5); s.tick(16); s.tick(16);
  const low = behind();
  assert.ok(low.length > 0 && low.length < 9, low.join());
  s.map.tilt(2); s.map.zoom(4); s.tick(16);
  assert.ok(behind().length < low.length, 'from above there is room for all');
});

test('without WebGL2, or when the graphics card drops it, the map steps aside with a reason', (t) => {
  // No WebGL2 is one thing; a fault on the way to the first picture is another, and is written down.
  const said = t.mock.method(console, 'error', () => {});
  for (const [make, why, faults] of [[() => null, /cannot draw the 3D map \(no WebGL2\), so the flat map stays/, 0], [() => { throw Error('City shader: line 3'); }, /^The 3D map could not start on this computer, so the flat map stays\.$/, 1]]) {
    const s = stage({ make });
    assert.match(s.map.show(), why);
    assert.deepEqual([s.map.active(), s.layer.children.length, s.frames.length, said.mock.callCount()], [false, 0, 0, faults]);
  }
  assert.match(String(said.mock.calls[0].arguments[1]), /City shader: line 3/);
  const s = stage(); s.up(); s.map.set(state); s.tick();
  Object.defineProperty(s.document, 'activeElement', { configurable: true, value: s.map.canvas() });
  s.renderer.lost = true; s.tick();
  assert.match(s.calls.at(-1)[1], /dropped the 3D map, so the flat map is back/);
  assert.equal(s.calls.at(-1)[2], true, 'the page is told that the picture had the keyboard');
  assert.deepEqual([s.map.active(), s.layer.children.length, s.renderer.disposed], [false, 0, true]);
  // Turned off by the owner: everything it put on the page is gone, and it can come back.
  const off = stage(); off.up(); off.tick(); off.map.hide();
  assert.deepEqual([off.map.active(), off.layer.children.length, off.renderer.disposed], [false, 0, true]);
  assert.equal(off.up(), null);
});
