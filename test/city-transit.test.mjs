// Getting around the Infinite City (M8): a subway station under every district, bus lines along the
// streets, a planner that says how to get to a building, and traffic that is only scenery. All of it
// is generated, so the tests ask twice, from both ends of every ride, and check that a ride writes nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as city from '../src/core/city/index.mjs';
import { parseHTML } from 'linkedom';
import { cityView, helpLine } from '../src/ui/city/view.mjs';

const SEED = city.DEFAULT_SEED;
const edits = (over = {}) => ({ ...city.emptyEdits(), ...over });
function reach(space, step = 0.3) {
  const key = (x, z) => Math.round(x / step) + ',' + Math.round(z / step), start = space.spawn, seen = new Set([key(start.x, start.z)]), queue = [[start.x, start.z]], used = new Set();
  assert.ok(!city.roomSolid(space, start.x, start.z), `${space.id}: the walker arrives inside something`);
  while (queue.length) {
    const [x, z] = queue.pop(), p = city.roomPoint(space, x, z);
    if (p) used.add(p.id);
    for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) { const nx = x + dx, nz = z + dz, k = key(nx, nz); if (!seen.has(k) && !city.roomSolid(space, nx, nz)) { seen.add(k); queue.push([nx, nz]); } }
  }
  return used;
}

test('every district has one subway station under its middle block, on the line of its column and of its row', () => {
  const names = city.DISTRICTS.map((d) => city.station(SEED, null, ...d.grid).name);
  assert.deepEqual(names, ['Central', 'Enterprise', 'Agent', 'Research', 'Memory', 'Technology', 'Creative', 'Commercial', 'Residential', 'Entertainment', 'Transit', 'Forgotten']);
  for (let dx = -2; dx <= 5; dx++) for (let dz = -2; dz <= 4; dz++) {
    const st = city.station(SEED, null, dx, dz), c = city.districtChunks([dx, dz]);
    assert.deepEqual(st, city.station(SEED, null, dx, dz));
    assert.deepEqual(st.block, [c.cx0 + 1, c.cz0 + 1]); assert.deepEqual(city.stationGridOf(...st.block), [dx, dz]);
    assert.deepEqual(st.lines, [city.lineName('column', dx), city.lineName('row', dz)]);
    assert.equal(st.id, `st_${dx}_${dz}`);
    // The station is reached from the service level under its block, which is always there, and the platform leads back.
    const level = city.under(SEED, null, ...st.block), door = level.points.find((p) => p.id === 'platform');
    assert.deepEqual(door.to, { platform: [dx, dz] });
    const platform = city.spaceAt(SEED, null, door.to).space, used = reach(platform);
    assert.equal(platform.kind, 'platform'); assert.deepEqual(platform.station, st);
    for (const p of platform.points) assert.ok(used.has(p.id), `${st.name}: “${p.label}” cannot be reached`);
    assert.deepEqual(platform.points.find((p) => p.id === 'up').to, { under: st.block });
    assert.ok(reach(level).has('platform'), `${st.name}: the platform door cannot be reached on the service level`);
    const back = city.arrival(level, { platform: [dx, dz] });
    assert.ok(Math.hypot(back.x - door.x, back.z - door.z) < 1 && !city.roomSolid(level, back.x, back.z));
    // Above a station every building with an inside has stairs down, whatever its height.
    const block = city.blockOf(SEED, ...st.block, null);
    for (const b of block.buildings) if (city.interior(b)) assert.ok(city.roomOf(SEED, null, b).points.some((p) => p.id === 'down'), b.id);
    // Stairs on the street exactly where the block above is a plaza or a park.
    assert.equal(!!st.entrance, block.pattern === 'plaza' || block.pattern === 'park', `${st.name}: ${block.pattern}`);
    assert.equal(!!platform.points.find((p) => p.id === 'street'), !!st.entrance);
  }
  assert.equal(city.lineName('column', 1), 'Line B'); assert.equal(city.lineName('row', 0), 'Line 1');
  assert.equal(city.lineName('column', -2), 'Line N-2'); assert.equal(city.lineName('row', -1), 'Line R-1');
  assert.equal(city.stationGridOf(0, 1), null);
  // Past the twelve a station is called what its district is called: by the seed, or by its owner.
  assert.equal(city.station(SEED, null, 4, 0).name, city.outerName(SEED, 4, 0));
  assert.equal(city.station(SEED, edits({ districts: { outer_4_0: { name: 'Harbour' } } }), 4, 0).name, 'Harbour');
});

