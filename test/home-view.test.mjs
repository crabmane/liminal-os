// The room on the screen, with a stand-in for the page and the renderer: opening and leaving, decorating
// by pointer and by keys, walking and using things, the PC, and a room or a graphics card that fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { DatabaseSync } from 'node:sqlite';
import { homeView } from '../src/ui/home/view.mjs';
import { homePanel } from '../src/ui/home/panel.mjs';
import { part, CATALOG } from '../src/core/home/catalog.mjs';
import { turnPoint, RISE } from '../src/ui/home/plan.mjs';

const { HomeStore } = createRequire(import.meta.url)('../src/core/home-store.js');
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
// A window with a clock of its own: run(n) draws n pictures a sixtieth of a second apart.
function setup({ gl = true, still = false, look = '3d', broken = false, empty = true, covered = () => false } = {}) {
  const { document, window } = parseHTML('<html><body><button id="from">x</button><section id="layer" hidden></section></body></html>');
  const layer = document.getElementById('layer'), queue = [], log = [], said = [], drawn = { frames: 0, uploads: 0 };
  let now = 1000;
  Object.assign(window, { requestAnimationFrame: (f) => queue.push(f), cancelAnimationFrame: () => { queue.length = 0; }, devicePixelRatio: 1 });
  Object.defineProperty(document, 'activeElement', { configurable: true, get: () => document.held ?? document.body });
  window.HTMLElement.prototype.focus = function () { document.held = this; };
  window.Element.prototype.getBoundingClientRect = function () { return { left: 0, top: 0, width: 1000, height: 700 }; };
  const db = new DatabaseSync(':memory:'), store = new HomeStore({ db }); if (empty) store.startOver(); store.setDesk({ look });
  if (broken) db.prepare('UPDATE home_steps SET room=?').run('nonsense');
  const names = { homeState: 'state', homeChange: 'change', homeIdea: 'idea', homeUndo: 'undo', homeRedo: 'redo', homeStartOver: 'startOver', homeDesk: 'setDesk' };
  const call = async (name, ...args) => { log.push([name, ...args]); if (!names[name]) throw Error('No ' + name); return structuredClone(store[names[name]](...args)); };
  const renderer = { name: 'SwiftShader', fine: () => false, upload: () => { drawn.uploads++; }, draw: () => { drawn.frames++; return true; }, dispose() { this.gone = true; } };
  let host = null; const pc = { on: false, shown: [], show(...a) { pc.on = true; pc.shown.push(a); }, hide() { pc.on = false; }, active: () => pc.on, refresh() {}, heard() {} };
  let left = 0, atLeaving = null; const opened = [], world = { id: 'w1' };
  const view = homeView({ layer, call, say: (t) => said.push(t), still: () => still, covered, hasPanel: () => true, open: (id) => opened.push(id), closed: () => { left++; atLeaving = document.activeElement?.id ?? ''; }, data: () => ({ worldId: world.id }), make: () => (gl ? renderer : null), pc: (h) => { host = h; return pc; } });
  // What was asked for is saved, and then drawn once more, as the next picture on a screen would.
  const step = () => { now += 1000 / 60; for (const f of queue.splice(0)) f(now); }, run = async (n = 1) => { for (let i = 0; i < n; i++) step(); await view.settled(); await wait(); step(); };
  const key = (k, more = {}) => { const e = new window.Event('keydown', { bubbles: true, cancelable: true }); Object.assign(e, { key: k, ...more }); (more.on ?? layer.querySelector('.home-stage')).dispatchEvent(e); };
  const up = (k) => { const e = new window.Event('keyup', { bubbles: true }); e.key = k; layer.querySelector('.home-stage').dispatchEvent(e); };
  const point = (type, x, y, more = {}) => { const e = new window.Event(type, { bubbles: true, cancelable: true }); Object.assign(e, { clientX: x, clientY: y, button: 0, pointerId: 1, ...more }); layer.querySelector('.home-stage').dispatchEvent(e); };
  const press = (label) => { const b = [...layer.querySelectorAll('button')].find((o) => o.textContent === label || o.getAttribute('aria-label') === label); assert.ok(b, 'button ' + label); b.dispatchEvent(new window.Event('click', { bubbles: true })); };
  return { document, window, layer, view, store, call, log, said, drawn, renderer, pc, run, key, up, point, press, opened, world, host: () => host, left: () => left, atLeaving: () => atLeaving, things: () => store.state().room.things };
}
// Where a place of the room is on the page.
const at2d = (v, x, y, z) => { const { plan, planAt, room } = v.view.look(), [a, b] = turnPoint(room.size, plan.turn, x, z); return [planAt.x + (plan.ox + a * plan.scale) * planAt.dot, planAt.y + (plan.oy + (b - y * RISE) * plan.scale) * planAt.dot]; };
const at3d = (v, x, y, z) => { const m = v.view.look().shot.viewProj, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * 500, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 350]; };

