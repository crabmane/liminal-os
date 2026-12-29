// M13 of the Infinite City: living streets. A character whose recorded state changes walks to where
// it now belongs instead of jumping there. The walk is scenery between two recorded states.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as city from '../src/core/city/index.mjs';
import { parseHTML } from 'linkedom';
import { cityView } from '../src/ui/city/view.mjs';
import { STRIDE } from '../src/ui/city/gl.mjs';

const SEED = city.DEFAULT_SEED;
const named = city.directory(SEED);
const building = (id) => named.find((b) => b.id === id) ?? null;
const blockSolid = (x, z, r = 0.3) => {
  const cx = Math.floor(x / city.CHUNK), cz = Math.floor(z / city.CHUNK), block = city.blockOf(SEED, cx, cz, null);
  return block.buildings.some((b) => x + r > b.x && x - r < b.x + b.w && z + r > b.z && z - r < b.z + b.d);
};
const STUDIO = building('technology.dev-studio');
const agent = (state, more = {}) => ({ id: 'a-1', name: 'Mara', profession: 'Engineer', state, ...more });
const placeOf = (a) => city.peopleOf({ agents: [a], tasks: [] }, named)[0].place;

test('a way across a grid goes round what stands in it, and there is none through a closed wall', () => {
  // A wall along x = 5 from z = -50 to z = 8, with the only gap above z = 8.
  const wall = (x, z) => Math.abs(x - 5) < 0.6 && z < 8;
  const way = city.pathOn(wall, [0, 0], [10, 0], { step: 1, pad: 12 });
  assert.ok(way, 'a way exists round the end of the wall');
  assert.deepEqual(way[0], [0, 0]); assert.deepEqual(way.at(-1), [10, 0]);
  assert.ok(way.some((p) => p[1] >= 8), 'it goes round the end');
  for (let i = 1; i < way.length; i++) {
    const [ax, az] = way[i - 1], [bx, bz] = way[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) * 4);
    for (let k = 1; k < n; k++) assert.equal(wall(ax + (bx - ax) * k / n, az + (bz - az) * k / n), false, 'no step of it passes through the wall');
  }
  assert.equal(city.pathOn((x) => Math.abs(x - 5) < 0.6, [0, 0], [10, 0], { step: 1, pad: 12 }), null, 'a wall with no end has no way round');
  assert.equal(city.pathOn(() => false, [0, 0], [3000, 0], { step: 1, pad: 5, budget: 500 }), null, 'a search that would go on too long gives up');
  assert.deepEqual(city.pathOn(() => true, [0, 0], [0.2, 0.1]), [[0, 0], [0.2, 0.1]], 'two points in the same cell are one step');
});

