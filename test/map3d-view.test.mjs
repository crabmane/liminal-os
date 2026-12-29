import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { DISTRICTS, GATES, SERVICES } from '../src/ui/colony-map.mjs';
import { project } from '../src/ui/city/math.mjs';
import { spot } from '../src/ui/map3d/scene.mjs';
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
    on: { district: (id) => calls.push(['district', id]), enter: (id) => calls.push(['enter', id]), crew: (id) => calls.push(['crew', id]), lost: (why) => calls.push(['lost', why]) },
    make: make ?? (() => renderer) });
  let now = 0;
  const tick = (ms = 40) => { now += ms; for (const fn of frames.splice(0)) fn(now); };
  const up = () => { const why = map.show(); const c = map.canvas(); if (c) c.getBoundingClientRect = () => ({ left: 0, top: 0, width: W, height: H }); return why; };
  const send = (type, x, y, over = {}) => { const e = new window.Event(type, { bubbles: true }); Object.assign(e, { pointerId: 1, button: 0, clientX: x, clientY: y, ...over }); map.canvas().dispatchEvent(e); };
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
  assert.match(s.map.canvas().getAttribute('aria-label'), /twelve districts/);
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

test('without WebGL2, or when the graphics card drops it, the map steps aside with a reason', () => {
  for (const make of [() => null, () => { throw Error('no context'); }]) {
    const s = stage({ make });
    assert.match(s.map.show(), /cannot draw the 3D map \(no WebGL2\), so the flat map stays/);
    assert.deepEqual([s.map.active(), s.layer.children.length, s.frames.length], [false, 0, 0]);
  }
  const s = stage(); s.up(); s.map.set(state); s.tick();
  s.renderer.lost = true; s.tick();
  assert.match(s.calls.at(-1)[1], /dropped the 3D map, so the flat map is back/);
  assert.deepEqual([s.map.active(), s.layer.children.length, s.renderer.disposed], [false, 0, true]);
  // Turned off by the owner: everything it put on the page is gone, and it can come back.
  const off = stage(); off.up(); off.tick(); off.map.hide();
  assert.deepEqual([off.map.active(), off.layer.children.length, off.renderer.disposed], [false, 0, true]);
  assert.equal(off.up(), null);
});