test('the stairs on a plaza stand clear, are part of the block, and give way to what the owner builds there', () => {
  const plaza = city.blockOf(SEED, 0, 0, null), stairs = plaza.props.find((p) => p.part === 'subway_entrance');
  assert.deepEqual(plaza.entrance, { x: stairs.x, z: stairs.z });
  assert.equal(stairs.transit, true);
  for (const p of plaza.props) if (p !== stairs) assert.ok(Math.abs(p.x - stairs.x) >= 4.5 || Math.abs(p.z - stairs.z) >= 6, `${p.part} stands in the stairs`);
  for (const b of plaza.buildings) assert.ok(!(stairs.x + 3 > b.x && stairs.x - 3 < b.x + b.w && stairs.z + 4.5 > b.z && stairs.z - 4.5 < b.z + b.d), b.id);
  assert.equal(city.chunk(SEED, 0, 0).props.some((p) => p.part === 'subway_entrance'), false, 'the generator both editions share is as it was');
  assert.equal(city.blockOf(SEED, 1, 0, null).entrance, undefined);
  // The way up from the platform comes out in front of the stairs, on free ground.
  const up = city.platformOf(SEED, null, 1, 1).points.find((p) => p.id === 'street');
  assert.ok(up.to.street[1] > stairs.z + 4 && Math.abs(up.to.street[0] - stairs.x) < 0.01);
  // A district's middle block turned into a park by its owner gets stairs; a building placed on them takes their place.
  const st = city.station(SEED, null, 4, 0), key = st.block.join(',');
  assert.equal(st.entrance, null);
  const park = edits({ blocks: { [key]: { pattern: 'park' } } });
  const made = city.station(SEED, park, 4, 0);
  assert.ok(made.entrance);
  const mine = { id: 'u_00000000-0000-4000-8000-000000000002', name: 'Pavilion', type: 'vacant', style: 'hall', floors: 1, x: made.entrance.x - 5, z: made.entrance.z - 5, w: 10, d: 10, rot: 0 };
  const built = city.station(SEED, { ...park, buildings: [mine] }, 4, 0);
  assert.equal(built.entrance, null);
  assert.ok(city.under(SEED, { ...park, buildings: [mine] }, ...built.block).points.some((p) => p.id === 'platform'), 'the station is still reached from below');
});

test('a ride goes along the row and then the column, and the planner offers the subway only where it is quicker', () => {
  assert.deepEqual(city.trip([1, 1], [1, 1]), { stops: 0, legs: [], minutes: 0 });
  const t = city.trip([0, 0], [3, 2]);
  assert.deepEqual(t.legs, [{ line: 'Line 1', toward: 'east', stops: 3, to: [3, 0] }, { line: 'Line D', toward: 'south', stops: 2, to: [3, 2] }]);
  assert.equal(t.stops, 5); assert.equal(t.stops, city.trip([3, 2], [0, 0]).stops);
  assert.equal(city.tripWords(t), 'Line 1 east, 3 stops, then Line D south, 2 stops');
  assert.equal(city.tripWords(city.trip([2, 2], [2, 1])), 'Line C north, 1 stop');
  const named = city.directory(SEED, null), hall = named.find((b) => b.id === 'central.city-hall'), far = named.find((b) => b.districtId === 'technology');
  const near = city.routeTo(SEED, null, { x: 36, z: 52 }, hall);
  assert.equal(near.best, 'feet'); assert.equal(near.subway, null); assert.match(near.words, /^On foot: about \d+ min \(\d+ m\)\.$/);
  // From the far corner of the first plan to the Technology District: the train wins, and the words say how.
  const forgotten = named.find((b) => b.districtId === 'forgotten'), across = city.routeTo(SEED, null, { x: forgotten.door[0], z: forgotten.door[1] }, far);
  assert.equal(across.best, 'subway');
  assert.ok(across.subway.minutes < across.feet.minutes);
  assert.deepEqual([across.subway.from.name, across.subway.to.name], ['Forgotten', 'Technology']);
  assert.match(across.words, /^By subway: about \d+ min\. Walk to Forgotten station \(\d+ min\), Line 1 east, 3 stops to Technology, then \d+ min on foot\. On foot it is \d+ min\.$/);
  // The stations a rider is offered: the twelve, the ones around, and districts the owner named.
  const offered = city.stationsFor(SEED, edits({ districts: { outer_9_9: { name: 'Far Yard' } } }), [1, 1], 1);
  assert.equal(new Set(offered.map((s) => s.id)).size, offered.length);
  for (const d of city.DISTRICTS) assert.ok(offered.some((s) => s.grid[0] === d.grid[0] && s.grid[1] === d.grid[1]));
  assert.ok(offered.some((s) => s.name === 'Far Yard'));
});

