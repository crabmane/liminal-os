import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { INKS, DOTS, validPicture } from '../src/core/home/room.mjs';
import { app as pad, blank, paint, resize, steps, STARTERS } from '../src/ui/home/apps/pad.mjs';
import { app as hyper } from '../src/ui/home/apps/hypernet.mjs';
import { app as floor, press, solve, make, SIZES } from '../src/ui/home/apps/floor.mjs';

// A stand-in for the shell: the window it gives a program and the host behind it, no more than the contract says.
function setup(t, program, { world = t.name, pictures = [], crew = [], notes = [], still = true, arg } = {}) {
  const { window, document } = parseHTML('<html><body><div class="home-pc"></div></body></html>');
  const calls = [], said = [], told = [], hung = [];
  const state = { room: { name: 'Attic', things: [{}, {}, {}] }, desk: { picture: null }, pictures: [...pictures], notes };
  const data = { worldLabel: world, projects: [{ id: 'p1', label: 'One' }], crew, receipts: [{}, {}], jobs: [{}, {}, {}, {}], paused: false };
  const host = {
    doc: document, root: document.querySelector('.home-pc'), data: () => data, state: () => state, still: () => still, say() {},
    refuse: null,
    async call(name, ...args) {
      calls.push([name, ...args]);
      if (host.refuse) throw Error(host.refuse);
      if (name === 'homePictureSave') {
        const [p] = args; validPicture(p);
        const id = p.id ?? 'p' + (state.pictures.reduce((n, x) => Math.max(n, Number(x.id.slice(1))), 0) + 1);
        return { pictures: [...state.pictures.filter((x) => x.id !== id), { ...p, id }], id };
      }
      if (name === 'homeDesk') return { ...state.desk, ...args[0] };
      if (name === 'homePictureRemove') return { ...state, pictures: state.pictures.filter((x) => x.id !== args[0]), desk: { picture: null } };
      throw Error('unexpected ' + name);
    },
    changed(part) { told.push(part); Object.assign(state, part); made.refresh?.(); },
    hang: (id) => hung.push(id),
  };
  const el = (tag, text, attrs = {}) => { const e = document.createElement(tag); if (text != null) e.textContent = text; for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v); return e; };
  const body = document.querySelector('.home-pc').appendChild(el('div'));
  const titles = [];
  const win = { doc: document, body, host, el, button: (label, go, attrs) => { const b = el('button', label, { type: 'button', ...attrs }); b.addEventListener('click', go); return b; },
    world, title: (s) => titles.push(s), say: (s, bad) => said.push([s, !!bad]), alert() {}, front: () => true, close() {} };
  const made = program.start(win, arg) ?? {};
  t.after(() => made.close?.());
  const $ = (q) => body.querySelector(q);
  const named = (name) => [...body.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === name || b.textContent === name);
  const click = (name) => { const b = named(name); assert.ok(b, 'a button called ' + name); b.click(); };
  const fire = (node, type, props) => { const e = new window.Event(type, { bubbles: true, cancelable: true }); for (const [k, v] of Object.entries(props ?? {})) Object.defineProperty(e, k, { value: v }); node.dispatchEvent(e); return e; };
  return { made, body, host, state, data, calls, said, told, hung, titles, $, named, click, fire };
}
const tick = () => new Promise((r) => setImmediate(r));
const at = (side, x, y) => y * side + x;
const inked = (dots, side) => [...dots].flatMap((c, i) => (c === '.' ? [] : [[i % side, Math.floor(i / side)]]));

