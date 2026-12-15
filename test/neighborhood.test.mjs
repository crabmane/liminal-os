import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { ROOMS, drawMap, stationWorld, walkCrew, toggleMinimap, crewSpots } from '../src/ui/map.mjs';
import { HOOD, HOMES, HANGOUTS, hoodKind, hoodOpen, hoodChunk, inHood } from '../src/ui/neighborhood.mjs';
import { locate } from '../src/ui/world.mjs';
import { useDocument, keepGlobals } from './dom.mjs';

const near = ([x, y], [a, b]) => Math.abs(x - a) + Math.abs(y - b) === 1;
const tiles = () => [...Array(HOOD.w * HOOD.h).keys()].map((i) => [HOOD.x + i % HOOD.w, HOOD.y + Math.floor(i / HOOD.w)]);
function reached(from) {
  const seen = new Set([from.join(':')]), queue = [from];
  for (const [x, y] of queue) for (const p of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
    if (!hoodOpen(...p) || seen.has(p.join(':'))) continue;
    seen.add(p.join(':')); queue.push(p);
  }
  return seen;
}

test('the Crew Neighborhood sits south of the atrium, entered by two doorways, with every home and hangout reachable', () => {
  assert.deepEqual(locate(1, 14), { cx: -2, cy: 1, x: 3, y: 2, hub: false, hood: true });
  assert.ok(inHood(-1, 2) && !inHood(0, 1) && !inHood(-3, 1));
  const chunk = hoodChunk(-2, 1);
  assert.ok(chunk.hood && !chunk.hub && Object.isFrozen(chunk) && Object.isFrozen(chunk.grid) && chunk.grid.every(Object.isFrozen), 'the shared chunk cannot be changed by a caller');
  const world = stationWorld();
  // The atrium's south wall opens only at the two doorways.
  assert.deepEqual([...Array(HOOD.w).keys()].map((i) => HOOD.x + i).filter((x) => world.walkable(x, HOOD.y)), [1, 8]);
  for (const x of [1, 8]) assert.ok(world.walkable(x, 11) && world.path([x, 11], [x, 12]).length === 1, 'doorway at ' + x);
  const open = tiles().filter((p) => hoodOpen(...p));
  for (const door of [[1, 12], [8, 12]]) assert.equal(reached(door).size, open.length, 'every open tile from ' + door);
  for (const [house, porch] of HOMES) {
    assert.equal(hoodKind(...house), 'h');
    assert.equal(hoodKind(...porch), 'p');
    assert.ok(near(house, porch), 'porch beside its home');
  }
  for (const [job, spots] of Object.entries(HANGOUTS)) for (const p of spots) assert.ok(hoodOpen(...p), job + ' ' + p);
  // Its streets end at gates that run straight on into the generated wings around it.
  for (const [from, to] of [[[11, 15], [13, 15]], [[11, 22], [13, 22]], [[-2, 15], [-4, 15]], [[-2, 22], [-4, 22]], [[1, 25], [1, 27]], [[8, 25], [8, 27]]])
    assert.equal(world.path(from, to).length, 2, from + ' to ' + to);
  // One walk from the atrium to the far corner of the neighborhood.
  assert.ok(world.path(ROOMS.atrium.at, [11, 22]).length > 0);
});