for (const look of ['3d', '2d']) test(`a thing is taken from the catalogue, put down, dragged, turned, copied and put away (${look})`, async () => {
  const v = setup({ look }), at = look === '2d' ? at2d : at3d;
  assert.equal(await v.view.show(), true); await v.run(2); assert.equal(v.layer.hidden, false); assert.equal(v.view.look().look, look);
  v.press('Decorate'); v.press('Lights'); v.layer.querySelector('[data-part="lamp_floor"]').dispatchEvent(new v.window.Event('click', { bubbles: true })); await v.run(2);
  assert.equal(v.view.look().hand, 'lamp_floor');
  v.point('pointermove', ...at(v, 3, 0, 3)); await v.run(2); v.point('pointerdown', ...at(v, 3, 0, 3)); v.point('pointerup', ...at(v, 3, 0, 3)); await v.run(2);
  const [t] = v.things(); assert.ok(Math.abs(t.x - 3) < 0.16 && Math.abs(t.z - 3) < 0.16, JSON.stringify(t)); assert.equal(v.view.look().chosen, 't1');
  // Held by its foot, so what the pointer means does not depend on its height.
  const grab = at(v, t.x, 0.02, t.z), to = at(v, t.x + 1, 0.02, t.z + 1);
  v.point('pointerdown', ...grab); v.point('pointermove', (grab[0] + to[0]) / 2, (grab[1] + to[1]) / 2); v.point('pointermove', ...to); await v.run(2); v.point('pointerup', ...to); await v.run(2);
  const moved = v.things()[0]; assert.ok(Math.abs(moved.x - t.x - 1) < 0.16 && Math.abs(moved.z - t.z - 1) < 0.16, JSON.stringify([t, moved]));
  v.key('r'); await v.run(1); assert.equal(v.things()[0].rot, 1); v.key('ArrowRight'); await v.run(1); assert.notDeepEqual([v.things()[0].x, v.things()[0].z], [moved.x, moved.z]);
  v.press('Copy'); await v.run(2); assert.equal(v.things().length, 2); v.key('Delete'); await v.run(1); assert.equal(v.things().length, 1);
  v.press('Undo'); await v.run(1); assert.equal(v.things().length, 2); v.press('Redo'); await v.run(1); assert.equal(v.things().length, 1);
  v.view.close(); assert.equal(v.layer.hidden, true); assert.equal(v.left(), 1); if (look === '3d') assert.equal(v.renderer.gone, true);
});

for (const look of ['3d', '2d']) test(`a small thing is put on a desk and a frame on the wall one points at (${look})`, async () => {
  const v = setup({ look }), at = look === '2d' ? at2d : at3d, frame = CATALOG.find((p) => p.picture && p.sits === 'wall');
  v.store.change({ do: 'add', part: 'desk_night', x: 4, z: 3 }); await v.view.show(); await v.run(2); v.press('Decorate');
  const top = part('desk_night').tops[0][4], put = async (id, ...p) => { v.layer.querySelector('[type=search]').value = part(id).name; v.layer.querySelector('[type=search]').dispatchEvent(new v.window.Event('input', { bubbles: true })); v.layer.querySelector(`[data-part="${id}"]`).dispatchEvent(new v.window.Event('click', { bubbles: true })); await v.run(1); v.point('pointermove', ...at(v, ...p)); await v.run(1); v.point('pointerdown', ...at(v, ...p)); v.point('pointerup', ...at(v, ...p)); await v.run(2); };
  await put('pc_tower', 4.2, top, 3.1); const pc = v.things()[1]; assert.equal(v.view.look().lv.get(pc.id).under, 't1'); assert.ok(Math.abs(pc.x - 4.2) < 0.16 && Math.abs(pc.z - 3.1) < 0.16, JSON.stringify(pc));
  await put(frame.id, 2, 1.7, 0); const f = v.things()[2]; assert.equal(f.rot, 0); assert.ok(Math.abs(f.x - 2) < 0.16 && Math.abs(f.y + frame.size[1] / 2 - 1.7) < 0.2, JSON.stringify(f));
  v.view.close();
});