test('each tool draws what it says', () => {
  const side = 16, e = blank(side);
  assert.equal(e, '.'.repeat(256));
  assert.deepEqual(inked(paint(e, side, 'pen', [2, 3], [2, 3], '7'), side), [[2, 3]]);
  assert.deepEqual(inked(paint(e, side, 'line', [0, 0], [3, 3], '7'), side), [[0, 0], [1, 1], [2, 2], [3, 3]]);
  assert.equal(inked(paint(e, side, 'box', [1, 1], [4, 4], '7'), side).length, 12);
  assert.equal(inked(paint(e, side, 'solid', [4, 4], [1, 1], '7'), side).length, 16);
  const ring = paint(e, side, 'box', [1, 1], [4, 4], '7'), filled = paint(ring, side, 'fill', [2, 2], [2, 2], 'e');
  assert.equal([...filled].filter((c) => c === 'e').length, 4);
  assert.equal([...filled].filter((c) => c === '7').length, 12);
  assert.equal(paint(filled, side, 'eraser', [2, 2], [2, 2], '7')[at(side, 2, 2)], '.');
  const two = paint(e, side, 'pen', [1, 5], [1, 5], '3', true);
  assert.deepEqual(inked(two, side), [[1, 5], [14, 5]]);
});

test('a new size keeps the drawing in the middle, and steps go back and forward', () => {
  const dot = paint(blank(16), 16, 'pen', [8, 8], [8, 8], '5');
  assert.deepEqual(inked(resize(dot, 16, 32), 32), [[16, 16]]);
  assert.equal(resize(resize(dot, 16, 24), 24, 16), dot);
  const s = steps(0, 50);
  for (let i = 1; i <= 60; i++) s.push(i);
  let n = 0; while (s.canUndo()) { s.undo(); n++; }
  assert.equal(n, 50);
  assert.equal(s.redo(), 11);
  s.push(99); assert.equal(s.canRedo(), false);
});

test('starters and icons are pictures the room can read', () => {
  assert.ok(STARTERS.length >= 5 && STARTERS.length <= 6);
  for (const s of STARTERS) assert.doesNotThrow(() => validPicture({ name: s.name, side: s.side, dots: s.dots }), s.name);
  for (const a of [pad, hyper, floor]) {
    assert.match(a.icon, new RegExp(`^[${DOTS}.]{256}$`), a.id);
    assert.ok(a.name && a.about && a.size.length === 2);
  }
  assert.equal(INKS.length, 32);
});

// The canvas is 160 pixels wide here, so one dot of 16 is ten pixels.
const drag = (s, from, to = from) => {
  const c = s.$('canvas'); c.getBoundingClientRect = () => ({ left: 0, top: 0, width: 160, height: 160 });
  const p = ([x, y]) => ({ clientX: x * 10 + 5, clientY: y * 10 + 5, button: 0, pointerId: 1 });
  s.fire(c, 'pointerdown', p(from)); s.fire(c, 'pointermove', p(to)); s.fire(c, 'pointerup', p(to));
};
const saved = async (s) => { s.click('Save'); await tick(); return s.calls.findLast((c) => c[0] === 'homePictureSave')[1]; };

test('the pad draws by pointer and keys, undoes, mirrors, resizes and saves', async (t) => {
  const s = setup(t, pad);
  s.$('[data-ink="7"]').click();
  drag(s, [0, 0], [3, 0]);
  let p = await saved(s);
  assert.equal(p.dots.slice(0, 5), '7777.');
  assert.equal(p.id, undefined);
  assert.equal(s.told.at(-1).pictures.length, 1);
  s.click('Undo'); s.click('Undo');
  assert.equal((await saved(s)).dots, blank(16));
  s.click('Redo'); s.click('Mirror');
  drag(s, [1, 2]);
  p = await saved(s);
  assert.equal(p.id, 'p1', 'saving again writes the same picture');
  assert.equal(p.dots[at(16, 14, 2)], '7');
  s.click('Mirror'); s.click('Box'); drag(s, [2, 5], [6, 9]);
  s.click('Full box'); drag(s, [8, 5], [9, 6]);
  s.click('Fill'); s.$('[data-ink="e"]').click(); drag(s, [4, 7]);
  s.click('Eraser'); drag(s, [0, 0]);
  s.click('Pick a colour'); drag(s, [4, 7]);
  assert.equal(s.$('[data-ink="e"]').getAttribute('aria-pressed'), 'true');
  s.click('Line'); drag(s, [0, 15], [15, 15]);
  p = await saved(s);
  assert.equal(p.dots[0], '.'); assert.equal(p.dots[at(16, 4, 7)], 'e'); assert.equal(p.dots[at(16, 2, 5)], '7');
  assert.equal(p.dots.slice(at(16, 0, 15)), 'e'.repeat(16));
  // keys: the cursor starts in the middle
  s.click('Pen');
  const c = s.$('canvas');
  s.fire(c, 'keydown', { key: 'ArrowRight' }); s.fire(c, 'keydown', { key: ' ' });
  assert.equal((await saved(s)).dots[at(16, 9, 8)], 'e');
  s.click('32 dots');
  p = await saved(s);
  assert.equal(p.side, 32); assert.equal(p.dots[at(32, 17, 16)], 'e');
  assert.doesNotThrow(() => validPicture(p));
});

