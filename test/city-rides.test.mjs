// Rides you can watch (M13): a bus along its street, a lift on the face of a building and a train
// through its tunnel. A ride carries the eye for a few seconds and ends exactly where the cut used
// to put the walker; with motion reduced, and on the 2D map, it is still that cut. The street life
// choice thins out or fills up the scenery without touching what the seed gives at its usual setting.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as city from '../src/core/city/index.mjs';
import { parseHTML } from 'linkedom';
import { cityView } from '../src/ui/city/view.mjs';
import { KIND } from '../src/ui/city/gl.mjs';

const SEED = city.DEFAULT_SEED;

test('a bus ride keeps to the roadway, starts and ends at its stops, and takes longer for a longer way', () => {
  const near = city.busRide([70, 40], [70, 104]), far = city.busRide([70, 40], [70, 40 + 64 * 9]), back = city.busRide([70, 104], [70, 40]);
  assert.equal(near.kind, 'bus');
  assert.ok(near.seconds >= 3 && far.seconds <= 9 && far.seconds > near.seconds, `${near.seconds} then ${far.seconds}`);
  const a = near.at(0), b = near.at(near.seconds);
  assert.deepEqual([a.z, b.z], [40, 104]);
  assert.equal(a.x, 68, 'the middle of the road strip of the stop\'s block'); assert.equal(b.x, 68);
  assert.equal(a.yaw, Math.PI, 'facing south, the way it goes'); assert.equal(back.at(0).yaw, 0);
  let last = a.z;
  for (let t = 0.1; t <= near.seconds; t += 0.1) { const z = near.at(t).z; assert.ok(z >= last - 1e-9, 'a bus never backs up'); last = z; }
  assert.deepEqual(near.at(99), near.at(near.seconds), 'after the end it stays at the stop');
});

test('a lift rises along the face of the building from the street to the roof, and comes down the same way', () => {
  const up = city.liftRide([100, 200], [0, 1], 40, true), down = city.liftRide([100, 200], [0, 1], 40, false);
  assert.deepEqual([up.at(0).y, up.at(up.seconds).y], [0, 40]);
  assert.deepEqual([down.at(0).y, down.at(down.seconds).y], [40, 0]);
  for (const t of [0, 1, up.seconds]) assert.deepEqual([up.at(t).x, up.at(t).z], [100, 201.5], 'it stays in front of the door, a step out from the wall');
  assert.ok(Math.abs(up.at(0).yaw - Math.PI) < 1e-9, 'the rider looks out over the city');
  assert.ok(city.liftRide([0, 0], [1, 0], 4).seconds >= 2 && city.liftRide([0, 0], [1, 0], 900).seconds <= 6);
});