test('decorating works with keys alone, and words, colours and pictures are changed on the card', async () => {
  const v = setup({ look: '2d' }), sign = CATALOG.find((p) => p.text && p.sits === 'wall'); v.store.change({ do: 'add', part: sign.id, x: 3, z: 0, y: 1.5 });
  await v.view.show(); await v.run(1); v.key('b'); await v.run(1); assert.equal(v.view.look().decorating, true);
  v.layer.querySelector('[data-thing="t1"]').dispatchEvent(new v.window.Event('click', { bubbles: true })); await v.run(1); assert.equal(v.view.look().chosen, 't1');
  const set = async (label, value) => { const i = v.layer.querySelector(`.home-card [aria-label="${label}"]`); assert.ok(i, label); i.value = value; i.dispatchEvent(new v.window.Event('change', { bubbles: true })); await v.run(1); };
  await set('What it says', 'Open <b>late</b>'); assert.equal(v.things()[0].text, 'Open <b>late</b>'); await set('Main', '#123456'); assert.equal(v.things()[0].c.$a, '#123456');
  v.press('Move up'); await v.run(1); assert.equal(v.things()[0].y, 1.6);
  v.key('Escape'); v.press('Lights'); v.layer.querySelector('[data-part="lamp_floor"]').dispatchEvent(new v.window.Event('click', { bubbles: true })); v.key('ArrowDown'); v.key('Enter'); await v.run(2); assert.equal(v.things().length, 2);
  // Escape goes back one step at a time and leaves the room at the end.
  v.key('Escape'); assert.equal(v.view.look().chosen, null); v.key('Escape'); assert.equal(v.view.look().decorating, false); v.key('Escape'); assert.equal(v.view.active(), false);
});

test('walls, floor, size, light and an idea are asked for and drawn; a refusal is said', async () => {
  const v = setup({ look: '2d' }); await v.view.show(); await v.run(1); v.press('Decorate'); v.press('Walls and floor'); v.press('Brick'); await v.run(1);
  assert.equal(v.store.state().room.finish.wall.id, 'brick'); v.press('Room and light'); v.press('Lamps only'); await v.run(1); assert.equal(v.store.state().room.mood, 'night');
  v.press('Ideas'); [...v.layer.querySelectorAll('.home-idea')][1].dispatchEvent(new v.window.Event('click', { bubbles: true })); await v.run(1); assert.ok(v.things().length > 5);
  const real = v.store.change; v.store.change = () => { throw Error('Not today.'); }; v.press('Walls and floor'); v.press('Brick'); await v.run(1); assert.equal(v.layer.querySelector('.home-say').textContent, 'Not today.'); v.store.change = real; v.view.close();
});

test('the owner walks by keys and by a press, is stopped by a desk, and walks out of what is put on them', async () => {
  const v = setup({ look: '2d' }); v.store.change({ do: 'add', part: 'desk_night', x: 3.5, z: 3 }); await v.view.show(); await v.run(1);
  const from = v.view.look().me; v.key('w'); await v.run(120); v.up('w'); const me = v.view.look().me; assert.ok(me.z < from.z && me.z > 3 + part('desk_night').size[2] / 2 - 0.02, String(me.z));
  v.point('pointerdown', ...at2d(v, 6, 0, 1)); v.point('pointerup', ...at2d(v, 6, 0, 1)); await v.run(400); const there = v.view.look().me; assert.ok(Math.hypot(there.x - 6, there.z - 1) < 0.35, JSON.stringify([there.x, there.z]));
  v.store.change({ do: 'add', part: 'desk_night', x: there.x, z: there.z }); await v.view.refresh(); v.world.id = 'w2'; await v.view.refresh(); await v.run(1); v.key('s'); await v.run(60); v.up('s'); assert.notEqual(v.view.look().me.z, there.z); v.view.close();
});

