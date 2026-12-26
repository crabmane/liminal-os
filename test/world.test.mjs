import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { ROOMS, accessible, drawMap, stationWorld } from '../src/ui/map.mjs';
import { SIZE } from '../src/ui/expedition.mjs';
import { ATRIUM, VIEW, iso, inAtrium, wingExists, tileOf, locate, openWorld, wingsInView, HOME, ZOOM, clampZoom, frameOf, panBy, tileAt } from '../src/ui/world.mjs';
import { useDocument } from './dom.mjs';

const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;

test('the atrium and the wings are one walking surface joined at four doorways', () => {
  const world = stationWorld('after-hours', 'local');
  assert.deepEqual(tileOf(0, 0, 0, 3), [ROOMS.passage.at[0] + 1, ROOMS.passage.at[1]], 'the hub gate is the tile east of the Passage Gate');
  assert.deepEqual(locate(12, 8), { cx: 0, cy: 0, x: 0, y: 3, hub: true, hood: false });
  for (const [cx, cy, x, y] of [[0, 0, 0, 0], [3, -2, 6, 6], [-5, 4, 2, 5], [40, 40, 3, 3]]) {
    assert.deepEqual(locate(...tileOf(cx, cy, x, y)), { cx, cy, x, y, hub: cx === 0 && cy === 0, hood: false });
  }
  // Inside the atrium the hand-built rule decides, tile for tile.
  for (let y = 0; y < ATRIUM; y++) for (let x = 0; x < ATRIUM; x++) {
    assert.equal(inAtrium(x, y), true);
    assert.equal(locate(x, y), null);
    assert.equal(world.walkable(x, y), accessible(x, y));
  }
  // Every way out of the atrium, for several seeds: a gate line always lands on these four tiles.
  for (const seed of ['after-hours', 'rain', 'metro', '7']) {
    const station = stationWorld(seed, 'doorways');
    const doors = [];
    for (let i = 0; i < ATRIUM; i++) {
      if (station.walkable(ATRIUM - 1, i) && station.walkable(ATRIUM, i)) doors.push([ATRIUM - 1, i]);
      if (station.walkable(i, ATRIUM - 1) && station.walkable(i, ATRIUM)) doors.push([i, ATRIUM - 1]);
      assert.equal(station.walkable(-1, i), false, 'nothing lies west of the atrium');
      assert.equal(station.walkable(i, -1), false, 'nothing lies north of the atrium');
    }
    assert.deepEqual(doors.sort((a, b) => a[0] - b[0] || a[1] - b[1]), [[1, 11], [8, 11], [11, 1], [11, 8]], seed);
  }
  assert.deepEqual(ROOMS.passage.at, [11, 8]);
});

test('wings tile the plane east and south of the atrium and never overlap the dome', () => {
  assert.equal(wingExists(0, 0), true);
  assert.equal(wingExists(0, -3), true);
  assert.equal(wingExists(-1, 1), true);
  assert.equal(wingExists(-1, 0), false);
  assert.equal(wingExists(-4, -4), false);
  assert.equal(wingExists(4096, 4096), true);
  assert.equal(wingExists(4097, 0), false);
  assert.equal(wingExists(0.5, 0), false);
  // No wing covers an atrium tile or the reserved quadrant north-west of its far corner.
  for (let cy = -6; cy <= 6; cy++) for (let cx = -6; cx <= 6; cx++) {
    if (!wingExists(cx, cy)) continue;
    for (const [x, y] of [tileOf(cx, cy, 0, 0), tileOf(cx, cy, SIZE - 1, SIZE - 1)]) {
      assert.equal(x < ATRIUM && y < ATRIUM, false, cx + ',' + cy);
    }
  }
  assert.equal(locate(-1, 3), null);
  assert.equal(locate(5, -1), null);
  assert.equal(locate(11, 11), null);
  assert.equal(locate(12.5, 8), null);
  // Only the four mid-edge gates of a wing's border can be walked.
  const world = openWorld({ seed: 'border', worldId: 'w', atrium: accessible });
  for (const [cx, cy] of [[0, 0], [2, 1], [-3, 5], [7, -4]]) {
    for (let i = 0; i < SIZE; i++) for (const [x, y] of [[i, 0], [i, SIZE - 1], [0, i], [SIZE - 1, i]]) {
      assert.equal(world.walkable(...tileOf(cx, cy, x, y)), i === 3, [cx, cy, x, y].join());
    }
  }
});