test('a train leaves its platform, runs the tunnel and stands at the next; the carriage on its track is the train', () => {
  const plan = city.platformOf(SEED, null, 1, 1), ride = city.trainRide(plan, 3);
  assert.ok(ride.seconds >= 4 && ride.seconds <= 9);
  assert.ok(city.trainRide(plan, 40).seconds <= 9 && city.trainRide(plan, 1).seconds < ride.seconds);
  const legs = [];
  let z = -Infinity;
  for (let t = 0; t <= ride.seconds + 1e-9; t += 0.05) { const at = ride.at(t); if (legs.at(-1) !== at.leg) { legs.push(at.leg); z = -Infinity; } assert.ok(at.z >= z - 1e-9, 'a train never backs up'); z = at.z; assert.equal(at.x, city.TRACK_X); }
  assert.deepEqual(legs, ['leave', 'tunnel', 'arrive']);
  assert.equal(ride.at(0).z, plan.d / 2); assert.equal(ride.at(ride.seconds).z, plan.d / 2);
  assert.ok(ride.at(ride.seconds * 0.5).z > plan.d + city.TUNNEL, 'half way it is deep in the tunnel');
  // The rider's platform is the same room without that one carriage; the far track keeps its own.
  const seen = city.ridersPlatform(plan), carriages = (p) => p.parts.filter((x) => x.part === 'train_carriage').map((x) => x.x);
  assert.deepEqual(carriages(plan), [city.TRACK_X, plan.w - city.TRACK_X]); assert.deepEqual(carriages(seen), [plan.w - city.TRACK_X]);
  assert.equal(seen.parts.length, plan.parts.length - 1); assert.deepEqual(seen.points, plan.points);
  // Lamps hang in the tunnel only, on both walls, and the same lamp is the same place from any z.
  const lamps = city.tunnelLamps(plan, 60);
  assert.ok(lamps.length >= 8);
  for (const [x, y, lz] of lamps) { assert.ok(lz <= -2 || lz >= plan.d + 2, 'no tunnel lamp over the platform'); assert.ok(x < 1 || x > plan.w - 1); assert.ok(y > 2); }
  assert.deepEqual(city.tunnelLamps(plan, plan.d / 2, 10), [], 'none in reach at the middle of the platform');
  const key = (l) => l.join(','), other = new Set(city.tunnelLamps(plan, 68).map(key));
  assert.ok(lamps.filter((l) => other.has(key(l))).length >= lamps.length - 4, 'lamps are fixed to the tunnel, not to the rider');
  // The tunnel's shell, ribs, rails and sleepers: boxes with a size, inside the tunnel's width, never over the platform.
  const parts = city.tunnelParts(plan, 60);
  assert.deepEqual([...new Set(parts.map((b) => b[6]))].sort(), [0, 1, 2, 3]);
  for (const [x, y, bz, sx, sy, sz] of parts) { assert.ok(sx > 0 && sy > 0 && sz > 0); assert.ok(x >= -0.1 && x <= plan.w + 0.1 && y >= -0.1 && y <= plan.h + 0.1); assert.ok(bz + sz / 2 <= 0 || bz - sz / 2 >= plan.d, `a tunnel box reaches over the platform at ${bz}`); }
  assert.deepEqual(city.tunnelParts(plan, plan.d / 2, 10), []);
});