test('idle crew walk home to the neighborhood and walk back when a session opens',(t)=>{
  const { document } = parseHTML('<svg id="map"></svg>');
  useDocument(t,document);
  const root = document.querySelector('#map'), talked = [];
  const open = { onCrew: (id) => talked.push(id) };
  const crew = (status, duty) => [{ id: 'b', label: 'Bram', role: 'Builder', status, duty }];
  const at = () => root.querySelector('[data-crew="b"]').getAttribute('data-at').split(':').map(Number);

  drawMap(root, ROOMS.atrium.at, 'atrium', {}, () => {}, null, crew('active'), open);
  const post = at();
  assert.ok(!locate(...post) || post[1] < HOOD.y, 'a working Builder stands in the atrium');
  assert.equal(root.querySelectorAll('[data-crew]').length, 1, 'the corner map adds no second avatar');

  drawMap(root, ROOMS.atrium.at, 'atrium', {}, () => {}, null, crew('idle', 'rest'), open);
  const home = HOMES[0][1];
  assert.deepEqual(at(), post, 'the walk starts where the avatar stood');
  assert.equal(walkCrew(root, 1), 1, 'still on the way after one step');
  assert.ok(near(at(), post), 'one step is one tile');
  let last = at(), steps = 1;
  while (walkCrew(root, 1)) { assert.ok(near(at(), last)); last = at(); steps++; }
  assert.deepEqual(at(), home, 'a resting crew member ends on their own porch');
  assert.ok(steps >= 15, 'the route goes round, through a doorway');
  assert.match(root.querySelector('[data-crew="b"] title').textContent, /Crew Neighborhood \(sim: rest\)/);

  // A real session opening sends them back to their post.
  drawMap(root, ROOMS.atrium.at, 'atrium', {}, () => {}, null, crew('active'), open);
  walkCrew(root, 200);
  assert.deepEqual(at(), post);

  // With reduced motion the avatar moves at once.
  globalThis.matchMedia = () => ({ matches: true });
  try {
    drawMap(root, ROOMS.atrium.at, 'atrium', {}, () => {}, null, crew('idle', 'socialize'), open);
    assert.equal(walkCrew(root, 1), 0);
    assert.ok(HANGOUTS.socialize.some((p) => p.join(':') === at().join(':')), 'socializing crew wait at the café');
  } finally { delete globalThis.matchMedia; }

  // The corner map shows one dot per crew member; clicking it opens a talk like the avatar does.
  const dot = root.querySelector('[data-crew-dot="b"]');
  assert.ok(dot);
  dot.dispatchEvent(new globalThis.document.defaultView.Event('click'));
  root.querySelector('[data-crew="b"]').dispatchEvent(new globalThis.document.defaultView.Event('click'));
  assert.deepEqual(talked, ['b', 'b']);
  const mini = root.querySelector('[data-layer="minimap"]');
  const player = () => mini.querySelector('rect[fill="#ffe7a8"]');
  const labels = () => [...mini.querySelectorAll('text')].map((t) => t.textContent);
  assert.ok(labels().includes('ATRIUM'));
  assert.equal(toggleMinimap(root), false);
  assert.equal(mini.getAttribute('display'), 'none', 'hiding the map hides the dots inside it too');
  // Walk off east while the map is hidden; showing it again draws where the walker is now.
  drawMap(root, [40, 8], 'passage', {}, () => {}, null, crew('idle', 'rest'), open);
  assert.equal(toggleMinimap(root), true);
  assert.equal(mini.getAttribute('display'), null);
  assert.ok(!labels().includes('ATRIUM'), 'the reopened map is drawn round the walker, far east of the atrium');
  assert.equal(player().getAttribute('visibility'), 'visible');
  assert.ok(root.querySelector('[data-crew-dot="b"]'), 'crew dots come back with the map');
});

test('a crew larger than the named spots still fits, one per tile, and nobody is lost', () => {
  const named = HOMES.length + Object.values(HANGOUTS).flat().length;
  const crew = [...Array(named + 15).keys()].map((i) => ({ id: 'c' + i, label: 'C' + i, role: ['Coordinator', 'Builder', 'Reviewer', 'Researcher'][i % 4], status: 'idle', duty: ['rest', 'socialize', 'wander', 'job'][i % 4] }));
  assert.ok(crew.length > named, 'more crew than named homes and hangout spots');
  const spots = crewSpots(crew);
  assert.equal(spots.length, crew.length);
  assert.equal(new Set(spots.map(([, p]) => p.join(':'))).size, crew.length);
  assert.ok(spots.every(([, p]) => hoodOpen(...p)));
});

test('no test in this file leaves its document behind',()=>assert.equal(Object.hasOwn(globalThis,'document'),false));

test('the comfort choices on the page win over the system motion setting', (t) => {
  const { document } = parseHTML('<html><body><svg id="map"></svg></body></html>');
  useDocument(t, document);
  keepGlobals(t, 'matchMedia');
  const root = document.querySelector('#map'), open = { onCrew: () => {} };
  const crew = (status, duty) => [{ id: 'b', label: 'Bram', role: 'Builder', status, duty }];
  const walks = (motion, effects, systemReduce) => {
    const d = document.documentElement.dataset;
    if (motion) d.motion = motion; else delete d.motion;
    if (effects) d.effects = effects; else delete d.effects;
    globalThis.matchMedia = () => ({ matches: systemReduce });
    drawMap(root, ROOMS.atrium.at, 'atrium', {}, () => {}, null, crew('active'), open);
    walkCrew(root, 400);
    drawMap(root, ROOMS.atrium.at, 'atrium', {}, () => {}, null, crew('idle', 'rest'), open);
    return walkCrew(root, 1) > 0;
  };
  assert.equal(walks(null, null, false), true, 'no choice, system allows motion: they walk');
  assert.equal(walks(null, null, true), false, 'no choice, system asks for less: they move at once');
  assert.equal(walks('full', null, true), true, 'Full motion wins over the system');
  assert.equal(walks('reduce', null, false), false, 'Less motion wins over the system');
  assert.equal(walks('system', 'low', false), false, 'Low effects hold everything still');
});