test('a bus line is the stops the generator put along one street; a street closed to traffic has none', () => {
  const line = city.busLine(SEED, null, 0, 0);
  assert.ok(line.length >= 3, `${line.length} stops`);
  assert.deepEqual(line.map((s) => s.block[1]), [...line.map((s) => s.block[1])].sort((a, b) => a - b));
  for (const s of line) {
    assert.equal(s.line, 0); assert.equal(s.id, `bus_0_${s.block[1]}`);
    assert.ok(city.chunk(SEED, 0, s.block[1]).props.some((p) => p.part === 'bus_stop' && p.x === s.x && p.z === s.z), 'a stop is the part that stands on the street');
    assert.match(s.name, /block 0, -?\d+$/);
  }
  assert.deepEqual(city.busLine(SEED, null, 0, 0), line);
  assert.equal(city.busLineName(0), 'Bus 1'); assert.equal(city.busLineName(-3), 'Bus W3');
  const closed = edits({ blocks: { ['0,' + line[0].block[1]]: { street: 'walk' } } });
  assert.deepEqual(city.busLine(SEED, closed, 0, 0).map((s) => s.id), line.slice(1).map((s) => s.id));
  assert.equal(city.busStop(SEED, null, 0, 0), null);
});

test('traffic is scenery: the same street at the same time, steady, in its lane, and never on a street closed to it', () => {
  const at = (t, closed, bus) => city.traffic(SEED, 36, 52, 160, t, closed, bus), now = at(100);
  assert.deepEqual(at(100), now);
  assert.ok(now.length >= 4 && now.length <= 40, `${now.length} vehicles within 160 m`);
  for (const v of now) {
    assert.ok(['car', 'van'].includes(v.part)); assert.ok(city.part(v.part)); assert.ok(city.PAINT.includes(v.paint));
    const lx = ((v.x % 64) + 64) % 64, lz = ((v.z % 64) + 64) % 64;
    if (v.rot === 0 || v.rot === 2) assert.ok(Math.abs(lx - (v.rot === 0 ? 2.2 : 5.8)) < 1e-9, 'a north-south lane'); else assert.ok(Math.abs(lz - (v.rot === 3 ? 5.8 : 2.2)) < 1e-9, 'a west-east lane');
  }
  // Half a second later each one is a few metres further along its own lane, the same way it faces.
  const later = at(100.5), moved = (v) => later.find((w) => w.part === v.part && w.rot === v.rot && w.paint === v.paint && (v.rot % 2 === 0 ? w.x === v.x && Math.abs(w.z - v.z) > 3 && Math.abs(w.z - v.z) < 6 && Math.sign(w.z - v.z) === (v.rot === 0 ? 1 : -1) : w.z === v.z && Math.abs(w.x - v.x) > 3 && Math.abs(w.x - v.x) < 6 && Math.sign(w.x - v.x) === (v.rot === 3 ? 1 : -1)));
  for (const v of now) if (Math.hypot(v.x - 36, v.z - 52) < 140) assert.ok(moved(v), JSON.stringify(v));
  assert.notDeepEqual(city.traffic('another-seed', 36, 52, 160, 100), now);
  // A block whose streets are for people only has no vehicle on them; a street with a bus line has buses on it and no other has.
  const shut = (cx, cz) => cx === 0 && cz === 0;
  for (const v of at(100, shut)) assert.ok(!(Math.floor(v.x / 64) === 0 && Math.floor(v.z / 64) === 0), 'a vehicle on a street closed to traffic');
  let buses = 0;
  for (let t = 0; t < 600; t += 7) for (const v of at(t, () => false, (cx) => cx === 0)) if (v.part === 'bus') { buses++; assert.equal(Math.floor(v.x / 64), 0); assert.ok(v.rot === 0 || v.rot === 2); }
  assert.ok(buses > 0);
});