// ---- in the window --------------------------------------------------------------------------------
function open3d(prefs = {}) {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const said = [], calls = [], frames = [], lit = [], fleet = [], crowd = [];
  const state = { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, found: [], canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer');
  // The stand-in renderer keeps what a frame would draw: the eye, the glowing boxes of the moving layer, and the traffic.
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, draw: (frame) => { frames.push(frame); return true; },
    upload: (mesh, data, n, index) => {
      if (index === 2) fleet.push(n);
      if (index === 1) { crowd.push(n); let glow = 0; for (let i = 0; i < n; i++) if (data[i * 14 + 10] === KIND.glow) glow++; lit.push(glow); }
    } });
  let kept = city.normalizePrefs(prefs);
  const call = async (name, ...args) => { calls.push([name, ...args]); if (name === 'cityPrefsSet') kept = city.normalizePrefs({ ...kept, ...args[0] }); return name.startsWith('cityPrefs') ? kept : state; };
  const view = cityView({ layer, renderer, call, say: (m) => said.push(m), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  const key = (k, type = 'keydown') => { const e = new document.defaultView.Event(type, { bubbles: true, cancelable: true }); e.key = k; layer.querySelector('.city-canvas').dispatchEvent(e); };
  let clock = 0;
  const tick = (n = 1) => { for (let i = 0; i < n; i++) view.frame(clock += 100); };
  const use = (space, id) => { const p = space.points.find((x) => x.id === id); assert.ok(p, `no point ${id}`); assert.equal(view.stand(p.x, p.z) || view.stand(...Object.values(city.arrival(space, p.to ?? {})).slice(0, 2)), true, `cannot stand at ${id}`); tick(2); key('e'); tick(2); };
  const prompt = () => layer.querySelector('.city-use').textContent, place = () => layer.querySelector('.city-place').textContent;
  const menu = () => layer.querySelector('.city-rides');
  const pick = (text) => { const b = [...menu().querySelectorAll('li button')].find((x) => x.textContent.startsWith(text)); assert.ok(b, 'no stop “' + text + '”'); b.click(); tick(1); };
  // Frames until the ride is over, and how many it took.
  const rideOut = () => { let n = 0; while (layer.dataset.ride && n < 200) { tick(1); n++; } assert.equal(layer.dataset.ride, undefined, 'the ride never ended'); return n; };
  return { document, layer, view, said, calls, frames, lit, fleet, crowd, key, tick, use, prompt, place, menu, pick, rideOut };
}
const busStops = () => { const first = city.busLine(SEED, null, 0, 0)[1], line = city.busLine(SEED, null, 0, first.block[1]); return [first, line[line.findIndex((x) => x.id === first.id) + 1]]; };
async function atStop(ui) {
  const [first, second] = busStops();
  await ui.view.open(); ui.tick(2);
  assert.equal(ui.view.stand(first.x, first.z + 3), true); ui.tick(2);
  ui.key('e'); ui.tick(2);
  return [first, second];
}

test('a bus ride is watched: the eye moves down the street for a few seconds and the walker steps off at the chosen stop', async () => {
  const ui = open3d(), [first, second] = await atStop(ui);
  ui.pick(second.name);
  assert.equal(ui.layer.dataset.ride, 'bus'); assert.equal(ui.menu().hidden, true);
  assert.equal(ui.place(), 'Bus 1 to ' + second.name); assert.equal(ui.prompt(), 'E · Skip the ride'); assert.equal(ui.layer.dataset.near, 'ride');
  assert.match(ui.said.at(-1), /^Bus 1 to .+\. E skips the ride\.$/);
  const lane = Math.floor(first.x / 64) * 64 + 4, seen = [];
  // Walking keys do nothing on a bus, and the camera key is not taken.
  ui.key('w');
  const mode = ui.layer.dataset.mode;
  ui.key('v');
  assert.equal(ui.layer.dataset.mode, mode);
  while (ui.layer.dataset.ride) { ui.tick(1); if (ui.layer.dataset.ride) { const at = ui.view.where(); seen.push(at.z); assert.equal(at.x, lane, 'on the roadway'); assert.ok(Math.abs(ui.frames.at(-1).cam[1] - (1.1 + 1.7)) < 1e-6, 'the eye of someone sitting in a bus'); } assert.ok(seen.length < 120); }
  ui.key('w', 'keyup');
  assert.ok(seen.length >= 25, `a ride of ${seen.length} frames is long enough to watch`);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] > seen[i - 1], 'further down the street every frame');
  assert.ok(seen[0] < first.z + 8 && seen.at(-1) > second.z - 8, 'from the one stop to the other');
  const at = ui.view.where();
  assert.ok(Math.hypot(at.x - second.x, at.z - second.z) < 4, 'by the stop that was chosen');
  assert.match(ui.said.at(-1), /^You rode Bus 1 \d+ blocks? south\. This is a ride as scenery: a change of place\.$/);
  assert.notEqual(ui.prompt(), 'E · Skip the ride'); assert.equal(ui.layer.dataset.y, undefined);
  // A ride reads the saved city and recorded state and writes nothing.
  for (const [name] of ui.calls) assert.ok(['cityPrefsGet', 'cityState', 'harnessState', 'serverRoom', 'modelFit'].includes(name), name + ' was called');
});

test('the use key skips a ride, and a skipped ride ends in the same place as one watched to the end', async () => {
  const watched = open3d(), [, second] = await atStop(watched);
  watched.pick(second.name); watched.rideOut();
  const skipped = open3d(); await atStop(skipped);
  skipped.pick(second.name);
  assert.equal(skipped.layer.dataset.ride, 'bus');
  skipped.key('e'); skipped.tick(1);
  assert.equal(skipped.layer.dataset.ride, undefined);
  const a = watched.view.where(), b = skipped.view.where();
  assert.deepEqual([b.x, b.z, b.space], [a.x, a.z, a.space]);
  assert.equal(skipped.said.at(-1), watched.said.at(-1));
});