test('things near are used: a lamp switches, a chair is sat on, the PC is sat at and left', async () => {
  const v = setup({ look: '2d', still: true }), chair = CATALOG.find((p) => p.use === 'sit' && p.id.includes('desk')).id;
  v.store.change([{ do: 'add', part: 'desk_night', x: 2, z: 0.4 }, { do: 'add', part: 'pc_tower', x: 2, z: 0.4 }, { do: 'add', part: chair, x: 2, z: 1.2, rot: 2 }, { do: 'add', part: 'lamp_floor', x: 3.5, z: 4.8 }]); await v.view.show(); await v.run(2);
  assert.match(v.layer.querySelector('.home-use').textContent, /Switch off: Floor lamp/); v.key('e'); await v.run(1); assert.equal(v.things()[3].on, false); assert.equal(v.store.state().canUndo, true);
  v.press('Use the PC'); await v.run(2); assert.equal(v.pc.on, true); assert.equal(v.view.look().me.pose, 'sit'); assert.equal(v.layer.querySelector('.home-ui').hasAttribute('inert'), true);
  v.host().closed(); await v.run(1); assert.equal(v.pc.on, false); assert.equal(v.view.look().me.pose, 'stand'); assert.equal(v.layer.querySelector('.home-ui').hasAttribute('inert'), false);
  v.press('Use the PC'); await v.run(1); v.host().hang('p1'); await v.run(1); assert.equal(v.pc.on, false); assert.ok(part(v.view.look().hand).picture); v.host().open('command'); assert.deepEqual(v.opened, ['command']); assert.equal(v.view.active(), false);
});

test('without WebGL the room is shown in 2D and says so; a lost card does the same later', async () => {
  const v = setup({ gl: false }); await v.view.show(); await v.run(2); assert.equal(v.view.look().look, '2d'); assert.match(v.said.join(' '), /cannot draw the room in 3D/); assert.equal(v.store.state().desk.look, '3d', 'the choice is kept for another computer'); v.view.close();
  const w = setup(); await w.view.show(); await w.run(2); assert.ok(w.drawn.frames > 0); w.renderer.lost = true; await w.run(2); assert.equal(w.view.look().look, '2d'); assert.match(w.said.join(' '), /dropped the 3D room/); w.view.close();
});
test('leaving frees the page under the room first, and only then gives the focus back', async () => {
  const v = setup({ look: '2d' }), from = v.document.getElementById('from'); from.focus(); await v.view.show(); await v.run(1); v.layer.querySelector('.home-stage').focus();
  v.view.close(); assert.notEqual(v.atLeaving(), 'from'); assert.equal(v.document.activeElement, from);
});
test('nothing is drawn while nothing changes, and nothing at all after leaving', async () => {
  const v = setup({ still: true }); await v.view.show(); await v.run(40); const n = v.drawn.frames; await v.run(40); assert.equal(v.drawn.frames, n); v.view.close(); await v.run(5); assert.equal(v.drawn.frames, n);
});
test('a room that cannot be read says so and can be started over', async () => {
  const v = setup({ broken: true }); assert.equal(await v.view.show(), false); assert.match(v.layer.querySelector('[role=alert]').textContent, /could not be read/); v.press('Start over'); await wait(5); await v.run(2); assert.equal(v.layer.querySelector('[role=alert]'), null); assert.equal(v.view.look().room.things.length, 0); v.view.close();
});
test('the console page tells what the room holds and leads into it', async () => {
  const v = setup(), went = [], el = (tag, text, attrs = {}) => { const e = v.document.createElement(tag); if (text != null) e.textContent = text; for (const [k, x] of Object.entries(attrs)) if (x != null) e.setAttribute(k, x); return e; }, button = (t, f) => { const b = el('button', t); b.addEventListener('click', f); return b; }, row = (...i) => { const r = el('div'); r.append(...i); return r; };
  const page = await homePanel({ call: v.call, enterHome: (w) => went.push(w ?? {}), node: el, button, row, text: (t) => el('p', t) }); assert.match(page.textContent, /0 things, 0 pictures and 0 notes/);
  for (const b of page.querySelectorAll('button')) b.dispatchEvent(new v.window.Event('click')); assert.deepEqual(went, [{}, { atPc: true }]);
});