test('the pad hangs a picture, sets the wallpaper, copies and removes with the right calls', async (t) => {
  const s = setup(t, pad);
  drag(s, [3, 3]);
  s.click('Hang it in my room'); await tick();
  assert.deepEqual(s.hung, ['p1']);
  s.click('Use as wallpaper'); await tick();
  assert.deepEqual(s.calls.at(-1), ['homeDesk', { picture: 'p1' }]);
  assert.deepEqual(s.told.at(-1), { desk: { picture: 'p1' } });
  assert.equal(s.calls.filter((c) => c[0] === 'homePictureSave').length, 1, 'nothing changed, so no second save');
  s.click('Save a copy'); await tick();
  assert.equal(s.calls.at(-1)[1].id, undefined);
  assert.equal(s.state.pictures.length, 2);
  s.click('Remove'); await tick();
  assert.equal(s.calls.at(-1)[0], 'homePictureSave', 'one press only asks');
  s.click('Press again to remove'); await tick();
  assert.deepEqual(s.calls.at(-1), ['homePictureRemove', 'p2']);
  assert.equal(s.told.at(-1).pictures.length, 1);
  assert.match(s.body.textContent, /Not saved yet/);
});

test('a refused save keeps the drawing, and it is still there when the pad is opened again', async (t) => {
  const s = setup(t, pad, { world: 'kept' });
  drag(s, [3, 3]);
  s.host.refuse = 'Your album holds 40 pictures. Remove one first.';
  s.click('Hang it in my room'); await tick();
  assert.deepEqual(s.said.at(-1), ['Your album holds 40 pictures. Remove one first.', true]);
  assert.deepEqual(s.hung, []);
  assert.match(s.body.textContent, /Not saved yet/);
  s.made.close();
  const again = setup(t, pad, { world: 'kept' });
  assert.equal((await saved(again)).dots[at(16, 3, 3)], '5');
});

test('a saved picture opens by its number, and undo brings the drawing back', async (t) => {
  const cat = { id: 'p3', name: 'Cat', side: 16, dots: STARTERS[1].dots };
  const s = setup(t, pad, { pictures: [cat] });
  drag(s, [0, 0]);
  s.made.show('p3');
  assert.equal(s.$('input').value, 'Cat');
  assert.equal((await saved(s)).dots, cat.dots);
  s.click('Undo');
  assert.equal((await saved(s)).dots[0], '5');
  const t2 = setup(t, pad, { world: 'other', pictures: [cat], arg: 'p3' });
  assert.equal((await saved(t2)).id, 'p3');
});

const crew = [{ id: 'a', label: 'Ada', role: 'Builder', agent: false, status: 'active', mood: 55, energy: 70, faction: 'Lantern Guild' },
  { id: 'b', label: '<img src=x onerror=alert(1)>', role: 'Reviewer', agent: true, status: 'idle' }];