test('click-to-walk routes are shortest four-way walks and the search stays bounded', () => {
  const world = stationWorld('after-hours', 'local');
  const check = (from, to) => {
    const trail = world.path(from, to);
    assert.ok(trail.length, from + ' to ' + to);
    let at = from;
    for (const step of trail) {
      assert.ok(near(at, step), at + ' then ' + step);
      assert.ok(world.walkable(...step));
      at = step;
    }
    assert.deepEqual(at, to);
    return trail;
  };
  // From the Atrium marker the straight gate line is the shortest way to wing 1,0.
  const target = tileOf(1, 0, 3, 3), start = ROOMS.atrium.at;
  const out = check(start, target);
  assert.equal(out.length, world.path(start, ROOMS.passage.at).length + (target[0] - ROOMS.passage.at[0]));
  assert.equal(check(target, start).length, out.length);
  // Round a corner between wings, and between two atrium doorways.
  check(tileOf(0, 0, 3, 3), tileOf(1, 1, 3, 3));
  check(ROOMS.passage.at, [8, 12]);
  assert.deepEqual(world.path(start, start), []);
  assert.deepEqual(world.path(start, tileOf(0, 0, 4, 0)), [], 'a wall is not a destination');
  assert.deepEqual(world.path([-1, 3], start), [], 'nor a place to start from');
  // A click can only ever land on a drawn tile, so a search box this large is refused outright.
  assert.deepEqual(world.path(tileOf(0, 0, 3, 3), tileOf(30, 30, 3, 3)), []);
});

test('the overseer camera frames the atrium at home, pans by frame pixels and zooms within bounds', () => {
  assert.deepEqual(iso(...HOME), [VIEW[0] / 2, VIEW[1] / 2], 'home centres the classic frame, so it needs no transform');
  assert.deepEqual(frameOf(HOME, 1), { left: 0, top: 0, width: VIEW[0], height: VIEW[1] });
  // A bigger window (pad) or zooming out shows more world; zooming in shows less, centred the same.
  const wide = frameOf(HOME, 1, [100, 50]), out = frameOf(HOME, .6), close = frameOf(HOME, 2);
  assert.deepEqual([wide.width, wide.height], [VIEW[0] + 200, VIEW[1] + 100]);
  assert.ok(out.width > VIEW[0] && close.width < VIEW[0]);
  assert.equal(out.left + out.width / 2, VIEW[0] / 2);
  assert.equal(clampZoom(9), ZOOM.max);assert.equal(clampZoom(0), ZOOM.min);assert.equal(clampZoom(NaN), 1);
  // Dragging the picture moves the world under the pointer by exactly the drag, at any zoom.
  for (const z of [.6, 1, 2]) {
    const after = panBy(HOME, 56, -42, z), [a, b] = iso(...HOME), [c, d] = iso(...after);
    assert.ok(Math.abs((a - c) * z - 56) < 1e-9 && Math.abs((b - d) * z + 42) < 1e-9, 'zoom ' + z);
    assert.deepEqual(panBy(after, -56, 42, z).map((n) => Math.round(n * 1e9) / 1e9), HOME.map((n) => Math.round(n * 1e9) / 1e9));
  }
  // The tile under the middle of the frame is the focus tile; a tile to the right is east-north.
  assert.deepEqual(tileAt(HOME, 1, VIEW[0] / 2, VIEW[1] / 2), [5, 5]);
  assert.deepEqual(tileAt([20.5, 8.5], 2, VIEW[0] / 2, VIEW[1] / 2), [20, 8]);
  assert.deepEqual(tileAt(HOME, 1, VIEW[0] / 2 + 56, VIEW[1] / 2), [6, 4]);
  // Panning never leaves the generated world behind.
  let far = HOME;
  for (let i = 0; i < 5000; i++) far = panBy(far, -5600, 0, .6);
  assert.ok(far.every(Number.isFinite) && Math.abs(far[0]) < 1e5, String(far));
});

test('only the wings around the view are ever listed', () => {
  const home = wingsInView([0, 0]);
  assert.ok(home.some(([cx, cy]) => cx === 0 && cy === 0), 'the hub is on screen from the atrium');
  assert.ok(home.length >= 4 && home.length <= 16, String(home.length));
  for (const [cx, cy] of home) assert.equal(wingExists(cx, cy), true);
  // Back to front: a wing never comes before one that should be drawn behind it.
  for (let i = 1; i < home.length; i++) assert.ok(home[i][0] + home[i][1] >= home[i - 1][0] + home[i - 1][1]);
  // A margin only ever adds wings, and a distant view lists a similar, bounded number.
  const wide = wingsInView([0, 0], 150);
  for (const c of home) assert.ok(wide.some((w) => w[0] === c[0] && w[1] === c[1]));
  const far = wingsInView([28 * 7 * 300, 14 * 7 * 300], 150);
  assert.ok(far.length > 0 && far.length <= 40, String(far.length));
  for (const [cx, cy] of far) {
    const [x, y] = tileOf(cx, cy, 3, 3), [sx, sy] = iso(x + .5, y + .5);
    assert.ok(Math.abs(sx - 28 * 7 * 300 - VIEW[0] / 2) < 900 && Math.abs(sy - 14 * 7 * 300 - VIEW[1] / 2) < 700);
  }
  assert.deepEqual(wingsInView([0, -14 * 7 * 60], 150), [], 'nothing is generated north-west of the atrium');
});