test('an agent given work walks from the door to its seat: along the street, then through the room', () => {
  const idle = placeOf(agent('idle')), working = placeOf(agent('working'));
  assert.equal(idle.space, 'street'); assert.equal(working.space, 'room'); assert.equal(working.buildingId, STUDIO.id);
  const legs = city.walkBetween(idle, working, { building, streetSolid: blockSolid });
  assert.deepEqual(legs.map((l) => l.space), ['street', 'room']);
  const [street, room] = legs, step = city.doorStep(STUDIO), plan = city.interior(STUDIO), exit = plan.points.find((p) => p.kind === 'exit');
  assert.deepEqual(street.points[0], [idle.x, idle.z], 'it starts where the agent stood');
  assert.deepEqual(street.points.at(-1), step, 'and reaches the door');
  assert.deepEqual(room.points[0], [exit.x, exit.z], 'inside it starts at the way in');
  assert.deepEqual(room.points.at(-1), [working.x, working.z], 'and ends at its own seat');
  assert.equal(room.buildingId, STUDIO.id);
  // Nothing of the room is walked through: every point between the ends is clear of walls and furniture.
  for (const p of room.points.slice(1, -1)) assert.equal(city.roomSolid(plan, p[0], p[1], 0.3), false, `clear at ${p}`);
  // The way back is the same in reverse order of spaces.
  assert.deepEqual(city.walkBetween(working, idle, { building, streetSolid: blockSolid }).map((l) => l.space), ['room', 'street']);
  // Walking it: it begins at the start, ends at the seat, and never jumps more than it walked.
  const total = city.walkLength(legs);
  assert.ok(total > 2 && total < 80, 'a short walk: ' + total.toFixed(1) + ' m');
  const first = city.walkAt(legs, 0), last = city.walkAt(legs, total + 5);
  assert.deepEqual([first.space, first.x, first.z], ['street', idle.x, idle.z]);
  assert.deepEqual([last.space, last.buildingId, last.done], ['room', STUDIO.id, true]);
  assert.ok(Math.hypot(last.x - working.x, last.z - working.z) < 1e-9);
  let before = first;
  for (let m = 0.25; m <= total; m += 0.25) {
    const now = city.walkAt(legs, m);
    if (now.space === before.space) assert.ok(Math.hypot(now.x - before.x, now.z - before.z) <= 0.25 + 1e-6, 'no jump within a space at ' + m);
    assert.ok(Number.isFinite(now.yaw));
    before = now;
  }
});

test('nothing is walked when nothing changed, when a building is unknown, or when the way is too far', () => {
  const idle = placeOf(agent('idle')), working = placeOf(agent('working'));
  assert.equal(city.walkBetween(idle, { ...idle }, { building, streetSolid: blockSolid }), null, 'the same place');
  // The same seat with another pose (working, then failed) is not a walk: nobody goes out by the
  // door and comes back to stand where they sat.
  assert.equal(city.walkBetween(working, { ...working, seated: !working.seated }, { building, streetSolid: blockSolid }), null, 'a change of pose alone');
  // Another spot in the same room is walked across the room, without the door.
  const exit = city.roomOf(SEED, null, building(working.buildingId)).points.find((p) => p.kind === 'exit');
  const across = city.walkBetween(working, { ...working, x: exit.x, z: exit.z - 2, seated: false }, { building, streetSolid: blockSolid });
  assert.deepEqual(across.map((l) => [l.space, l.buildingId]), [['room', working.buildingId]]);
  assert.deepEqual(across[0].points[0], [working.x, working.z]); assert.deepEqual(across[0].points.at(-1), [exit.x, exit.z - 2]);
  assert.ok(across[0].metres <= Math.hypot(exit.x - working.x, exit.z - 2 - working.z) * 1.6 + 1, 'about as far as the room is across: ' + across[0].metres);
  assert.equal(city.samePlace(idle, { ...idle }), true); assert.equal(city.samePlace(idle, working), false);
  assert.equal(city.walkBetween(idle, working, { building: () => null, streetSolid: blockSolid }), null, 'a building that is not in the city');
  // Off duty the agent stands at its home, which is in another district: too far to watch, so it is a cut.
  const home = placeOf(agent('idle', { suspended: true }));
  assert.notEqual(home.buildingId, idle.buildingId);
  assert.ok(Math.hypot(home.x - idle.x, home.z - idle.z) > city.WALK_LIMIT);
  assert.equal(city.walkBetween(idle, home, { building, streetSolid: blockSolid }), null);
  assert.equal(city.walkBetween(null, idle, { building, streetSolid: blockSolid }), null, 'an agent seen for the first time is simply there');
});