test('with motion reduced a ride is a cut, and so it is on the 2D map', async () => {
  const still = open3d();
  still.document.documentElement.dataset.motion = 'reduce';
  const [, second] = await atStop(still);
  still.pick(second.name);
  assert.equal(still.layer.dataset.ride, undefined, 'nothing to watch');
  const at = still.view.where();
  assert.ok(Math.hypot(at.x - second.x, at.z - second.z) < 4);
  assert.match(still.said.at(-1), /^You rode Bus 1/);
  assert.ok(!still.said.some((m) => /skips the ride/.test(m)));
  // The lift, too.
  const tower = city.buildingById(SEED, null, 'central.user-settings'), room = city.roomOf(SEED, null, tower);
  still.view.enter(tower); still.tick(2); still.use(room, 'lift');
  assert.equal(still.layer.dataset.ride, undefined); assert.equal(still.view.where().space, 'roof');
  // The 2D map: a bus ride from its stop is the same cut.
  const flat = open3d({ preset: 'flat' }); await atStop(flat);
  flat.pick(second.name);
  assert.equal(flat.layer.dataset.ride, undefined);
  const there = flat.view.where();
  assert.ok(Math.hypot(there.x - second.x, there.z - second.z) < 4);
});

test('choosing the 2D map during a ride ends the ride where it was going, and the walker is on the street', async () => {
  // The lift down ends in the lobby, at the room's own coordinates. The flat map has no inside, so the
  // ride is finished first and the walker then stands on the street by the tower's door.
  const ui = open3d(), tower = city.buildingById(SEED, null, 'central.user-settings'), room = city.roomOf(SEED, null, tower), roof = city.roofOf(tower);
  await ui.view.open(); ui.view.enter(tower); ui.tick(2);
  ui.use(room, 'lift'); ui.rideOut();
  ui.use(roof, 'lift'); ui.tick(3);
  assert.equal(ui.layer.dataset.ride, 'lift');
  ui.view.setPreset('flat');
  assert.equal(ui.layer.dataset.ride, undefined, 'the ride is over at once');
  await new Promise((r) => setTimeout(r, 0)); ui.tick(40); // long past when the lift would have arrived
  assert.equal(ui.layer.dataset.preset, 'flat');
  const at = ui.view.where();
  assert.deepEqual([at.space, at.inside, at.on], [null, null, null], 'on the street: in no room, on no roof');
  assert.ok(Math.hypot(at.x - tower.door[0], at.z - tower.door[1]) < 6, `by the tower's door: ${at.x}, ${at.z}`);
  assert.equal(ui.layer.dataset.inside, undefined);
  // A bus: the rider is at the stop that was chosen, as if the ride had been watched.
  const bus = open3d(), [, second] = await atStop(bus);
  bus.pick(second.name); bus.tick(3);
  assert.equal(bus.layer.dataset.ride, 'bus');
  bus.view.setPreset('flat');
  await new Promise((r) => setTimeout(r, 0)); bus.tick(40);
  assert.equal(bus.layer.dataset.ride, undefined);
  const there = bus.view.where();
  assert.ok(Math.hypot(there.x - second.x, there.z - second.z) < 4, `at the chosen stop: ${there.x}, ${there.z}`);
});

