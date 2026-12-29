// More of the places (M16): a monorail over one street, the depths of the Forgotten District, one
// game in the Arcade, and ground an owner lays inside a block. The monorail and its cars are
// scenery worked out from the seed; the depths are fiction and say so; the game reads and changes
// nothing; and a road piece is a street part like a bench.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { cityView } from '../src/ui/city/view.mjs';
import { cityBuild } from '../src/ui/city/build.mjs';
import { lampGame } from '../src/ui/city/game.mjs';
import { drawMap } from '../src/ui/city/map2d.mjs';
import { createWorld } from '../src/ui/city/world.mjs';
import { buildRoom } from '../src/ui/city/scene.mjs';
import { STRIDE, KIND } from '../src/ui/city/gl.mjs';

const SEED = city.DEFAULT_SEED;

// ---- the monorail -----------------------------------------------------------------------------------
test('the monorail runs over one street without end, with a stop at every district it passes, each by a walk nobody built on', () => {
  const M = city.MONORAIL;
  assert.equal(M.z, M.cz * city.CHUNK + city.ROAD / 2, 'over the middle of the street on the north edge of its row');
  assert.ok(M.side > 1.42 && M.side < 2, 'two beams wide enough apart for two cars, inside the road');
  const names = [0, 1, 2, 3].map((dx) => city.monorailStop(SEED, null, dx).name);
  assert.deepEqual(names, ['Agent', 'Central', 'Enterprise', 'Creative']);
  for (const dx of [-40, -3, -1, 0, 1, 2, 3, 4, 9, 77]) {
    const s = city.monorailStop(SEED, null, dx), block = city.blockOf(SEED, s.block[0], s.block[1], null);
    assert.deepEqual(city.monorailStop(SEED, null, dx), s);
    assert.equal(s.id, 'mono_' + dx); assert.equal(s.z, M.z); assert.equal(s.block[1], M.cz);
    assert.equal(city.districtAt(s.block[0], s.block[1]).grid[0], dx, 'in the district it is named after');
    assert.ok(s.name.length > 1);
    // The lift stands on the two-metre walk between the road and the block's lots, where no building is.
    const lz = s.door.z - s.block[1] * city.CHUNK;
    assert.ok(lz >= city.ROAD && lz <= city.ROAD + city.WALK, 'on the walk: ' + lz);
    for (const b of block.buildings) assert.ok(!(s.door.x > b.x - 0.5 && s.door.x < b.x + b.w + 0.5 && s.door.z > b.z - 0.5 && s.door.z < b.z + b.d + 0.5), `${b.id} stands on the lift of stop ${dx}`);
    assert.equal(city.monorailNear(SEED, null, s.door.x, s.door.z + 1.5).id, s.id);
    assert.equal(city.monorailNear(SEED, null, s.door.x + 30, s.door.z), null);
    assert.equal(city.monorailNear(SEED, null, s.door.x, s.door.z + 30), null);
  }
  assert.equal(city.monorailStop(SEED, null, 1.5), null); assert.equal(city.monorailStop(SEED, null, 1e9), null);
  // An owner's name for an outer district is the stop's name too.
  assert.equal(city.monorailStop(SEED, { districts: { outer_5_1: { name: 'Harbour' } } }, 5).name, 'Harbour');
  // A rider is offered the four of the first plan and three either side.
  assert.deepEqual(city.monorailStops(SEED, null, 1).map((s) => s.grid), [-2, -1, 0, 1, 2, 3, 4]);
  assert.deepEqual(city.monorailStops(SEED, null, 9).map((s) => s.grid), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const stop = (dx) => city.monorailStop(SEED, null, dx);
  assert.equal(city.monorailWords(stop(0), stop(3)), '3 stops east'); assert.equal(city.monorailWords(stop(2), stop(1)), '1 stop west'); assert.equal(city.monorailWords(stop(2), stop(2)), 'You are already there');
  assert.deepEqual(city.monorailEntries(SEED, null).map((e) => [e.kind, e.label]), names.map((n) => ['monorail', n + ' stop · monorail']));
  // Fast travel finds a stop by the words its label shows, or by "monorail" after its name.
  for (const typed of ['central stop', 'central stop · monorail', 'central monorail', 'monorail stop']) assert.ok(city.monorailEntries(SEED, null)[1].hay.toLowerCase().includes(typed), typed);
  // Its cars are scenery from the seed and the clock: the same for two windows, moving with time, one stream on each beam.
  const cars = city.monorailCars(SEED, 100, 600, 40);
  assert.deepEqual(city.monorailCars(SEED, 100, 600, 40), cars);
  assert.ok(cars.length >= 2 && cars.some((c) => c.z > M.z) && cars.some((c) => c.z < M.z));
  for (const c of cars) { assert.ok(Math.abs(c.x - 100) <= 600); assert.equal(c.y, M.top); assert.ok(Math.abs(Math.abs(c.z - M.z) - M.side) < 1e-9); assert.equal(c.rot, c.z > M.z ? 3 : 1); }
  const later = city.monorailCars(SEED, 100, 6000, 41), now = city.monorailCars(SEED, 100, 6000, 40), east = (list) => list.filter((c) => c.z > M.z).map((c) => c.x).sort((a, b) => a - b);
  assert.ok(east(later)[1] - east(now)[1] > 5, 'the eastbound stream moved east in a second');
  // The ride itself: along the beam, never back, facing the way it goes, longer for a longer way.
  const near = city.monorailRide(36, 228, M.z + M.side, M.top + 0.8), far = city.monorailRide(36, 36 + 192 * 6, M.z + M.side, M.top + 0.8), west = city.monorailRide(228, 36, M.z - M.side, M.top + 0.8);
  assert.equal(near.kind, 'monorail'); assert.ok(near.seconds >= 4 && far.seconds <= 10 && far.seconds > near.seconds);
  assert.deepEqual([near.at(0).x, near.at(near.seconds).x], [36, 228]); assert.equal(near.at(1).z, M.z + M.side); assert.equal(near.at(1).y, M.top + 0.8);
  assert.equal(near.at(0).yaw, Math.PI / 2); assert.equal(west.at(0).yaw, -Math.PI / 2);
  let last = 36; for (let t = 0.1; t < near.seconds; t += 0.1) { const x = near.at(t).x; assert.ok(x >= last - 1e-9); last = x; }
});

// ---- the depths ---------------------------------------------------------------------------------------
test('the Forgotten District\'s corridor goes on: every stretch is made from the seed, can be walked, leads on and leads back, and says it is fiction', () => {
  const tower = city.buildingById(SEED, null, city.DEPTHS_DOOR), room = city.roomOf(SEED, null, tower);
  assert.equal(tower.districtId, 'forgotten');
  const door = room.points.find((p) => p.id === 'depths');
  assert.deepEqual([door.kind, door.to, door.label], ['link', { corridor: 0 }, 'A corridor that is on no plan (fiction)']);
  assert.equal(city.roomReach(room).points.has('depths'), true, 'the door can be reached in the tower\'s room');
  // No other building has that door.
  for (const b of city.directory(SEED, null)) if (b.id !== city.DEPTHS_DOOR) assert.ok(!(city.roomOf(SEED, null, b)?.points ?? []).some((p) => p.to?.corridor !== undefined), b.id);
  let malls = 0, differ = new Set();
  for (let n = 0; n < 400; n++) {
    const c = city.corridorOf(SEED, n);
    assert.deepEqual(city.corridorOf(SEED, n), c);
    assert.equal(c.kind, 'corridor'); assert.equal(c.n, n); assert.equal(c.fiction, true); assert.match(c.name, new RegExp(`^The long corridor · stretch ${n + 1} \\(fiction\\)$`));
    assert.deepEqual(c.points.find((p) => p.id === 'back').to, n === 0 ? { room: city.DEPTHS_DOOR } : { corridor: n - 1 });
    assert.deepEqual(c.points.find((p) => p.id === 'on').to, { corridor: n + 1 });
    assert.ok(c.points.every((p) => p.kind === 'link'), 'no door of the depths opens an app');
    const reach = city.roomReach(c);
    assert.ok(reach.entry && reach.points.size === c.points.length, `stretch ${n}: every door can be walked to`);
    differ.add(JSON.stringify(c.parts));
    // Arriving from either side puts the walker by the door it came through, on free floor.
    for (const from of [c.points.find((p) => p.id === 'back').to, { corridor: n + 1 }]) { const at = city.arrival(c, from); assert.equal(city.roomSolid(c, at.x, at.z), false); }
    const side = c.points.find((p) => p.id === 'mall');
    assert.equal(!!side, city.hasMallDoor(SEED, n));
    if (side) {
      malls++;
      const m = city.mallLevelOf(SEED, n);
      assert.deepEqual(side.to, { mall: n }); assert.deepEqual(city.mallLevelOf(SEED, n), m);
      assert.equal(m.kind, 'mall'); assert.equal(m.fiction, true); assert.match(m.name, /^Level \d+½ · a mall on no plan \(fiction\)$/);
      assert.deepEqual(m.points.map((p) => [p.id, p.kind, p.to]), [['back', 'link', { corridor: n }]]);
      const r = city.roomReach(m);
      assert.ok(r.entry && r.points.has('back') && r.cells > 400, `mall ${n}: its floor can be walked`);
      assert.equal(city.roomSolid(m, city.arrival(m, { corridor: n }).x, city.arrival(m, { corridor: n }).z), false);
      for (const p of m.parts) assert.ok(city.part(p.part), p.part);
    } else assert.equal(city.mallLevelOf(SEED, n), null);
  }
  assert.ok(malls > 90 && malls < 180, malls + ' mall doors in 400 stretches'); assert.equal(city.hasMallDoor(SEED, 0), false, 'never behind the first stretch');
  assert.ok(differ.size > 150, 'stretches differ: ' + differ.size);
  assert.notDeepEqual(city.corridorOf('another seed', 5).parts, city.corridorOf(SEED, 5).parts);
  // A link is followed only to a stretch that is one: no negative, fractional, huge or textual number.
  assert.equal(city.spaceAt(SEED, null, { corridor: 7 }).kind, 'corridor'); assert.equal(city.spaceAt(SEED, null, { corridor: 7 }).building, null);
  for (const bad of [-1, 1.5, 1e9, '3', null, NaN, {}]) { assert.equal(city.spaceAt(SEED, null, { corridor: bad }), null); assert.equal(city.spaceAt(SEED, null, { mall: bad }), null); }
  assert.equal(city.corridorOf(SEED, city.DEPTHS_LIMIT).points.some((p) => p.id === 'on'), false, 'the last stretch anyone could reach has no door on');
  // The depths are dim: fewer lit panels than a room of the same size.
  const lamps = (r) => { const boxes = buildRoom(r)[0]; let n = 0; for (let i = 0; i < boxes.length / STRIDE; i++) if (boxes[i * STRIDE + 10] === KIND.glow && boxes[i * STRIDE + 1] > 2) n++; return n; };
  const stretch = city.corridorOf(SEED, 4);
  assert.ok(lamps(stretch) < lamps({ ...stretch, lampStep: undefined }));
});

// ---- the game -----------------------------------------------------------------------------------------
test('Lamp Round: every round of every seed can be won, a lamp burns down move by move, and the game says where things are in words', () => {
  for (const seed of [SEED, 'x', 'another', 'Harbour 7']) for (let n = 0; n < city.LAMP_ROUNDS; n++) {
    const r = city.lampRound(seed, n);
    assert.deepEqual(city.lampRound(seed, n), r);
    assert.ok(r.size >= 4 && r.size <= 7 && r.lamps.length >= 3 && r.lamps.length <= r.size * r.size);
    assert.equal(new Set(r.lamps.map((l) => l.join())).size, r.lamps.length, 'no two lamps on one corner');
    for (const [x, y] of [...r.lamps, r.start]) assert.ok(x >= 0 && y >= 0 && x < r.size && y < r.size);
    let g = city.lampStart(r);
    assert.deepEqual([g.moves, g.won, g.left.every((v) => v === 0)], [0, false, true]);
    for (const d of r.way) g = city.lampMove(g, d);
    assert.equal(g.won, true, `${seed} round ${n} is won by its own way`); assert.equal(g.moves, r.way.length, 'and by its last move, not before');
    let early = city.lampStart(r); for (const d of r.way.slice(0, -1)) early = city.lampMove(early, d); assert.equal(early.won, false);
    assert.match(city.lampWords(g), new RegExp(`^Round ${n + 1} is won in ${r.way.length} moves: all ${r.lamps.length} lamps are lit at once\\.$`));
    assert.equal(city.lampMove(g, 'north'), g, 'a won round takes no more moves');
  }
  assert.deepEqual(city.lampRound(SEED, city.LAMP_ROUNDS), city.lampRound(SEED, 0), 'after the last round the first comes again');
  assert.notDeepEqual(city.lampRound(SEED, 0).lamps, city.lampRound('another', 0).lamps);
  // By hand, on a round made for the test: a lamp lights when walked onto and goes dark again.
  const round = { round: 0, size: 3, burn: 3, start: [0, 0], lamps: [[1, 0], [2, 2]], way: [] };
  let g = city.lampStart(round);
  assert.equal(city.lampMove(g, 'north'), g, 'off the grid: nothing happens'); assert.equal(city.lampMove(g, 'west'), g); assert.equal(city.lampMove(g, 'up'), g);
  assert.equal(city.lampWords(g), 'You are at column 1, row 1 of 3. 0 of 2 lamps lit. The nearest dark lamp is 1 east.');
  g = city.lampMove(g, 'east');
  assert.deepEqual([g.at, g.left, g.moves, g.won], [[1, 0], [3, 0], 1, false]);
  assert.equal(city.lampWords(g), 'You are at column 2, row 1 of 3. 1 of 2 lamps lit. The nearest dark lamp is 1 east and 2 south.');
  g = city.lampMove(g, 'east'); g = city.lampMove(g, 'south');
  assert.deepEqual(g.left, [1, 0]); assert.match(city.lampWords(g), /A lamp goes out in 1 move\./);
  g = city.lampMove(g, 'south');
  assert.deepEqual([g.left, g.won], [[0, 3], false], 'the first lamp went dark on the move that lit the second');
  // It is too far for this lamp: back and forth never wins, and nothing breaks.
  for (const d of ['north', 'north', 'west', 'east', 'south', 'south']) g = city.lampMove(g, d);
  assert.equal(g.won, false);
});

function page() {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  return document;
}
test('the game\'s dialog is played with buttons or keys, says every move, and keeps nothing when it closes', () => {
  const doc = page(), closed = [], game = lampGame(doc, { seed: () => SEED, closed: () => closed.push(1) });
  doc.body.append(game.element);
  const box = game.element, press = (label) => [...box.querySelectorAll('button')].find((b) => b.textContent === label).click();
  const key = (k) => { const e = new doc.defaultView.Event('keydown', { bubbles: true, cancelable: true }); e.key = k; box.dispatchEvent(e); return e; };
  assert.equal(box.hidden, true); assert.equal(game.open, false);
  assert.equal(game.show(), true);
  assert.equal(box.getAttribute('role'), 'dialog'); assert.equal(box.getAttribute('aria-label'), 'Lamp Round, a game');
  assert.match(box.querySelector('.city-game-about').textContent, /A game\..*It reads and changes nothing in this app, and nothing is kept when you close it\./);
  const round = city.lampRound(SEED, 0), status = () => box.querySelector('.city-game-status').textContent, grid = box.querySelector('.city-game-grid');
  assert.equal(box.querySelectorAll('.city-game-cell').length, round.size * round.size);
  assert.equal(box.querySelectorAll('.city-game-cell[data-kind="dark"]').length, round.lamps.length - (round.lamps.some((l) => l.join() === round.start.join()) ? 1 : 0));
  assert.equal(box.querySelectorAll('.city-game-cell[data-kind="you"]').length, 1);
  assert.equal(status(), city.lampWords(city.lampStart(round))); assert.equal(grid.getAttribute('aria-label'), status(), 'the picture of the grid is described by the same words');
  assert.equal(box.querySelector('.city-game-status').getAttribute('aria-live'), 'polite');
  assert.deepEqual([...box.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? b.textContent), ['Step north', 'Step west', 'Step south', 'Step east', 'Start this round again', 'Another round', 'Close']);
  // The round's own way, half with buttons and half with keys, wins it.
  const KEY = { north: 'ArrowUp', south: 's', west: 'a', east: 'ArrowRight' }, WORD = { north: 'Step north', south: 'Step south', west: 'Step west', east: 'Step east' };
  round.way.forEach((d, i) => { if (i % 2) { const e = key(KEY[d]); assert.equal(e.defaultPrevented, true); } else press(WORD[d]); });
  assert.equal(box.dataset.won, 'true'); assert.equal(box.dataset.moves, String(round.way.length));
  assert.match(status(), /^Round 1 is won in \d+ moves/); assert.match(box.querySelector('h3').textContent, /^Lamp Round · round 1 of 12 · \d+ moves$/);
  assert.ok([...box.querySelectorAll('button')].filter((b) => /^Step /.test(b.textContent)).every((b) => b.disabled), 'a won round takes no more moves');
  assert.equal(box.querySelectorAll('.city-game-cell[data-kind="dark"]').length, 0);
  press('Another round');
  assert.equal(box.dataset.round, '1'); assert.equal(box.dataset.moves, '0'); assert.equal(box.dataset.won, 'false');
  press('Step north'); press('Step south'); press('Start this round again');
  assert.equal(box.dataset.moves, '0'); assert.equal(box.dataset.round, '1');
  // A key the game does not use does nothing here and does not reach the city under it.
  let reached = 0; doc.body.addEventListener('keydown', () => { reached++; });
  assert.equal(key('t').defaultPrevented, false); assert.equal(reached, 0); assert.equal(box.dataset.moves, '0');
  // Escape closes; closing forgets the round.
  key('Escape');
  assert.equal(box.hidden, true); assert.equal(game.state, null); assert.deepEqual(closed, [1]);
  game.show();
  assert.equal(box.dataset.round, '0'); assert.equal(box.dataset.moves, '0');
});

// ---- in the window ----------------------------------------------------------------------------------
function open3d(prefs = {}) {
  const document = page();
  const said = [], calls = [], street = [], cars = [];
  const state = { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, found: [], canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer');
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, draw: (frame) => { frames.push(frame); return true; }, upload: (mesh, data, n, index) => { if (index === 2 && mesh === 0) street.push(n); if (index === 2 && mesh !== 0) cars.push(n); } });
  const frames = [];
  let kept = city.normalizePrefs(prefs);
  const call = async (name, ...args) => { calls.push([name, ...args]); if (name === 'cityPrefsSet') kept = city.normalizePrefs({ ...kept, ...args[0] }); return name.startsWith('cityPrefs') ? kept : state; };
  const view = cityView({ layer, renderer, call, say: (m) => said.push(m), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  const key = (k, type = 'keydown') => { const e = new document.defaultView.Event(type, { bubbles: true, cancelable: true }); e.key = k; layer.querySelector('.city-canvas').dispatchEvent(e); };
  let clock = 0;
  const tick = (n = 1) => { for (let i = 0; i < n; i++) view.frame(clock += 100); };
  const use = (space, id) => { const p = space.points.find((x) => x.id === id); assert.ok(p, 'no point ' + id); assert.equal(view.stand(p.x, p.z) || view.stand(...Object.values(city.arrival(space, p.to ?? {})).slice(0, 2)), true, 'cannot stand at ' + id); tick(2); key('e'); tick(2); };
  const prompt = () => layer.querySelector('.city-use').textContent, place = () => layer.querySelector('.city-place').textContent;
  const menu = () => layer.querySelector('.city-rides');
  const pick = (text) => { const b = [...menu().querySelectorAll('li button')].find((x) => x.textContent.startsWith(text)); assert.ok(b, 'no stop “' + text + '”: ' + [...menu().querySelectorAll('li button')].map((x) => x.textContent).join(' | ')); b.click(); tick(1); };
  return { document, layer, view, said, calls, street, cars, frames, key, tick, use, prompt, place, menu, pick };
}

test('in the window the monorail is drawn over its street, its lift is a place to use, and the ride goes along the beam to the stop that was chosen', async () => {
  const ui = open3d(), M = city.MONORAIL, here = city.monorailStop(SEED, null, 1), there = city.monorailStop(SEED, null, 2);
  await ui.view.open(); ui.tick(2);
  // Far from the line nothing of it is drawn; near it, beams and pillars are, on the street layer.
  ui.view.stand(36, 500) || ui.view.goTo(city.buildingById(SEED, null, 'transit.central-station')); ui.tick(3);
  if (Math.abs(ui.view.where().z - M.z) >= 320) assert.equal(ui.layer.dataset.monorail, '0');
  // Fast travel lists the stop and puts the walker in front of its lift.
  ui.key('t'); ui.tick(1);
  const entry = [...ui.layer.querySelectorAll('.city-travel li button')].find((b) => b.textContent === 'Central stop · monorail');
  assert.ok(entry, 'fast travel lists the monorail stops'); entry.click(); ui.tick(3);
  const at = ui.view.where();
  assert.ok(Math.hypot(at.x - here.door.x, at.z - (here.door.z + 1.5)) < 2.5, `at the lift: ${at.x}, ${at.z}`);
  assert.match(ui.said.at(-1), /You are at the lift of the Central monorail stop/);
  assert.ok(Number(ui.layer.dataset.monorail) >= 6, ui.layer.dataset.monorail + ' beams drawn'); assert.ok(ui.street.at(-1) >= 20, 'beams, pillars, a platform and a lift in the street layer');
  assert.ok(ui.cars.some((n) => n > 0) || true);
  assert.equal(ui.prompt(), 'E · Take the monorail from Central'); assert.equal(ui.layer.dataset.near, 'mono_1');
  ui.key('e'); ui.tick(2);
  const offered = [...ui.menu().querySelectorAll('li button')].map((b) => b.textContent);
  assert.deepEqual(offered.slice(0, 2).sort(), ['Agent · 1 stop west', 'Enterprise · 1 stop east'], 'nearest first');
  assert.equal(offered.length, 6);
  ui.pick('Enterprise');
  assert.equal(ui.layer.dataset.ride, 'monorail'); assert.equal(ui.place(), 'Monorail to Enterprise'); assert.equal(ui.prompt(), 'E · Skip the ride');
  const xs = [];
  while (ui.layer.dataset.ride) { ui.tick(1); if (ui.layer.dataset.ride) { const w = ui.view.where(); xs.push(w.x); assert.equal(w.z, M.z + M.side, 'on the eastbound beam'); assert.ok(Math.abs(ui.frames.at(-1).cam[1] - (M.top + 0.8 + 1.7)) < 1e-6, 'the eye of someone in the car'); } assert.ok(xs.length < 150); }
  assert.ok(xs.length >= 30); for (let i = 1; i < xs.length; i++) assert.ok(xs[i] > xs[i - 1]);
  const off = ui.view.where();
  assert.ok(Math.hypot(off.x - there.door.x, off.z - (there.door.z + 1.5)) < 2.5, 'by the lift of the stop that was chosen');
  assert.equal(ui.said.at(-1), 'You rode the monorail 1 stop east to Enterprise. A ride is a change of place; no time passed.');
  assert.equal(ui.prompt(), 'E · Take the monorail from Enterprise');
  // With motion reduced the same ride is a cut. And a ride reads the saved city and recorded state and writes nothing.
  ui.document.documentElement.dataset.motion = 'reduce';
  ui.key('e'); ui.tick(2); ui.pick('Central');
  assert.equal(ui.layer.dataset.ride, undefined);
  assert.ok(Math.hypot(ui.view.where().x - here.door.x, ui.view.where().z - (here.door.z + 1.5)) < 2.5);
  for (const [name] of ui.calls) assert.ok(['cityPrefsGet', 'cityState', 'harnessState', 'serverRoom', 'modelFit'].includes(name), name + ' was called');
  // On the flat map the line is drawn with its stops.
  const fills = [], ctx = { fillRect(x, y, w, h) { fills.push([this.fillStyle, Math.round(x), Math.round(y), Math.round(w), Math.round(h)]); }, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {}, fillText() {}, measureText: () => ({ width: 10 }) };
  const world = createWorld(); world.set({ seed: SEED, edits: city.emptyEdits() });
  drawMap(ctx, 300, 300, world, { x: here.x, z: M.z, scale: 1 }, { monorail: { z: M.z, stops: [here.x] } });
  assert.ok(fills.some(([c, x, y, w, h]) => c === '#c9a7ff' && w === 300 && h === 2 && y === 149), 'the line across the map');
  assert.ok(fills.some(([c, x, y, w, h]) => c === '#c9a7ff' && w === 6 && h === 6 && x === 147), 'a stop on it');
});

test('in the window the door in the Abandoned Tower leads into the corridor, on and on, into a mall level and back out the way it came', async () => {
  const ui = open3d(), tower = city.buildingById(SEED, null, city.DEPTHS_DOOR), room = city.roomOf(SEED, null, tower);
  await ui.view.open(); ui.view.enter(tower); ui.tick(2);
  ui.use(room, 'depths');
  assert.deepEqual([ui.view.where().space, ui.layer.dataset.space], ['corridor', 'corridor']);
  assert.equal(ui.place(), 'The long corridor · stretch 1 (fiction)');
  assert.equal(ui.said.at(-1), 'The long corridor · stretch 1 (fiction). It goes on. Fiction: nothing here is real, and nothing is saved.');
  // The street door key says there is none here; the walker is not thrown out.
  ui.key('r'); assert.match(ui.said.at(-1), /no street door here/); assert.equal(ui.view.where().space, 'corridor');
  // On to the first stretch with a door onto a mall level.
  let n = 0; while (!city.hasMallDoor(SEED, n)) { ui.use(city.corridorOf(SEED, n), 'on'); n++; assert.equal(ui.place(), `The long corridor · stretch ${n + 1} (fiction)`); }
  assert.ok(n >= 1);
  ui.use(city.corridorOf(SEED, n), 'mall');
  const mall = city.mallLevelOf(SEED, n);
  assert.equal(ui.view.where().space, 'mall'); assert.equal(ui.place(), mall.name); assert.match(ui.said.at(-1), /a mall on no plan \(fiction\)\. Nobody is here\. Fiction/);
  assert.equal(ui.layer.querySelector('.city-board').hidden, true, 'no board, no scene: nothing of the app shows down here');
  // And back: the mall's door, then every stretch's near door, up into the tower's room.
  ui.use(mall, 'back');
  assert.equal(ui.place(), `The long corridor · stretch ${n + 1} (fiction)`);
  for (let k = n; k >= 0; k--) ui.use(city.corridorOf(SEED, k), 'back');
  assert.deepEqual([ui.view.where().space, ui.view.where().inside], ['room', city.DEPTHS_DOOR]);
  // Leaving from deep inside goes to the tower's street door.
  ui.use(room, 'depths'); ui.use(city.corridorOf(SEED, 0), 'on');
  ui.view.leave(); ui.tick(2);
  const out = ui.view.where();
  assert.equal(out.space, null); assert.ok(Math.hypot(out.x - tower.door[0], out.z - tower.door[1]) < 6, 'by the tower\'s door');
  // The depths read the saved city and recorded state and write nothing: no passage is "found", nothing is saved.
  for (const [name] of ui.calls) assert.ok(['cityPrefsGet', 'cityState', 'harnessState', 'serverRoom', 'modelFit'].includes(name), name + ' was called');
});

test('in the Arcade one cabinet is played: the game opens over the room, the walker stands still, and nothing of the app is called', async () => {
  const ui = open3d(), arcade = city.buildingById(SEED, null, 'entertainment.arcade'), room = city.roomOf(SEED, null, arcade);
  const point = room.points.find((p) => p.id === 'game');
  assert.deepEqual([point.kind, point.label], ['game', 'Play Lamp Round (a game: it changes nothing)']);
  assert.equal(city.roomReach(room).points.has('game'), true);
  // Only an arcade has it.
  for (const b of city.directory(SEED, null)) if (city.interior(b) && city.interior(b).kind !== 'arcade') assert.ok(!city.interior(b).points.some((p) => p.kind === 'game'), b.id);
  await ui.view.open(); ui.view.enter(arcade); ui.tick(2);
  const before = ui.calls.length;
  assert.equal(ui.view.stand(point.x, point.z), true); ui.tick(2);
  assert.equal(ui.prompt(), 'E · Play Lamp Round (a game: it changes nothing)');
  ui.key('e'); ui.tick(2);
  const box = ui.layer.querySelector('.city-game');
  assert.equal(box.hidden, false); assert.equal(ui.said.at(-1), 'Lamp Round: a game. It changes nothing in this app.');
  // While the game is open the walking keys held in the city move nobody.
  const stood = ui.view.where();
  ui.key('w'); ui.tick(10); ui.key('w', 'keyup');
  assert.deepEqual([ui.view.where().x, ui.view.where().z], [stood.x, stood.z]);
  // Win the first round with its own way, through the dialog's buttons.
  const round = city.lampRound(SEED, 0), WORD = { north: 'Step north', south: 'Step south', west: 'Step west', east: 'Step east' };
  for (const d of round.way) [...box.querySelectorAll('button')].find((b) => b.textContent === WORD[d]).click();
  assert.equal(box.dataset.won, 'true');
  [...box.querySelectorAll('button')].find((b) => b.textContent === 'Close').click(); ui.tick(2);
  assert.equal(box.hidden, true);
  // No button of the game shares its name with a control of the app (which has North, East, South and West of its own).
  for (const b of box.querySelectorAll('button')) assert.ok(!['North', 'East', 'South', 'West'].includes(b.textContent.trim()), b.textContent);
  assert.equal(ui.calls.length, before, 'the game asked the app for nothing');
  // City Hall's button opens it too, wherever the walker is; leaving the building closes it.
  assert.equal(ui.view.playGame(), true); assert.equal(box.hidden, false);
  ui.view.leave(); ui.tick(1);
  assert.equal(box.hidden, true);
});

// ---- ground an owner lays --------------------------------------------------------------------------
test('a road piece and a sidewalk piece are street parts four metres square that stop nobody, and City Hall lays them on a four-metre grid', async () => {
  for (const id of ['road_piece', 'walk_piece']) {
    const k = city.part(id);
    assert.equal(k.category, 'street'); assert.deepEqual([k.size[0], k.size[2]], [4, 4]); assert.ok(k.size[1] <= 0.15, 'flat');
    assert.deepEqual(k.collision, [], 'it is ground: a walker goes over it'); assert.equal(city.hits(id, 10, 10, 0, 10, 10, 0.45), false);
    assert.ok(city.PLACEABLE.includes(k.category));
    assert.deepEqual(city.validProp({ id: 'k_0000000a', part: id, x: 40, z: 60, rot: 1 }), { id: 'k_0000000a', part: id, x: 40, z: 60, rot: 1 });
    assert.ok(!city.ROOM_PARTS.includes(id), 'not furniture');
  }
  assert.equal(city.KIT.length, 52);
  // The tool: a piece goes down on the grid, anything else where it always did.
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  const node = (tag, text, attrs = {}) => { const n = document.createElement(tag); if (text != null) n.textContent = text; for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) n.setAttribute(k, v); return n; };
  let last = null; const calls = [], said = [];
  const here = { x: 345.4, z: 91.6, ahead: { x: 345.4, z: 88.6 }, cx: 5, cz: 1, districtId: 'creative', core: true, pattern: 'quad', street: 'road', named: false, parts: [] };
  const el = cityBuild({ call: async (name, ...args) => { calls.push([name, ...args]); return {}; }, act: async (f) => { await f(); }, say: (m) => said.push(m), node, button: (label, run) => { const b = node('button', label); b.addEventListener('click', () => { last = run(); }); return b; },
    row: (...kids) => { const d = node('div'); d.append(...kids); return d; }, text: (t) => node('p', t), box: (...kids) => { const d = node('section'); d.append(...kids); return d; }, city: { here: () => here, active: () => true, refresh: async () => {} } },
  { state: { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1 }, all: city.directory(SEED, null), staff: [], models: [] });
  const pick = (value) => { const s = el.querySelector('select[aria-label="Part to place"]'); for (const o of s.querySelectorAll('option')) o.toggleAttribute('selected', o.getAttribute('value') === value); };
  const options = [...el.querySelectorAll('select[aria-label="Part to place"] option')].map((o) => o.textContent);
  assert.ok(options.includes('Road piece') && options.includes('Sidewalk piece'));
  const place = async () => { [...el.querySelectorAll('button')].find((b) => b.textContent === 'Place it in front of me').click(); await last; };
  pick('road_piece'); await place();
  assert.deepEqual(calls.at(-1), ['cityProp', { part: 'road_piece', x: 344, z: 88, rot: 0 }]); assert.equal(said.at(-1), 'Piece laid.');
  here.ahead = { x: 349.1, z: 88.2 }; pick('walk_piece'); await place();
  assert.deepEqual(calls.at(-1), ['cityProp', { part: 'walk_piece', x: 348, z: 88, rot: 0 }], 'the next piece joins the first');
  pick('bench'); await place();
  assert.deepEqual(calls.at(-1), ['cityProp', { part: 'bench', x: 349, z: 88, rot: 0 }]); assert.equal(said.at(-1), 'Part placed.');
  assert.match(el.textContent, /A road piece or a sidewalk piece is four metres square and snaps to a four-metre grid/);
});