test('a wall thing keeps its place along the wall when it is turned, and in the hand the arrows move it along and up', async () => {
  const v = setup({ look: '2d' }), sign = CATALOG.find((p) => p.text && p.sits === 'wall'); v.store.change([{ do: 'setting', size: { w: 8, d: 4 } }, { do: 'add', part: sign.id, x: 6, z: 0, y: 1.5 }]);
  await v.view.show(); await v.run(1); v.key('b'); v.layer.querySelector('[data-thing="t1"]').dispatchEvent(new v.window.Event('click', { bubbles: true })); await v.run(1);
  v.key('r'); await v.run(1); let t = v.things()[0]; assert.equal(t.rot, 1); assert.ok(Math.abs(t.z - 3) < 0.3, JSON.stringify(t)); for (let i = 0; i < 3; i++) { v.key('r'); await v.run(1); } t = v.things()[0]; assert.equal(t.rot, 0); assert.ok(Math.abs(t.x - 6) < 0.5, JSON.stringify(t));
  v.key('Escape'); v.layer.querySelector('[type=search]').value = sign.name; v.layer.querySelector('[type=search]').dispatchEvent(new v.window.Event('input', { bubbles: true })); await v.run(1); v.layer.querySelector(`[data-part="${sign.id}"]`).dispatchEvent(new v.window.Event('click', { bubbles: true })); await v.run(1);
  v.key('r'); v.key('ArrowUp'); v.key('ArrowUp'); v.key('Enter'); await v.run(2); const [, a] = v.things(); assert.equal(a.rot, 1); assert.ok(a.y > (sign.y ?? 1.2), JSON.stringify(a)); v.view.close();
});
test('a control that is drawn again keeps its focus, and one that is gone gives it to the room', async () => {
  const v = setup({ look: '2d' }), sign = CATALOG.find((p) => p.text && p.sits === 'wall'); v.store.change({ do: 'add', part: sign.id, x: 3, z: 0, y: 1.5 });
  await v.view.show(); await v.run(1); v.key('b'); v.layer.querySelector('[data-thing="t1"]').dispatchEvent(new v.window.Event('click', { bubbles: true })); await v.run(1);
  const i = v.layer.querySelector('.home-card [aria-label="Main"]'); i.focus(); i.value = '#224466'; i.dispatchEvent(new v.window.Event('change', { bubbles: true })); await v.run(2);
  assert.equal(v.document.activeElement.getAttribute('aria-label'), 'Main'); assert.ok(v.document.activeElement.isConnected);
  const b = [...v.layer.querySelectorAll('.home-card button')].find((o) => /put away/i.test(o.textContent)); b.focus(); b.dispatchEvent(new v.window.Event('click', { bubbles: true })); await v.run(2);
  assert.equal(v.things().length, 0); assert.ok(v.document.activeElement.isConnected && v.layer.contains(v.document.activeElement), 'focus is still in the room'); v.view.close();
});
test('what was asked for in one world is never done in the next, and its room opens clean', async () => {
  const v = setup({ look: '2d' }); await v.view.show(); await v.run(1); v.press('Decorate'); v.press('Lights'); v.layer.querySelector('[data-part="lamp_floor"]').dispatchEvent(new v.window.Event('click', { bubbles: true })); await v.run(1); assert.equal(v.view.look().hand, 'lamp_floor');
  v.world.id = 'w2'; v.point('pointermove', ...at2d(v, 3, 0, 3)); v.point('pointerdown', ...at2d(v, 3, 0, 3)); v.point('pointerup', ...at2d(v, 3, 0, 3)); await v.view.refresh(); await v.run(2);
  assert.equal(v.things().length, 0); assert.equal(v.log.filter((c) => c[0] === 'homeChange').length, 0); const { hand, decorating, chosen } = v.view.look(); assert.deepEqual([hand, decorating, chosen], [null, false, null]); v.view.close();
});

test('after a press on a button the room still hears its keys, and a key from outside is the room\'s too', async () => {
  const v = setup({ look: '2d' }); await v.view.show(); await v.run(1); const on = [...v.layer.querySelectorAll('.home-bar button')].find((b) => b.textContent === 'Decorate'); on.focus();
  const from = v.view.look().me.z; v.key('w', { on }); await v.run(20); v.up('w'); assert.ok(v.view.look().me.z < from); v.key('b', { on }); assert.equal(v.view.look().decorating, true); v.key('Enter', { on }); assert.equal(v.view.look().decorating, true, 'Enter is the button\'s own'); v.key('b', { on });
  const e = { key: 'b', target: v.document.body, preventDefault() {}, stopPropagation() {} }; v.view.key(e); assert.equal(v.view.look().decorating, true); assert.equal(v.document.activeElement, v.layer.querySelector('.home-stage')); v.view.close();
});
test('a thing in the hand is never moved on beyond the wall unseen', async () => {
  const v = setup({ look: '2d' }); await v.view.show(); await v.run(1); v.press('Decorate'); v.press('Lights'); v.layer.querySelector('[data-part="lamp_floor"]').dispatchEvent(new v.window.Event('click', { bubbles: true })); await v.run(1);
  for (let i = 0; i < 90; i++) v.key('ArrowRight'); v.key('ArrowLeft'); v.key('ArrowLeft'); v.key('Enter'); await v.run(2); const [t] = v.things(), w = v.store.state().room.size.w; assert.ok(t.x < w - part('lamp_floor').size[0] / 2 - 0.05, JSON.stringify(t)); v.view.close();
});