test('the lift is watched from the face of the building: up to the roof and down again', async () => {
  const ui = open3d(), tower = city.buildingById(SEED, null, 'central.user-settings'), room = city.roomOf(SEED, null, tower), roof = city.roofOf(tower);
  await ui.view.open(); ui.view.enter(tower); ui.tick(2);
  ui.use(room, 'lift');
  assert.equal(ui.layer.dataset.ride, 'lift'); assert.equal(ui.place(), 'The lift up the face of User Settings');
  assert.equal(ui.layer.dataset.space, 'roof', 'the ride is out in the city, not in the room');
  const eyes = [], spots = new Set();
  while (ui.layer.dataset.ride) { ui.tick(1); if (ui.layer.dataset.ride) { eyes.push(ui.frames.at(-1).cam[1]); const at = ui.view.where(); spots.add(at.x.toFixed(2) + ',' + at.z.toFixed(2)); } assert.ok(eyes.length < 100); }
  assert.ok(eyes.length >= 15, `${eyes.length} frames`);
  for (let i = 1; i < eyes.length; i++) assert.ok(eyes[i] >= eyes[i - 1], 'the eye only rises');
  assert.ok(eyes[0] < 4 && eyes.at(-1) > roof.y * 0.8, `from the street (${eyes[0]}) to near the roof (${eyes.at(-1)})`);
  assert.equal(spots.size, 1, 'straight up');
  const [sx, sz] = [...spots][0].split(',').map(Number);
  assert.ok(sx < tower.x - 0.2 || sx > tower.x + tower.w + 0.2 || sz < tower.z - 0.2 || sz > tower.z + tower.d + 0.2, 'outside the walls');
  const up = ui.view.where();
  assert.deepEqual([up.space, up.on, up.height], ['roof', tower.id, roof.y]);
  assert.match(ui.said.at(-1), /On the roof of User Settings/);
  assert.ok(Math.abs(ui.frames.at(-1).cam[1] - (roof.y + 1.7)) < 1e-6);
  // Down: the eye comes down the face, and then the walker is in the room.
  ui.use(roof, 'lift');
  assert.equal(ui.layer.dataset.ride, 'lift'); assert.equal(ui.place(), 'The lift down the face of User Settings');
  const first = ui.frames.at(-1).cam[1];
  ui.tick(8);
  assert.ok(ui.frames.at(-1).cam[1] < first, 'coming down');
  ui.rideOut();
  assert.deepEqual([ui.view.where().space, ui.view.where().inside], ['room', tower.id]);
});

test('the words on screen change in the same step as the place: no frame passes in which the state says one thing and the words another', async () => {
  // On a slow machine a frame is tens of milliseconds, and a reader of the window (a screen reader, a
  // check) that saw the state change used to find the place line still naming where the walker had been.
  const ui = open3d(), tower = city.buildingById(SEED, null, 'central.user-settings'), room = city.roomOf(SEED, null, tower);
  await ui.view.open(); ui.tick(2);
  ui.view.enter(tower);
  assert.deepEqual([ui.layer.dataset.space, ui.place()], ['room', 'User Settings · ' + room.name], 'inside, and said so, before any frame');
  const lift = room.points.find((p) => p.id === 'lift');
  assert.equal(ui.view.stand(lift.x, lift.z) || ui.view.stand(...Object.values(city.arrival(room, lift.to)).slice(0, 2)), true);
  assert.equal(ui.prompt(), 'E · Lift to the roof', 'what is in reach is said as soon as the walker stands there');
  ui.key('e');
  assert.deepEqual([ui.layer.dataset.ride, ui.place(), ui.prompt()], ['lift', 'The lift up the face of User Settings', 'E · Skip the ride']);
  ui.key('e');
  assert.deepEqual([ui.layer.dataset.ride, ui.layer.dataset.space, ui.place()], [undefined, 'roof', 'Roof of User Settings'], 'skipped: on the roof, and said so');
  ui.view.leave(true);
  assert.deepEqual([ui.layer.dataset.space, ui.place()], [undefined, '01 Central District']);
});