test('the station map streams wings in and out around the camera and keeps the atrium grid',(t)=>{
  const { window } = parseHTML('<html><body><svg id="map"></svg></body></html>');
  useDocument(t,window.document);
  const root = document.getElementById('map');
  const calls = [];
  const draw = (at, open) => drawMap(root, at, 'passage', {}, (...args) => calls.push(args), undefined, undefined, open);
  const signs = () => [...root.querySelectorAll('.wing-sign')].map((s) => s.textContent).sort();
  const stage = () => root.querySelector('[data-layer="station"]');

  draw(ROOMS.atrium.at);
  const atHome = signs(), tiles = root.querySelectorAll('[data-world-tile]').length;
  assert.equal(root.querySelectorAll('[data-tile]').length, 144);
  assert.ok(atHome.includes('PASSAGE HUB'));
  assert.ok(atHome.length >= 4 && atHome.length <= 16, String(atHome.length));
  assert.equal(stage().hasAttribute('transform'), false, 'the atrium keeps its classic frame');
  assert.equal(root.querySelectorAll('#cursor').length, 1);
  assert.doesNotMatch(root.textContent, /#\d/, 'map text never looks like a receipt number');
  // A wing tile is a click target in world coordinates; empty space and props are not.
  root.querySelector('[data-world-tile="15:8"]').dispatchEvent(new window.Event('click'));
  assert.deepEqual(calls, [[[15, 8]]]);
  assert.equal(root.querySelector('[data-world-tile="12:7"]'), null, 'border tiles beside a gate are open air');
  for (const tile of root.querySelectorAll('[data-world-tile]')) {
    const [x, y] = tile.getAttribute('data-world-tile').split(':').map(Number);
    assert.equal(tile.getAttribute('class').includes('walkable'), stationWorld().walkable(x, y), x + ':' + y);
    assert.equal(tile.hasAttribute('data-tile'), false);
  }

  const mark = root.querySelector('#cursor'), outline = mark.lastChild;
  const homeMark = mark.getAttribute('transform');
  draw([6, 8], { view: { focus: HOME, zoom: 1 } });
  assert.equal(root.querySelector('#cursor'), mark, 'walking retains the cursor node');
  assert.equal(mark.lastChild, outline, 'walking retains the painted path');
  assert.equal(mark.getAttribute('transform'), 'translate(-56,196)');
  draw(ROOMS.atrium.at);
  assert.equal(mark.getAttribute('transform'), homeMark);

  const depth = root.querySelector('[data-layer="depth-props"]');
  const before = [...depth.children];
  const original = new Set(before);
  let movedRetained = 0, inserted = 0;
  const beforeInsert = depth.insertBefore.bind(depth), append = depth.append.bind(depth);
  const track = (node) => { if (original.has(node)) movedRetained++; else inserted++; };
  depth.insertBefore = (node, target) => { track(node); return beforeInsert(node, target); };
  depth.append = (...nodes) => { nodes.forEach(track); return append(...nodes); };
  draw([20, 8]);
  assert.ok(inserted > 0, 'panning mounts scenery from entering wings');
  assert.equal(movedRetained, 0, 'panning does not reparent any retained props');
  const after = [...depth.children];
  assert.deepEqual(after.filter((node) => original.has(node)), before.filter((node) => node.parentNode === depth),
    'retained props stay in their original depth order');
  depth.insertBefore = beforeInsert;
  depth.append = append;

  // Select east along the gate line: the view follows, far wings leave the document, new ones arrive.
  let most = tiles;
  for (let x = 12; x <= 150; x++) {
    draw([x, 8]);
    if (x % 23 === 0) most = Math.max(most, root.querySelectorAll('[data-world-tile]').length);
  }
  assert.match(stage().getAttribute('transform'), /^translate\(-\d+,-\d+\)$/);
  assert.ok(root.querySelector('[data-world-tile="150:8"]'), 'the wing under the cursor is drawn');
  assert.equal(root.querySelector('[data-world-tile="15:8"]'), null, 'the hub was dropped once out of view');
  assert.equal(signs().includes('PASSAGE HUB'), false);
  assert.ok(most < tiles * 4, 'the document stays bounded: ' + most + ' deck tiles at most, ' + tiles + ' at home');
  assert.equal(root.querySelectorAll('[data-tile]').length, 144);
  assert.equal(root.querySelectorAll('#cursor').length, 1);

  // Coming home restores exactly what was there before.
  draw(ROOMS.atrium.at);
  assert.equal(stage().hasAttribute('transform'), false);
  assert.deepEqual(signs(), atHome);
  assert.equal(root.querySelectorAll('[data-world-tile]').length, tiles);
});

test('a wing nook shows its furnishing only once the app knows it, and a new world redraws every wing',(t)=>{
  const { window } = parseHTML('<html><body><svg id="map"></svg></body></html>');
  useDocument(t,window.document);
  const root = document.getElementById('map');
  const world = stationWorld('after-hours', 'local'), nooks = new Map();
  const draw = (open) => drawMap(root, tileOf(1, 0, 0, 3), 'passage', {}, () => {}, undefined, undefined, open);
  draw({ world, nooks });
  const miniFloor = () => root.querySelector('[data-layer="minimap"] g');
  const firstMap = miniFloor();
  assert.ok([...firstMap.querySelectorAll('path')].some((p)=>p.getAttribute('d').split('M').length>2));
  assert.equal(firstMap.querySelectorAll('rect').length,0);
  assert.ok(root.querySelector('[data-nook="1:0"]'), 'every furnished wing marks its nook');
  assert.equal(root.querySelector('[data-nook="0:0"]'), null, 'the hub has none');
  assert.equal(root.querySelectorAll('[data-wing-nook]').length, 0);
  nooks.set('1:0', 'lamp'); nooks.set('0:0', 'sofa'); nooks.set('2:0', 'empty'); nooks.set('0:1', 'nonsense');
  draw({ world, nooks });
  const shown = [...root.querySelectorAll('[data-wing-nook]')];
  assert.deepEqual(shown.map((g) => [g.getAttribute('data-wing'), g.getAttribute('data-wing-nook')]), [['1:0', 'lamp']]);
  assert.ok(shown[0].querySelector('path'));
  assert.match(shown[0].getAttribute('class'), /\bprop\b/, 'furnishings are scenery and never take a click');
  nooks.set('1:0', 'plant');
  draw({ world, nooks });
  assert.deepEqual([...root.querySelectorAll('[data-wing-nook]')].map((g) => g.getAttribute('data-wing-nook')), ['plant']);
  // Another seed is another station: its wings replace these, and nothing known carries over.
  const before = [...root.querySelectorAll('.wing-tile')].map((t) => t.getAttribute('data-world-tile') + t.getAttribute('class')).join();
  draw({ world: stationWorld('another-seed', 'local'), nooks: new Map() });
  assert.notEqual(miniFloor(),firstMap,'a new world refreshes the same minimap window');
  const after = [...root.querySelectorAll('.wing-tile')].map((t) => t.getAttribute('data-world-tile') + t.getAttribute('class')).join();
  assert.notEqual(after, before);
  assert.equal(root.querySelectorAll('[data-wing-nook]').length, 0);
  assert.equal(root.querySelectorAll('[data-tile]').length, 144);
});

test('no test in this file leaves its document behind',()=>assert.equal(Object.hasOwn(globalThis,'document'),false));

test('the After Closing directory art remains static, inert and pixel aligned',(t)=>{
  const {window}=parseHTML('<html><body><svg id="map"></svg></body></html>');
  useDocument(t,window.document);
  const root=window.document.getElementById('map'), calls=[];
  const draw=at=>drawMap(root,at,'atrium',{},(...args)=>calls.push(args));
  draw(ROOMS.atrium.at);
  const kiosk=root.querySelector('[data-scenery="directory-kiosk"]');
  assert.ok(kiosk);
  assert.equal(kiosk.getAttribute('pointer-events'),'none');
  assert.equal(kiosk.getAttribute('aria-hidden'),'true');
  assert.equal(kiosk.querySelector('.kiosk-sign').textContent,'i');
  const glint=kiosk.querySelector('[data-scenery="floor-glint"]');
  assert.equal(glint.querySelectorAll('rect').length,4);
  const ink=kiosk.querySelectorAll('rect[shape-rendering="crispEdges"]');
  assert.ok(ink.length>20);
  for(const rect of ink)for(const attr of ['x','y','width','height'])
    assert.equal(Number(rect.getAttribute(attr))%2,0,`${attr}: ${rect.getAttribute(attr)}`);
  const before=[...root.querySelectorAll('[data-tile]')].map(n=>[n.getAttribute('data-tile'),n.getAttribute('class')]);
  kiosk.dispatchEvent(new window.Event('click'));
  assert.deepEqual(calls,[]);
  const next=[6,8];
  assert.ok(accessible(...next));
  root.querySelector('[data-tile="6:8"]').dispatchEvent(new window.Event('click'));
  assert.deepEqual(calls,[[next,undefined]]);
  draw(next);
  assert.equal(root.querySelector('[data-scenery="directory-kiosk"]'),kiosk,'static scene is retained while walking');
  assert.deepEqual([...root.querySelectorAll('[data-tile]')].map(n=>[n.getAttribute('data-tile'),n.getAttribute('class')]),before);
});
