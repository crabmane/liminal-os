import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals, useDocument } from './dom.mjs';
import shift from '../src/core/shift.js';

import { ROOMS } from '../src/ui/map.mjs';
import { DISTRICTS, ROUTES, RAIL_LINES, BRIDGES, GATES, BOUNDS, links, reach, routesFrom, district, districtOf, neighbour,
  drawColony, viewColony } from '../src/ui/colony-map.mjs';

const { Mall } = shift;
const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const ids = DISTRICTS.map((d) => d.id);
const byNumber = (n) => DISTRICTS[n - 1].id;

test('twelve districts, numbered 01 to 12, each with something to open', () => {
  assert.deepEqual(DISTRICTS.map((d) => d.n), ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']);
  assert.equal(new Set(ids).size, 12);
  assert.equal(new Set(DISTRICTS.map((d) => d.name)).size, 12);
  for (const d of DISTRICTS) {
    assert.ok(d.tool || d.enter.length, d.name + ' opens a tool or a room');
    assert.ok(d.role.length > 20, d.name + ' says what it is for');
    assert.match(d.color, /^#[0-9a-f]{6}$/);
    assert.ok(d.at[0] > BOUNDS.x0 && d.at[0] < BOUNDS.x1 && d.at[1] > BOUNDS.y0 && d.at[1] < BOUNDS.y1, d.name + ' is inside the map');
  }
  assert.equal(district('nexus').n, '01');
  assert.equal(district('nowhere'), null);
});

// Keeping every feature: each panel the console can open and each room of the floor belongs to a district.
test('every existing tool panel and every room is reached from a district', () => {
  const captions = read('../src/ui/app.mjs').match(/const captions=\{([^}]*)\}/)[1];
  const panels = [...captions.matchAll(/(\w+):'/g)].map((m) => m[1]);
  assert.ok(panels.length >= 17, 'the panel list was read from the app');
  const opened = new Set(DISTRICTS.flatMap((d) => [...(d.tool ? [d.tool[1]] : []), ...d.more.map((m) => m[1])]));
  assert.deepEqual(panels.filter((p) => !opened.has(p)), [], 'no panel is left without a district');
  assert.deepEqual([...opened].filter((p) => !panels.includes(p)), [], 'no district opens a panel that does not exist');
  const entered = new Set(DISTRICTS.flatMap((d) => d.enter.map((e) => e[1])));
  assert.deepEqual(Object.keys(ROOMS).filter((r) => !entered.has(r)), [], 'no room is left without a district');
  assert.deepEqual([...entered].filter((r) => r !== 'hood' && !ROOMS[r]), [], 'every place a district enters exists');
});

test('the routes are the ones in the world design document', () => {
  const doc = JSON.parse(read('../docs/dream-colony/WORLD_DESIGN.md').match(/~~~json\s*(\{[\s\S]*?\})\s*~~~/)[1]);
  assert.deepEqual(JSON.parse(JSON.stringify(ROUTES.walk)), doc.walk);
  assert.deepEqual(JSON.parse(JSON.stringify(ROUTES.rail)), doc.rail);
  assert.deepEqual(JSON.parse(JSON.stringify(ROUTES.lift)), doc.lift);
  assert.deepEqual({ ...ROUTES.gates }, doc.gates);
  assert.equal(BRIDGES.length, 22);
  assert.deepEqual(RAIL_LINES.map((l) => l.name), ['Violet Loop', 'Glass Shuttle']);
  assert.deepEqual(GATES.map((g) => g.side + ' ' + district(g.from).n + ' ' + g.name),
    ['N 10 Skylight Galleries', 'E 06 Freight Annex', 'S 12 Lower Concourse', 'W 09 After Hours']);
});

// The route checks from the design document's handoff, on the graph the map draws.
test('on foot: all twelve with any one link closed, the Nexus two links from everywhere, and a way round it', () => {
  for (const from of ids) assert.equal(reach(from).size, 12, 'all twelve from ' + from);
  for (const shut of BRIDGES) for (const from of ['nexus', 'hypernet', 'backrooms', 'observatory']) {
    assert.equal(reach(from, BRIDGES, shut).size, 12, 'all twelve from ' + from + ' with ' + shut.join(' to ') + ' closed');
  }
  const near = reach('nexus');
  for (const id of ids) assert.ok(near.get(id) <= 2, id + ' is within two walking links of the Nexus');
  assert.deepEqual(ids.filter((id) => near.get(id) === 2), ['observatory', 'backrooms'].sort((a, b) => ids.indexOf(a) - ids.indexOf(b)));
  const round = reach('hypernet', BRIDGES.filter(([a, b]) => a !== 'nexus' && b !== 'nexus'));
  assert.deepEqual(ids.filter((id) => !round.has(id)), ['nexus'], 'a pedestrian trip reaches every other district without the Nexus');
});

test('by rail: both lines together stop at every district, they meet twice, and the lift joins 12 to 01', () => {
  const stops = ROUTES.rail.map((line) => new Set(line.map(byNumber)));
  assert.deepEqual(ids.filter((id) => !stops.some((s) => s.has(id))), []);
  assert.deepEqual([...stops[0]].filter((id) => stops[1].has(id)).sort(), ['archive', 'engineering'], 'the two transfer stations');
  const rail = [...links(ROUTES.rail), ...links(ROUTES.lift)];
  assert.equal(reach('hypernet', rail).size, 12, 'every district by rail and lift from the station');
  assert.deepEqual(links(ROUTES.lift), [['nexus', 'hypernet']]);
  const hub = routesFrom('hypernet');
  assert.deepEqual(hub.walk.sort(), ['botanical', 'mall', 'nexus']);
  assert.deepEqual(hub.rail.map((r) => r.line.id + ':' + [...r.stops].sort().join(',')), ['violet:botanical,mall']);
  assert.deepEqual(hub.lift, ['nexus']);
  assert.equal(hub.gate.name, 'Lower Concourse');
  assert.deepEqual(routesFrom('nexus').rail.map((r) => r.line.id), ['glass']);
  assert.equal(routesFrom('nexus').gate, null);
  assert.equal(routesFrom('nexus').walk.length, 9, 'nine spokes leave the Nexus');
});

test('crew are placed by recorded state only, and arrow keys step to the district in that direction', () => {
  assert.equal(districtOf({ id: 'a', status: 'idle', role: 'Builder' }), 'residential');
  assert.equal(districtOf({ id: 'a', role: 'Builder' }), 'residential', 'no recorded status is not work');
  assert.equal(districtOf({ id: 'a', status: 'active', role: 'Builder' }), 'engineering');
  assert.equal(districtOf({ id: 'a', status: 'active', role: 'Reviewer' }), 'midnight');
  assert.equal(districtOf({ id: 'a', status: 'active', role: 'Researcher' }), 'archive');
  assert.equal(districtOf({ id: 'a', status: 'active', agent: true, profession: 'Oracle' }), 'observatory');
  assert.equal(districtOf({ id: 'a', status: 'review', agent: true, profession: 'Engineer' }), 'nexus', 'waiting for an approval');
  assert.equal(districtOf({ id: 'a', status: 'active', role: 'Unknown' }), 'nexus');
  assert.equal(neighbour('nexus', 0, -1), 'dreamscape');
  assert.equal(neighbour('nexus', 0, 1), 'hypernet');
  assert.equal(neighbour('hypernet', 0, -1), 'nexus');
  assert.equal(neighbour('dreamscape', 0, -1), 'dreamscape', 'nothing further north: the selection stays');
  for (const id of ids) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const to = district(neighbour(id, dx, dy)), from = district(id);
    if (to !== from) assert.ok((to.at[0] - from.at[0]) * dx + (to.at[1] - from.at[1]) * dy > 0, id + ' moves the way the key points');
  }
  // Every district can be reached with the arrow keys alone.
  const seen = new Set(['nexus']), queue = ['nexus'];
  while (queue.length) { const at = queue.shift(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = neighbour(at, dx, dy); if (!seen.has(n)) { seen.add(n); queue.push(n); } } }
  assert.equal(seen.size, 12);
});

test('the colony layer draws districts, routes, labels and crew, and reports clicks', (t) => {
  const { document } = parseHTML('<html><body><svg id="m" viewBox="0 0 720 460"></svg></body></html>');
  useDocument(t, document);
  const root = document.getElementById('m'), picked = [];
  const crew = [
    { id: 'ada', label: 'Ada', role: 'Builder', status: 'active' },
    { id: 'bo', label: 'Bo', role: 'Reviewer', status: 'idle' },
    ...Array.from({ length: 8 }, (_, i) => ({ id: 'n' + i, label: 'N' + i, role: 'Builder', status: 'idle' })),
  ];
  const state = { selected: 'archive', status: { nexus: { short: '2 waiting for you', alert: true }, archive: { short: '3 memories' } }, crew,
    picked: 'ada', onDistrict: (id) => picked.push(id), onCrew: (id) => picked.push('crew:' + id) };
  drawColony(root, state);
  const layer = root.querySelector('[data-layer="colony"]');
  assert.ok(layer);
  assert.deepEqual([...layer.querySelectorAll('[data-district]')].map((g) => g.getAttribute('data-district')).sort(), [...ids].sort());
  assert.equal(layer.querySelectorAll('[data-district-label]').length, 12);
  assert.equal(layer.querySelectorAll('[data-system-layer="concourse"] [data-bridge]').length, 22);
  assert.equal(layer.querySelectorAll('[data-system-layer="transit"] [data-rail="violet"]').length, 9);
  assert.equal(layer.querySelectorAll('[data-system-layer="transit"] [data-rail="glass"]').length, 4);
  assert.equal(layer.querySelectorAll('[data-system-layer="transit"] [data-lift]').length, 1);
  assert.equal(layer.querySelectorAll('[data-system-layer="expansion"] [data-gate]').length, 4);
  assert.equal(layer.querySelectorAll('[data-gate-label]').length, 4);
  // Selection, status and the alert mark.
  assert.ok(layer.querySelector('[data-district="archive"]').classList.contains('selected'));
  assert.equal(layer.querySelectorAll('.district.selected').length, 1);
  const label = (id) => layer.querySelector('[data-district-label="' + id + '"]');
  assert.ok(label('archive').classList.contains('current'));
  assert.ok(label('nexus').classList.contains('alert'));
  assert.equal(label('nexus').querySelector('.chip-status').textContent, '2 WAITING FOR YOU');
  assert.equal(label('archive').querySelector('.chip-status').textContent, '3 MEMORIES');
  assert.equal(label('mall').querySelector('.chip-num').textContent, '02');
  assert.match(label('mall').querySelector('.chip-name').textContent, /infinite mall/i);
  // Crew: Ada at work in Engineering, nine at home (six drawn, the rest counted).
  const pawns = [...layer.querySelectorAll('[data-colony-crew]')];
  assert.equal(pawns.length, 7);
  assert.equal(layer.querySelector('[data-colony-crew="ada"]').getAttribute('data-in'), 'engineering');
  assert.ok(layer.querySelector('[data-colony-crew="ada"]').classList.contains('picked'));
  assert.equal(pawns.filter((p) => p.getAttribute('data-in') === 'residential').length, 6);
  assert.equal(layer.querySelector('[data-colony-more="residential"]').textContent, '+3');
  // Clicks.
  layer.querySelector('[data-district="mall"]').dispatchEvent(new document.defaultView.Event('click', { bubbles: true }));
  label('hypernet').dispatchEvent(new document.defaultView.Event('click', { bubbles: true }));
  layer.querySelector('[data-colony-crew="ada"]').dispatchEvent(new document.defaultView.Event('click', { bubbles: true }));
  assert.deepEqual(picked, ['mall', 'hypernet', 'crew:ada']);
  // A second draw reuses the scene and moves the selection.
  drawColony(root, { ...state, selected: 'mall', status: {} });
  assert.equal(root.querySelectorAll('[data-layer="colony"]').length, 1);
  assert.ok(layer.querySelector('[data-district="mall"]').classList.contains('selected'));
  assert.equal(label('nexus').classList.contains('alert'), false);
});

test('the colony camera fits the whole colony, pans within bounds and zooms within limits', (t) => {
  const { document } = parseHTML('<html><body><svg id="m" viewBox="0 0 720 460"></svg></body></html>');
  useDocument(t, document);
  const root = document.getElementById('m');
  assert.equal(viewColony(root, { x: 0, y: 0, zoom: 1 }), null, 'nothing to move before the colony is drawn');
  drawColony(root, {});
  const stage = root.querySelector('[data-colony="stage"]');
  const fit = viewColony(root, { x: 0, y: 0, zoom: 1 });
  assert.deepEqual([fit.x, fit.y, fit.zoom, fit.cx, fit.cy], [0, 0, 1, 360, 230]);
  assert.ok(fit.k * (BOUNDS.x1 - BOUNDS.x0) <= 720.001 && fit.k * (BOUNDS.y1 - BOUNDS.y0) <= 460.001, 'the whole colony fits the picture');
  assert.match(stage.getAttribute('transform'), /^translate\(360,230\) scale\(/);
  const narrow = viewColony(root, { x: 0, y: 0, zoom: 1 }, { x0: 0, x1: 400, y0: 40, y1: 400 });
  assert.ok(narrow.k < fit.k, 'a smaller open area draws the colony smaller');
  assert.deepEqual([narrow.cx, narrow.cy], [200, 220]);
  const far = viewColony(root, { x: 99999, y: -99999, zoom: 2 });
  assert.ok(far.x < 99999 && far.y > -99999 && Number.isFinite(far.x), 'a pan stops at the edge of the colony');
  assert.equal(viewColony(root, { x: 0, y: 0, zoom: 99 }).zoom, 3.2);
  assert.equal(viewColony(root, { x: 0, y: 0, zoom: 0.01 }).zoom, 0.7);
  // Labels keep a readable size when the camera zooms.
  const scaleOf = () => Number(root.querySelector('[data-district-label="nexus"]').getAttribute('transform').match(/scale\(([\d.]+)\)/)[1]);
  viewColony(root, { x: 0, y: 0, zoom: 1 }); const atOne = scaleOf();
  viewColony(root, { x: 0, y: 0, zoom: 3 }); const atThree = scaleOf();
  assert.ok(atThree < atOne, 'chips shrink in map units as the map grows');
});

// The app itself: it opens on the colony map, and every way in still leads to the same tools and rooms.
test('the app opens on the colony map; districts open their tools and rooms; C and the arrow keys work', async (t) => {
  keepGlobals(t, 'window', 'document');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-colony-map-'));
  const mall = new Mall(dir);
  t.after(() => { mall.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const { window } = parseHTML(read('../src/ui/index.html'));
  Object.assign(globalThis, { window, document: window.document });
  window.Element.prototype.focus = function () {};
  window.mall = { call: async (name, ...args) => mall[name](...args) };
  await import('../src/ui/app.mjs?colony-map');
  const $ = (id) => document.getElementById(id);
  const map = $('mall-map'), panel = $('panel');
  const press = (key) => { const e = new window.Event('keydown', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'key', { value: key }); window.dispatchEvent(e); };
  const buttons = () => [...panel.querySelectorAll('button')].map((b) => b.textContent);
  const click = (label) => { const b = [...panel.querySelectorAll('button')].find((x) => x.textContent === label); assert.ok(b, label); b.click(); };
  const heading = () => panel.querySelector('h2').textContent;
  const strip = (id) => $('district-strip').querySelector('[data-district="' + id + '"]');

  assert.equal(map.dataset.mode, 'colony');
  assert.equal(document.body.dataset.map, 'colony');
  assert.equal($('floor-context').textContent, 'DREAM COLONY / 01 THE NEXUS');
  assert.equal($('map-toggle').textContent, 'Local view');
  assert.equal(map.querySelectorAll('[data-layer="colony"] [data-district]').length, 12);
  assert.equal(map.querySelectorAll('.tile').length, 144, 'the local floor is still drawn underneath');
  assert.deepEqual([...$('district-strip').querySelectorAll('button')].map((b) => b.textContent),
    ['01 The Nexus', '02 Infinite Mall', '03 Engineering', '04 Archive', '05 Observatory', '06 Industrial', '07 Residential', '08 Botanical', '09 Midnight', '10 Dreamscape', '11 Backrooms', '12 Hypernet Hub']);
  assert.match(strip('archive').title, /^04 The Archive: /, 'the full name and what the district is for are in the tooltip');
  assert.equal(strip('nexus').getAttribute('aria-current'), 'location');
  assert.equal(heading(), '01 The Nexus');

  // Each district's console offers exactly its tools and rooms, and says where its routes go.
  for (const d of DISTRICTS) {
    strip(d.id).click();
    assert.equal(heading(), d.n + ' ' + d.name);
    assert.equal(strip(d.id).getAttribute('aria-current'), 'location');
    assert.equal($('district-strip').querySelectorAll('[aria-current]').length, 1);
    assert.ok(map.querySelector('[data-district="' + d.id + '"]').classList.contains('selected'));
    assert.deepEqual(buttons(), [...(d.tool ? [d.tool[0]] : []), ...d.more.map((m) => m[0]), ...d.enter.map((e) => 'Enter ' + e[0])]);
    assert.match(panel.querySelector('.routes').textContent, /On foot: \d\d /);
  }
  strip('hypernet').click();
  assert.match(panel.querySelector('.routes').textContent, /Violet Loop: .*South lift: 01 The Nexus.*S gate: Lower Concourse/s);
  assert.match(panel.textContent, /No crew are drawn here right now\./);

  // A tool opens over the colony map and closes back to it.
  strip('dreamscape').click();
  click('Layout Studio');
  assert.equal(heading(), 'Layout Studio');
  assert.equal(map.dataset.mode, 'colony', 'opening a tool does not leave the colony map');
  assert.deepEqual(buttons().slice(0, 1), ['Back to colony map']);
  map.querySelector('[data-district="archive"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(heading(), 'Layout Studio', 'selecting a district on the map keeps the open tool');
  assert.equal($('floor-context').textContent, 'DREAM COLONY / 04 THE ARCHIVE');
  press('Escape');
  assert.equal(heading(), '04 The Archive', 'Escape closes the tool onto the selected district');

  // Arrow keys move between districts; E goes in.
  strip('nexus').click();
  press('ArrowDown');
  assert.equal(heading(), '12 Hypernet Transit Hub');
  press('ArrowUp'); press('ArrowUp');
  assert.equal(heading(), '10 The Dreamscape');
  press('e');
  assert.equal(heading(), 'Layout Studio', 'E on a district with no room opens its tool');
  click('Back to colony map');
  strip('mall').click();
  press('e');
  assert.equal(map.dataset.mode, 'local', 'E on a district with a room goes inside');
  assert.equal($('floor-context').textContent, 'PIXEL EDITION / ATRIUM');
  assert.equal(heading(), ROOMS.shop.label);
  assert.equal($('map-toggle').textContent, 'Colony map');

  // C goes back out, to the district of the room you were in; the toggle button does the same.
  press('c');
  assert.equal(map.dataset.mode, 'colony');
  assert.equal(heading(), '02 Infinite Mall');
  click('Enter Customer Service');
  assert.equal(heading(), ROOMS.outbox.label);
  $('map-toggle').click();
  assert.equal(map.dataset.mode, 'colony');
  $('map-toggle').click();
  assert.equal(map.dataset.mode, 'local');
  assert.equal(heading(), ROOMS.outbox.label, 'the local floor is where it was left');

  // The Crew Neighborhood has no room of its own: the Residential District puts the cursor at its door.
  press('c');
  strip('residential').click();
  click('Enter Crew Neighborhood');
  assert.equal(map.dataset.mode, 'local');
  assert.ok(map.querySelector('#cursor'));
  assert.match(panel.textContent, /Crew Neighborhood · tile/);
  await new Promise((resolve) => setTimeout(resolve, 0));   // let the wing console finish its read before the document goes away
});