// The view with a stand-in renderer and a stand-in for the app's one IPC entry, which records every call.
function open3d(prefs = {}) {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const said = [], calls = [], fleet = [];
  const state = { format: city.FORMAT, seed: SEED, edits: edits(), revision: 1, found: [], canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer');
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, upload: (mesh, data, n, index) => { if (index === 2) fleet.push(n); }, draw: () => true });
  let kept = city.normalizePrefs(prefs);
  const call = async (name, ...args) => { calls.push([name, ...args]); if (name === 'cityPrefsSet') kept = city.normalizePrefs({ ...kept, ...args[0] }); return name.startsWith('cityPrefs') ? kept : state; };
  const view = cityView({ layer, renderer, call, say: (m) => said.push(m), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  const key = (k, type = 'keydown') => { const e = new document.defaultView.Event(type, { bubbles: true, cancelable: true }); e.key = k; layer.querySelector('.city-canvas').dispatchEvent(e); };
  let clock = 0;
  const tick = (n = 1) => { for (let i = 0; i < n; i++) view.frame(clock += 100); };
  // A lift, a bus and a train are rides that take a few seconds (M13); these tests are about where they lead.
  const rideOut = () => { for (let i = 0; layer.dataset.ride && i < 150; i++) tick(1); assert.equal(layer.dataset.ride, undefined, 'the ride never ended'); };
  const use = (space, id) => { const p = space.points.find((x) => x.id === id); assert.equal(view.stand(p.x, p.z) || view.stand(...Object.values(city.arrival(space, p.to ?? {})).slice(0, 2)), true, `cannot stand at ${id}`); tick(2); key('e'); tick(2); rideOut(); };
  const prompt = () => layer.querySelector('.city-use').textContent, place = () => layer.querySelector('.city-place').textContent;
  const menu = () => layer.querySelector('.city-rides'), stops = () => [...menu().querySelectorAll('li button')].map((b) => b.textContent);
  const pick = (text) => { const b = [...menu().querySelectorAll('li button')].find((x) => x.textContent.startsWith(text)); assert.ok(b, 'no stop “' + text + '” among ' + stops().join(' | ')); b.click(); tick(2); rideOut(); };
  return { layer, view, said, calls, fleet, key, tick, use, prompt, place, menu, stops, pick };
}

test('down the stairs on the plaza, a train to another district, and up into the street there', async () => {
  const ui = open3d(), central = city.station(SEED, null, 1, 1), tech = city.station(SEED, null, 3, 0);
  await ui.view.open(); ui.tick(2);
  // In front of the stairs the use key offers them; the door of a building further off does not win.
  assert.equal(ui.view.stand(central.entrance.x, central.entrance.z + 5.4), true); ui.tick(2);
  assert.equal(ui.prompt(), 'E · Stairs down to Central station'); assert.equal(ui.layer.dataset.near, 'st_1_1');
  ui.key('e'); ui.tick(2);
  assert.deepEqual([ui.view.where().space, ui.view.where().inside], ['platform', null]);
  assert.equal(ui.place(), 'Central station · Line B and Line 2');
  assert.match(ui.said.at(-1), /Down the stairs to Central station/);
  ui.key('r'); assert.match(ui.said.at(-1), /no street door here/);
  // The board lists the other stations, nearest first, each with the lines and stops of the ride.
  const platform = city.platformOf(SEED, null, 1, 1);
  ui.use(platform, 'board');
  assert.equal(ui.menu().hidden, false);
  const offered = ui.stops();
  assert.ok(offered.length >= 11 && !offered.some((t) => t.startsWith('Central ·')), offered.join(' | '));
  assert.ok(offered.includes('Technology · Line 2 east, 2 stops, then Line D north, 1 stop'));
  assert.match(offered[0], /, 1 stop$/);
  ui.pick('Technology');
  assert.equal(ui.menu().hidden, true);
  assert.equal(ui.place(), 'Technology station · Line D and Line 1');
  assert.match(ui.said.at(-1), /^Line 2 east, 2 stops, then Line D north, 1 stop: Technology station, about \d+ min\. A ride is a change of place; no time passed\.$/);
  // Up to the service level, up into a building of the Technology District, and out by its door.
  const there = city.platformOf(SEED, null, 3, 0);
  ui.use(there, 'up');
  const level = city.under(SEED, null, ...tech.block);
  assert.equal(ui.place(), level.name);
  const stairs = level.points.find((p) => p.to.room), b = city.buildingById(SEED, null, stairs.to.room);
  ui.use(level, stairs.id);
  ui.use(city.roomOf(SEED, null, b), 'exit');
  const out = ui.view.where();
  assert.equal(out.space, null); assert.equal(city.districtAt(Math.floor(out.x / 64), Math.floor(out.z / 64)).id, 'technology');
  // Back down and by train to Central, then up its own stairs onto the plaza.
  ui.view.enter(b); ui.tick(2);
  ui.use(city.roomOf(SEED, null, b), 'down'); ui.use(level, 'platform'); ui.use(there, 'board'); ui.pick('Central');
  ui.use(platform, 'street');
  const home = ui.view.where();
  assert.equal(home.space, null);
  assert.ok(Math.hypot(home.x - central.entrance.x, home.z - (central.entrance.z + 5.4)) < 2, 'out in front of the stairs');
  assert.match(ui.said.at(-1), /Up the stairs, back on the street/);
  // A ride reads the saved city and recorded state and writes nothing.
  for (const [name] of ui.calls) assert.ok(['cityPrefsGet', 'cityState', 'harnessState', 'serverRoom', 'modelFit'].includes(name), name + ' was called');
});

test('a bus stop offers the other stops of its line, the card says how to get to a building, and traffic can be switched off', async () => {
  // The line as a rider at its stop sees it: every stop within twelve blocks of that stop.
  const ui = open3d(), first = city.busLine(SEED, null, 0, 0)[1], line = city.busLine(SEED, null, 0, first.block[1]), second = line[line.findIndex((x) => x.id === first.id) + 1];
  await ui.view.open(); ui.tick(2);
  assert.equal(ui.view.stand(first.x, first.z + 3), true); ui.tick(2);
  assert.equal(ui.prompt(), 'E · Take Bus 1 from this stop'); assert.equal(ui.layer.dataset.near, first.id);
  ui.key('e'); ui.tick(2);
  assert.deepEqual(ui.stops().length, line.length - 1);
  ui.pick(second.name);
  const at = ui.view.where();
  assert.ok(Math.hypot(at.x - second.x, at.z - second.z) < 4, 'by the stop that was chosen');
  assert.match(ui.said.at(-1), /^You rode Bus 1 \d+ blocks? south\. This is a ride as scenery: a change of place\.$/);
  // The card of a building far away says the way; of one near by, how long on foot.
  const named = city.directory(SEED, null), far = named.find((b) => b.districtId === 'technology');
  ui.view.card.show(far);
  assert.equal(ui.layer.querySelector('.city-card-route').textContent, city.routeTo(SEED, null, { x: at.x, z: at.z }, far).words);
  ui.view.card.close();
  // Traffic is drawn on its own layer, counted on the view, and gone inside a room and when switched off.
  ui.view.goTo(named.find((b) => b.id === 'central.admin-tower')); ui.tick(3);
  const shown = Number(ui.layer.dataset.traffic);
  assert.ok(shown > 0 && ui.fleet.some((n) => n > 0), `${shown} vehicles`);
  ui.key('r'); ui.tick(2);
  assert.equal(ui.layer.dataset.traffic, '0');
  ui.key('r'); ui.tick(2);
  assert.ok(Number(ui.layer.dataset.traffic) > 0);
  await ui.view.setPrefs({ traffic: false }); ui.tick(2);
  assert.equal(ui.layer.dataset.traffic, '0');
  await ui.view.setPrefs({ traffic: true, preset: 'lite' }); ui.tick(2);
  assert.equal(ui.layer.dataset.traffic, '0', 'the lightest preset draws no traffic');
  assert.deepEqual(city.normalizePrefs().traffic, true);
  assert.equal(city.normalizePrefs({ traffic: false }).traffic, false);
});

test('on the 2D map the stairs offer the stations at once, and a ride ends on the street by the other station', async () => {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const said = [], state = { format: city.FORMAT, seed: SEED, edits: edits(), revision: 1, found: [], canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer');
  const view = cityView({ layer, renderer: () => null, call: async (name) => (name.startsWith('cityPrefs') ? city.normalizePrefs() : state), say: (m) => said.push(m), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  await view.open(); view.frame(100);
  assert.equal(view.where().webgl, false);
  const central = city.station(SEED, null, 1, 1), transit = city.station(SEED, null, 1, 2);
  assert.equal(view.stand(central.entrance.x, central.entrance.z + 5.4), true); view.frame(300); view.frame(500);
  assert.equal(layer.querySelector('.city-use').textContent, 'E · Stairs down to Central station');
  view.trigger('use');
  const menu = layer.querySelector('.city-rides');
  assert.equal(menu.hidden, false);
  assert.equal(view.where().space, null, 'the 2D map has no platform to stand on');
  [...menu.querySelectorAll('li button')].find((b) => b.textContent.startsWith('Transit ·')).click(); view.frame(700); view.frame(900);
  const at = view.where();
  assert.ok(Math.hypot(at.x - transit.entrance.x, at.z - (transit.entrance.z + 5.4)) < 2, 'by the stairs of Transit station');
  assert.match(said.at(-1), /^Line B south, 1 stop: Transit station\. A ride is a change of place; no time passed\.$/);
  assert.equal(layer.querySelector('.city-use').textContent, 'E · Stairs down to Transit station');
});

test('the hints on screen name the keys as they are set, and what is in reach is said for a screen reader', async () => {
  // As shipped, the line reads as it always did.
  assert.equal(helpLine(), 'W A S D walk · arrow keys turn · Shift sprints · E opens the nearest door · R goes inside · V camera · M map · T fast travel');
  const mine = { ...city.DEFAULT_KEYS, use: ['f'], enter: ['g'], forward: ['i'], left: ['j'], back: ['k'], right: ['l'], turnLeft: ['u'], turnRight: ['o'] };
  assert.equal(helpLine(mine), 'I J K L walk · U and O turn · Shift sprints · F opens the nearest door · G goes inside · V camera · M map · T fast travel');
  const ui = open3d({ keys: mine }), central = city.station(SEED, null, 1, 1);
  await ui.view.open(); ui.tick(2);
  const help = ui.layer.querySelector('.city-help').textContent, label = ui.layer.querySelector('.city-canvas').getAttribute('aria-label');
  assert.equal(help, helpLine(mine));
  assert.ok(label.includes('F opens the nearest door') && !label.includes('E opens'), 'the picture\'s own description teaches the same keys');
  // The prompt names the key that works, and the same words reach a screen reader when they change.
  const spoken = ui.layer.querySelector('.city-near');
  assert.equal(spoken.getAttribute('aria-live'), 'polite'); assert.equal(spoken.getAttribute('role'), 'status');
  assert.equal(spoken.textContent, '');
  assert.equal(ui.view.stand(central.entrance.x, central.entrance.z + 5.4), true); ui.tick(2);
  assert.equal(ui.prompt(), 'F · Stairs down to Central station');
  assert.equal(spoken.textContent, 'F · Stairs down to Central station');
  ui.key('e'); ui.tick(2);
  assert.equal(ui.place(), '01 Central District', 'the old key does nothing');
  ui.key('f'); ui.tick(2);
  assert.match(ui.place(), /Central station/);
  // Away from everything the line is emptied, so nothing stale is read out.
  const far = open3d();
  await far.view.open(); far.tick(2);
  assert.equal(far.view.stand(central.entrance.x, central.entrance.z + 5.4), true); far.tick(2);
  assert.notEqual(far.layer.querySelector('.city-near').textContent, '');
  assert.equal(far.view.stand(36, 52), true); far.tick(2);
  assert.equal(far.layer.querySelector('.city-near').textContent, far.layer.querySelector('.city-use').hidden ? '' : far.prompt(), 'the spoken line is the prompt while it shows, and empty when it does not');
});


test('the actual building card presents the monorail route from a lift', async () => {
  const ui = open3d(), origin = city.monorailStop(SEED, null, 0);
  await ui.view.open(); ui.tick(2);
  assert.equal(ui.view.stand(origin.door.x, origin.door.z + 1.5), true);
  const target = city.directory(SEED, null).find(b => b.id === 'enterprise.operations-center');
  ui.view.card.show(target);
  assert.match(ui.layer.querySelector('.city-card-route').textContent, /^By monorail:.*Agent stop's lift.*2 stops east to Enterprise/);
  ui.view.close();
});

test('the building card offers a real direct bus route from a generated stop', async () => {
  const ui = open3d(), start = city.busStop(SEED, null, -3, -2);
  await ui.view.open(); ui.tick(2);
  assert.equal(ui.view.stand(start.x, start.z + 3), true);
  const far = city.directory(SEED, null).find(b => b.id === 'transit.parking-garage');
  ui.view.card.show(far);
  assert.match(ui.layer.querySelector('.city-card-route').textContent, /^By bus:.*Bus W3 south/);
  assert.equal(ui.layer.querySelector('.city-card-route').textContent, city.routeTo(SEED, null, ui.view.where(), far).words);
});

test('the building card plans a one-change monorail journey and both rides are offered at their lifts', async () => {
  const ui = open3d();
  ui.layer.ownerDocument.documentElement.dataset.motion = 'reduce';
  const start = city.monorailStop(SEED, null, 0), end = city.monorailStop(SEED, null, 6);
  const building = city.blockOf(SEED, ...end.block, null).buildings[0];
  await ui.view.open(); ui.tick(2);
  assert.equal(ui.view.stand(start.door.x, start.door.z + 1.5), true); ui.tick(2);
  const route = city.routeTo(SEED, null, ui.view.where(), building);
  assert.equal(route.best, 'monorail-transfer');
  ui.view.card.show(building);
  assert.equal(ui.layer.querySelector('.city-card-route').textContent, route.words);
  ui.view.card.close();
  assert.equal(ui.layer.dataset.near, start.id, 'the first lift is the real interaction target');
  ui.key('e'); ui.tick(2);
  assert.equal(ui.menu().hidden, false, 'first boarding menu opens');
  assert.ok(!ui.stops().some(s => s.startsWith(end.name + ' ·')));
  ui.pick(route.monorailTransfer.via.name + ' ·');
  const via = route.monorailTransfer.via;
  const where = () => ui.view.where();
  assert.ok(Math.hypot(where().x - via.door.x, where().z - via.door.z) < 3.5);
  assert.equal(ui.menu().hidden, true, 'the first menu closed');
  assert.equal(ui.layer.dataset.near, via.id, 'the transfer lift wins over a nearby shop door');
  ui.key('e'); ui.tick(2);
  assert.equal(ui.menu().hidden, false, 'second lift really opens its boarding menu');
  ui.pick(end.name + ' ·');
  assert.ok(Math.hypot(where().x - end.door.x, where().z - end.door.z) < 3.5);
  for (const [name] of ui.calls) assert.ok(['cityPrefsGet', 'cityState', 'harnessState', 'serverRoom', 'modelFit'].includes(name), name + ' was called');
  ui.view.close();
});

test('a longer route on the actual building card offers every one of four rides at the actual transfer lifts', async () => {
  const ui = open3d();
  ui.layer.ownerDocument.documentElement.dataset.motion = 'reduce';
  const start = city.monorailStop(SEED, null, 0), end = city.monorailStop(SEED, null, 12);
  const building = city.blockOf(SEED, ...end.block, null).buildings[0];
  await ui.view.open(); ui.tick(2);
  assert.equal(ui.view.stand(start.door.x, start.door.z + 1.5), true); ui.tick(2);
  const route = city.routeTo(SEED, null, ui.view.where(), building);
  assert.equal(route.best, 'monorail-multi');
  assert.equal(route.monorailMulti.legs.length, 4);
  ui.view.card.show(building);
  assert.equal(ui.layer.querySelector('.city-card-route').textContent, route.words);
  ui.view.card.close();
  for (const leg of route.monorailMulti.legs) {
    assert.equal(ui.layer.dataset.near, leg.from.id);
    ui.key('e'); ui.tick(2);
    assert.equal(ui.menu().hidden, false);
    assert.ok(ui.stops().some(s => s.startsWith(leg.to.name + ' ·')));
    ui.pick(leg.to.name + ' ·');
    const where = ui.view.where();
    assert.ok(Math.hypot(where.x - leg.to.door.x, where.z - leg.to.door.z) < 3.5);
    assert.equal(ui.menu().hidden, true);
    assert.equal(ui.layer.dataset.near, leg.to.id);
  }
  for (const [name] of ui.calls) assert.ok(['cityPrefsGet', 'cityState', 'harnessState', 'serverRoom', 'modelFit'].includes(name), name + ' was called');
  ui.view.close();
});