// A page that can hold the mouse, as a browser does it: asked for from a press, told by an event, let go by Escape.
function mouse(v) {
  const stage = v.layer.querySelector('.home-stage'); let held = null; Object.defineProperty(v.document, 'pointerLockElement', { configurable: true, get: () => held });
  const say = () => v.document.dispatchEvent(new v.window.Event('pointerlockchange')); stage.requestPointerLock = async () => { held = stage; say(); }; v.document.exitPointerLock = () => { held = null; say(); };
  return { held: () => held === stage, turn: (movementX, movementY = 0) => v.point('pointermove', 0, 0, { movementX, movementY }), letGo: () => v.document.exitPointerLock() };
}
test('first person: the mouse turns the head, the dot says what is used, and Escape lets the mouse go before it leaves', async () => {
  const v = setup({ still: true }), chair = CATALOG.find((p) => p.use === 'sit' && p.id.includes('desk')).id;
  v.store.change([{ do: 'add', part: 'lamp_floor', x: 3.5, z: 2.6 }, { do: 'add', part: chair, x: 6, z: 5 }]); await v.view.show(); await v.run(2); const m = mouse(v);
  v.press('First person'); await v.run(2); assert.equal(v.view.look().inside, true); assert.equal(v.layer.dataset.inside, 'yes'); assert.equal(m.held(), true, 'a press on the button holds the mouse'); assert.equal(v.store.state().desk.look, 'first'); assert.match(v.layer.querySelector('.home-help').textContent, /lets the mouse go/);
  // It stands before the lamp and looks north at it; turned away there is nothing to use, turned back there is.
  const use = () => v.layer.querySelector('.home-use').textContent; assert.match(use(), /Floor lamp/, JSON.stringify(v.view.look().me)); assert.equal(v.layer.dataset.aim, 'yes'); const yaw = v.view.look().me.yaw;
  m.turn(200); m.turn(200); m.turn(200); await v.run(1); assert.ok(v.view.look().me.yaw > yaw + 1, 'to the right'); assert.equal(use(), ''); m.turn(-200); m.turn(-200); m.turn(-200); await v.run(1); assert.ok(Math.abs(v.view.look().me.yaw - yaw) < 1e-9); assert.match(use(), /Switch off: Floor lamp/);
  m.turn(0, -100); await v.run(1); assert.ok(v.view.look().me.pitch > 0, 'mouse up looks up'); m.turn(0, 9000); assert.ok(v.view.look().me.pitch >= -1.2); m.turn(0, -9000); m.turn(0, 100); m.turn(0, 60); await v.run(1);
  v.view.look(); v.point('pointerdown', 0, 0); await v.run(1); assert.equal(v.things()[0].on, false, 'a press uses what the dot is on');
  const z = v.view.look().me.z; v.key('w'); await v.run(6); v.up('w'); assert.ok(v.view.look().me.z < z, 'W walks where one looks');
  v.key('Escape'); assert.equal(m.held(), false); assert.equal(v.view.active(), true); v.key('Escape'); assert.equal(v.view.active(), true, 'the same press does not leave too'); await wait(320); v.key('Escape', { repeat: true }); assert.equal(v.view.active(), true, 'nor does holding it down'); v.key('Escape'); assert.equal(v.view.active(), false);
  // The next time the room opens as it was left.
  await v.view.show(); await v.run(2); assert.equal(v.view.look().inside, true); v.key('f'); await v.run(1); assert.equal(v.view.look().inside, false); assert.equal(v.store.state().desk.look, '3d'); v.view.close();
});
test('first person: one decorates from inside, the PC and the 2D view give the mouse back, and without WebGL it says why not', async () => {
  const v = setup({ still: true }); v.store.change([{ do: 'add', part: 'desk_night', x: 3.5, z: 0.4 }, { do: 'add', part: 'pc_tower', x: 3.5, z: 0.4 }]); await v.view.show(); await v.run(2); const m = mouse(v); v.key('f'); await v.run(2); assert.equal(m.held(), true);
  v.key('b'); await v.run(1); assert.deepEqual([m.held(), v.view.look().inside, v.view.look().decorating], [false, true, true]); v.press('Rugs'); const rug = v.layer.querySelector('[data-part]').getAttribute('data-part'); v.layer.querySelector(`[data-part="${rug}"]`).dispatchEvent(new v.window.Event('click', { bubbles: true }));
  v.point('pointermove', 500, 560); await v.run(1); v.point('pointerdown', 500, 560); v.point('pointerup', 500, 560); await v.run(2); const laid = v.things().at(-1), me = v.view.look().me; assert.equal(laid.part, rug); assert.ok(laid.z < me.z, 'it lies before the owner');
  const yaw = me.yaw; v.point('pointerdown', 900, 60); v.point('pointermove', 700, 60); v.point('pointerup', 700, 60); assert.notEqual(v.view.look().me.yaw, yaw, 'a drag beside the things looks round'); v.key('b'); await v.run(1);
  v.point('pointerdown', 500, 300); v.point('pointerup', 500, 300); await v.run(1); assert.equal(m.held(), true, 'a press on the picture holds the mouse again'); v.press('Use the PC'); await v.run(2); assert.equal(m.held(), false); assert.equal(v.pc.on, true); v.host().closed(); await v.run(1);
  v.point('pointerdown', 500, 300); v.point('pointerup', 500, 300); assert.equal(m.held(), true); v.press('2D'); await v.run(1); assert.equal(m.held(), false); assert.deepEqual([v.view.look().look, v.view.look().inside], ['2d', false]); v.view.close();
  // The card drops the picture, or the Finder takes the keyboard: the mouse is given back.
  const x = setup({ still: true }); await x.view.show(); await x.run(2); const n = mouse(x); x.key('f'); await x.run(1); x.renderer.lost = true; await x.run(2); assert.deepEqual([x.view.look().look, x.view.look().inside, n.held(), x.layer.dataset.inside], ['2d', false, false, 'no']); x.view.close();
  const y = setup({ still: true }); y.store.change([{ do: 'add', part: 'lamp_floor', x: 3.5, z: 2.4 }]); await y.view.show(); await y.run(2); const o = mouse(y); y.key('f'); await y.run(2); assert.match(y.layer.querySelector('.home-use').textContent, /Floor lamp/); y.layer.querySelector('.home-stage').dispatchEvent(new y.window.Event('blur')); assert.equal(o.held(), false);
  // Nothing is used through a wall that stands in between.
  y.store.change([{ do: 'add', part: 'wall_full', x: 3, z: 3.3 }, { do: 'add', part: 'wall_full', x: 4, z: 3.3 }]); y.world.id = 'again'; await y.view.refresh(); await y.run(2); assert.equal(y.view.look().inside, true); assert.equal(y.layer.querySelector('.home-use').textContent, '', JSON.stringify(y.view.look().me)); y.view.close();
  const w = setup({ gl: false }); await w.view.show(); await w.run(1); w.key('f'); await w.run(1); assert.deepEqual([w.view.look().look, w.view.look().inside], ['2d', false]); assert.equal([...w.layer.querySelectorAll('.home-bar button')].find((b) => b.textContent === 'First person').disabled, true); w.view.close();
});

test('the room stops drawing and does not replay held movement behind the idle cover', async () => {
  let covered = false;
  const v = setup({ look: '3d', covered: () => covered });
  await v.view.show(); await v.run(2);
  v.key('w'); covered = true;
  const { x, z } = v.view.look().me, frames = v.drawn.frames;
  await v.run(60);
  assert.equal(v.drawn.frames, frames);
  assert.deepEqual([v.view.look().me.x, v.view.look().me.z], [x, z]);
  v.key('w'); covered = false; await v.run(40);
  assert.deepEqual([v.view.look().me.x, v.view.look().me.z], [x, z]);
  v.key('w'); await v.run(40); v.up('w');
  assert.notEqual(v.view.look().me.z, z);
  v.view.close();
});