// The window with a stand-in renderer and a recorded state the test can change.
function open3d(agents) {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const moving = [], said = [];
  const saved = { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, canUndo: false, pluginTypes: [], counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer'), state = { agents, tasks: [] };
  let prefs = city.normalizePrefs({ passersBy: false, traffic: false });
  const call = async (name, arg) => {
    if (name === 'cityPrefsGet') return prefs;
    if (name === 'cityPrefsSet') { prefs = city.mergePrefs(prefs, arg); return prefs; }
    if (name === 'harnessState') return state;
    if (name === 'serverRoom') return null;
    return saved;
  };
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, upload: (mesh, data, n, l) => { if (l === 1) moving.push({ n, data: Array.from(data.subarray(0, n * STRIDE)) }); }, draw: () => true });
  const view = cityView({ layer, renderer, call, say: (m) => said.push(m), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  let clock = 0;
  const frames = (n, ms = 100) => { for (let i = 0; i < n; i++) view.frame(clock += ms); };
  // The boxes of layer 1 drawn in the last frame, and where the first of them stands.
  const drawn = () => { const last = moving.at(-1); return { n: last.n, at: last.n ? [last.data[0], last.data[2]] : null }; };
  const labels = () => [...layer.querySelectorAll('.city-label')].filter((n) => !n.hidden && n.dataset.state === 'agent').map((n) => n.textContent);
  return { document, layer, view, state, frames, drawn, labels, said };
}

test('in the window a hired agent given work is seen walking to the door, then inside to its seat; the label keeps the recorded state', async () => {
  const mara = agent('idle');
  const ui = open3d([mara]);
  await ui.view.open(); ui.frames(1);
  ui.view.goTo(STUDIO);   // first person: the only figure drawn is the agent
  await ui.view.readLive(); ui.frames(2);
  assert.equal(ui.layer.dataset.walking, '0', 'seen for the first time, it is simply there');
  const stood = ui.drawn();
  assert.ok(stood.n > 0);
  // The record changes: the agent is working now.
  mara.state = 'working';
  await ui.view.readLive();
  assert.equal(ui.layer.dataset.walking, '1');
  ui.frames(2);
  const a = ui.drawn(); ui.frames(3); const b = ui.drawn();
  assert.ok(a.at && b.at && Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]) > 0.2, 'on the street it is moving: ' + JSON.stringify([a.at, b.at]));
  // What is written about it is the recorded state. Walking is not a state and is never written.
  assert.equal(ui.view.people()[0].pose, 'working');
  assert.match(ui.view.people()[0].line, /^Mara, Engineer: working/);
  assert.ok(!ui.labels().some((t) => /walk/i.test(t)));
  // After the door it is inside, so the street shows only the walker.
  const legs = city.walkBetween(placeOf(agent('idle')), placeOf(agent('working')), { building, streetSolid: blockSolid });
  ui.frames(Math.ceil(legs[0].metres / city.WALK_PACE * 10) + 2);
  const gone = ui.drawn();
  assert.ok(gone.n < a.n, 'the agent has left the street');
  assert.equal(ui.layer.dataset.walking, '1', 'and is still on its way inside');
  // Seen from inside the room, it comes in at the door and ends in its seat.
  ui.view.enter(STUDIO); ui.frames(2);
  const inRoom = ui.drawn();
  assert.ok(inRoom.n > 0, 'it is in the room');
  ui.frames(Math.ceil(legs[1].metres / city.WALK_PACE * 10) + 5);
  assert.equal(ui.layer.dataset.walking, '0', 'the walk is over');
  const sat = ui.drawn();
  assert.ok(sat.n > 0 && sat.at, 'drawn in the room, seated');
  assert.notDeepEqual(sat.at, inRoom.at, 'not where it came in');
  assert.ok(ui.labels().includes('Mara · working'), 'in the room its label says what is recorded: ' + ui.labels().join(' | '));
  assert.ok(stood.n > 0);
});

test('with motion reduced nobody walks: a changed state is simply where it is', async () => {
  const mara = agent('idle');
  const ui = open3d([mara]);
  ui.document.documentElement.dataset.motion = 'reduce';
  await ui.view.open(); ui.frames(1);
  await ui.view.readLive();
  mara.state = 'working';
  await ui.view.readLive(); ui.frames(2);
  assert.equal(ui.layer.dataset.walking, '0');
});