test('a train ride: the carriage leaves with the rider, lamps pass in the tunnel, and the next platform is around it at the end', async () => {
  const ui = open3d(), central = city.station(SEED, null, 1, 1), here = city.platformOf(SEED, null, 1, 1), there = city.platformOf(SEED, null, 3, 0);
  await ui.view.open(); ui.tick(2);
  assert.equal(ui.view.stand(central.entrance.x, central.entrance.z + 5.4), true); ui.tick(2);
  ui.key('e'); ui.tick(2);
  ui.use(here, 'board'); ui.pick('Technology');
  assert.equal(ui.layer.dataset.ride, 'train'); assert.equal(ui.place(), 'Train to Technology'); assert.equal(ui.layer.dataset.space, 'platform');
  const zs = [], lamps = [];
  while (ui.layer.dataset.ride) { ui.tick(1); if (ui.layer.dataset.ride) { const at = ui.view.where(); zs.push(at.z); lamps.push(ui.lit.at(-1)); assert.equal(at.x, city.TRACK_X); } assert.ok(zs.length < 120); }
  assert.ok(zs.length >= 30, `${zs.length} frames`);
  assert.ok(Math.max(...zs) > here.d + city.TUNNEL, 'out of the platform and deep into the tunnel');
  assert.ok(zs.some((z) => z < 0), 'and in from the tunnel at the far side of the next platform');
  assert.ok(Math.max(...lamps) >= 8, 'tunnel lamps were drawn');
  assert.equal(ui.place(), 'Technology station · Line D and Line 1');
  assert.deepEqual([ui.view.where().x, ui.view.where().z], [there.spawn.x, there.spawn.z], 'on the island of the next platform');
  assert.match(ui.said.at(-1), /Technology station, about \d+ min\. A ride is a change of place; no time passed\.$/);
  ui.tick(2);
  assert.equal(ui.lit.at(-1), 0, 'no tunnel lamps once the ride is over');
  // Fast travel in the middle of a ride gives the ride up.
  ui.use(there, 'board'); ui.pick('Central');
  assert.equal(ui.layer.dataset.ride, 'train');
  ui.view.goTo(city.buildingById(SEED, null, 'central.user-settings')); ui.tick(3);
  assert.equal(ui.layer.dataset.ride, undefined); assert.equal(ui.view.where().space, null);
});

test('street life is a choice of three: quiet thins the scenery, busy adds to it, and the usual setting is what the seed always gave', async () => {
  assert.deepEqual(Object.keys(city.STREET_LIFE), ['quiet', 'usual', 'busy']);
  assert.equal(city.normalizePrefs().streetLife, 'usual');
  assert.equal(city.normalizePrefs({ streetLife: 'busy' }).streetLife, 'busy');
  assert.equal(city.normalizePrefs({ streetLife: 'crowded' }).streetLife, 'usual', 'an unknown word keeps the usual');
  assert.equal(city.mergePrefs(city.normalizePrefs({ streetLife: 'quiet' }), { streetLife: 7 }).streetLife, 'quiet');
  let quiet = 0, usual = 0, busy = 0;
  for (let cx = -6; cx < 6; cx++) for (let cz = -6; cz < 6; cz++) {
    const u = city.passersBy(SEED, cx, cz), q = city.passersBy(SEED, cx, cz, city.STREET_LIFE.quiet), b = city.passersBy(SEED, cx, cz, city.STREET_LIFE.busy);
    assert.deepEqual(city.passersBy(SEED, cx, cz, 1), u);
    assert.deepEqual(q, u.slice(0, q.length), 'the quiet street keeps the first of the usual walkers');
    assert.deepEqual(b.slice(0, u.length), u, 'the busy street keeps every usual walker and adds more');
    quiet += q.length; usual += u.length; busy += b.length;
  }
  assert.ok(quiet < usual / 2 && busy > usual * 2, `${quiet} < ${usual} < ${busy}`);
  const cars = (d) => city.traffic(SEED, 100, 100, 400, 12.5, undefined, undefined, d);
  assert.deepEqual(cars(1), city.traffic(SEED, 100, 100, 400, 12.5));
  assert.ok(cars(0.5).length < cars(1).length * 0.7 && cars(2).length > cars(1).length * 1.5, `${cars(0.5).length} < ${cars(1).length} < ${cars(2).length}`);
  // In the window the choice changes what a frame draws.
  const drawn = async (streetLife) => { const ui = open3d({ streetLife }); await ui.view.open(); ui.tick(3); return { cars: Number(ui.layer.dataset.traffic), boxes: ui.crowd.at(-1) }; };
  const q = await drawn('quiet'), u = await drawn('usual'), b = await drawn('busy');
  assert.ok(q.cars <= u.cars && u.cars <= b.cars && q.cars < b.cars, `vehicles: ${q.cars} ${u.cars} ${b.cars}`);
  assert.ok(q.boxes <= u.boxes && u.boxes <= b.boxes && q.boxes < b.boxes, `boxes of walkers: ${q.boxes} ${u.boxes} ${b.boxes}`);
});