test('hypernet shows its pages, goes back and forward, and never shows a note', (t) => {
  const s = setup(t, hyper, { crew, pictures: [{ id: 'p1', name: 'Moon', side: 16, dots: STARTERS[0].dots }], notes: [{ id: 'n1', title: 'SECRET-TITLE', text: 'SECRET-TEXT' }] });
  const page = () => s.$('.hyper-page').textContent, address = () => s.$('input').value;
  const go = (to) => { s.$('input').value = to; return s.fire(s.$('form'), 'submit'); };
  assert.equal(address(), 'hyper://home');
  assert.match(s.body.textContent, /No network: these pages are made on this computer/);
  assert.match(page(), /Crew2.*Projects1.*Receipts2.*Jobs4/s);
  assert.equal(go('hyper://crew').defaultPrevented, true);
  assert.match(page(), /Ada/); assert.match(page(), /<img src=x/);
  assert.equal(s.body.querySelectorAll('img').length, 0);
  s.click('Ada');
  assert.equal(address(), 'hyper://crew/ada');
  assert.match(page(), /Builder/); assert.match(page(), /Lantern Guild.*simulation/s); assert.match(page(), /70/);
  s.click('Back'); assert.equal(address(), 'hyper://crew');
  s.click('<img src=x onerror=alert(1)>');
  assert.match(page(), /Reviewer/); assert.doesNotMatch(page(), /simulation/);
  assert.equal(s.body.querySelectorAll('img').length, 0);
  s.click('Back'); s.click('Back'); assert.equal(address(), 'hyper://home');
  s.click('Forward'); assert.equal(address(), 'hyper://crew');
  go('my-page'); assert.equal(address(), 'hyper://my-page');
  assert.match(page(), /Attic/); assert.match(page(), /3 things/); assert.match(page(), /Moon/); assert.match(page(), /[Nn]otes are private/);
  for (const to of ['home', 'crew', 'crew/ada', 'my-page', 'help', 'n1', 'notes']) { go(to); assert.doesNotMatch(s.body.textContent, /SECRET/, to); }
  go('help'); assert.match(page(), /Escape.*Enter.*WASD/s);
  go('https://example.com'); assert.match(page(), /no page at that address/);
  s.click('Home'); assert.equal(address(), 'hyper://home');
  s.click('Forward'); assert.equal(address(), 'hyper://home', 'going somewhere drops the way forward');
  s.data.crew = []; s.made.refresh(); assert.match(page(), /Crew0/);
  assert.equal(s.made.show('help'), undefined); assert.equal(address(), 'hyper://help');
});

test('the floor: press, solve and make are right for 200 floors', () => {
  const dark = Array(25).fill(false);
  assert.equal(press(dark, 0).filter(Boolean).length, 3);
  assert.equal(press(dark, 12).filter(Boolean).length, 5);
  assert.deepEqual(press(press(dark, 7), 7), dark);
  assert.deepEqual(solve(dark), []);
  assert.equal(solve(dark.map((_, i) => i === 0)), null, 'one lit corner alone cannot be put out');
  assert.equal(solve(press(press(dark, 3), 19)).length, 2);
  let seed = 1; const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const names = Object.keys(SIZES);
  assert.equal(names.length, 3);
  for (let i = 0; i < 200; i++) {
    const length = names[i % 3], board = make(length, rand), way = solve(board);
    assert.ok(way, 'solvable');
    assert.ok(way.length >= SIZES[length].min && way.length <= SIZES[length].max, `${length}: ${way.length}`);
    assert.deepEqual(way.reduce(press, board), dark);
    // no shorter way exists: check the four ways a 5 by 5 floor can have
    for (const quiet of [[0, 2, 4, 5, 7, 9, 15, 17, 19, 20, 22, 24], [0, 1, 3, 4, 10, 11, 13, 14, 20, 21, 23, 24]]) {
      assert.deepEqual(quiet.reduce(press, board), board);
      const other = new Set(way); for (const q of quiet) other.has(q) ? other.delete(q) : other.add(q);
      assert.ok(other.size >= way.length);
    }
  }
});

test('the floor is won through its buttons, counts moves and starts again', (t) => {
  const s = setup(t, floor);
  const cells = () => [...s.body.querySelectorAll('[aria-label^="Office windows"] button')];
  const lit = () => cells().map((b) => b.getAttribute('aria-label').endsWith(', lit'));
  assert.equal(cells().length, 25);
  assert.match(cells()[7].getAttribute('aria-label'), /^Window row 2, column 3, (lit|dark)$/);
  const start = lit(), way = solve(start);
  assert.match(s.body.textContent, new RegExp(`Can be done in ${way.length}`));
  cells()[way[0]].click();
  assert.match(s.body.textContent, /Moves: 1\b/);
  s.click('Start this floor again');
  assert.deepEqual(lit(), start); assert.match(s.body.textContent, /Moves: 0\b/);
  for (const i of way) cells()[i].click();
  assert.match(s.body.textContent, /Every window is dark/);
  assert.match(s.said.at(-1)[0], new RegExp(`${way.length} moves`));
  cells()[0].click();
  assert.ok(lit().every((x) => !x), 'a finished shift stays dark');
  s.click('Long shift');
  assert.ok(solve(lit()).length >= SIZES.long.min); assert.match(s.body.textContent, /Moves: 0\b/);
  s.click('New floor'); assert.ok(lit().some(Boolean));
  const tab = () => cells().findIndex((b) => b.getAttribute('tabindex') === '0');
  assert.equal(tab(), 0);
  s.fire(cells()[0], 'keydown', { key: 'ArrowRight' }); s.fire(cells()[1], 'keydown', { key: 'ArrowDown' });
  assert.equal(tab(), 6);
});

test('no timer is left after close', async (t) => {
  const live = new Set(), real = [globalThis.setTimeout, globalThis.clearTimeout, globalThis.setInterval];
  globalThis.setTimeout = (f, ms) => { const id = real[0](() => { live.delete(id); f(); }, ms); live.add(id); return id; };
  globalThis.clearTimeout = (id) => { live.delete(id); real[1](id); };
  globalThis.setInterval = () => assert.fail('no program repeats on a timer');
  t.after(() => { [globalThis.setTimeout, globalThis.clearTimeout, globalThis.setInterval] = real; });
  const s = setup(t, pad, { still: false, pictures: [{ id: 'p1', name: 'x', side: 16, dots: blank(16) }], arg: 'p1' });
  s.click('Remove');
  assert.ok(live.size > 0, 'the second press is waited for');
  const others = [setup(t, hyper, { still: false }), setup(t, floor, { still: false })];
  for (const x of [s, ...others]) x.made.close?.();
  assert.equal(live.size, 0);
});

test('following a link and opening a picture keep the focus in their program', async (t) => {
  const watch = (s) => { const doc = s.host.doc, win = doc.defaultView; let held = doc.body; Object.defineProperty(doc, 'activeElement', { configurable: true, get: () => (held?.isConnected ? held : doc.body) }); win.HTMLElement.prototype.focus = function () { held = this; }; return () => doc.activeElement; };
  const web = setup(t, hyper), at = watch(web), link = [...web.body.querySelectorAll('[data-to]')].find((b) => /crew/i.test(b.getAttribute('data-to'))); link.focus(); link.click(); assert.ok(web.body.contains(at()), 'the page itself has it');
  const p = setup(t, pad, { pictures: [{ id: 'p1', name: 'One', side: 16, dots: blank(16) }, { id: 'p2', name: 'Two', side: 16, dots: '5'.repeat(256) }] }), where = watch(p), thumb = p.$('[data-picture="p2"]'); thumb.focus(); thumb.click(); assert.equal(where().getAttribute('data-picture'), 'p2');
});
test('a plugin theme leaves the room and its PC alone', async () => {
  const { readFileSync } = await import('node:fs'), css = readFileSync(new URL('../src/ui/style.css', import.meta.url), 'utf8');
  const rules = css.match(/html\.plugin-theme (?:button|select).*?(?=,html|\{)/g); assert.ok(rules.length >= 5); for (const rule of rules) assert.match(rule, /\.home-layer \*/, rule);
});
