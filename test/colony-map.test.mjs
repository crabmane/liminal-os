import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals, useDocument } from './dom.mjs';
import shift from '../src/core/shift.js';

import { ROOMS } from '../src/ui/map.mjs';
import { DISTRICTS, ROUTES, RAIL_LINES, BRIDGES, GATES, BOUNDS, LAYERS, HIDDEN_DOORS, links, reach, routesFrom, district, districtOf, neighbour,
  drawColony, viewColony, SERVICES, servicesAt, isInterchange, planRide, rideCard, moveTrain } from '../src/ui/colony-map.mjs';

const { Mall } = shift;
// Windows checkouts may hand text files over with CRLF line ends; the tests read them as LF.
const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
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
  const opened = new Set(DISTRICTS.flatMap((d) => [...(d.tool ? [d.tool[1]] : []), ...d.more.map((m) => m[1]), ...(routesFrom(d.id).gate ? [routesFrom(d.id).gate.panel] : [])]));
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

test('four system layers; a service line under every walkway; a hidden door only where a real room is behind it', (t) => {
  assert.deepEqual(LAYERS.map((l) => l.n + ' ' + l.id), ['L1 concourse', 'L2 transit', 'L3 service', 'L4 hidden']);
  for (const l of LAYERS) assert.ok(l.name && l.note.length > 20, l.n + ' says what it shows');
  assert.match(LAYERS[2].note, /Scenery only/, 'the service deck is never passed off as a real limit');
  // Each hidden door leads to something its district already opens.
  assert.deepEqual(HIDDEN_DOORS.map((h) => h.id + '>' + h.in), ['dream>dreamscape', 'sandbox>backrooms']);
  for (const h of HIDDEN_DOORS) {
    const d = district(h.in), opens = [...(d.tool ? [d.tool[0]] : []), ...d.more.map((m) => m[0]), ...d.enter.map((e) => e[0])];
    assert.ok(opens.some((name) => h.note.includes(name)), h.name + ' names a room that exists: ' + opens.join(', '));
    assert.ok(h.at[0] > BOUNDS.x0 && h.at[0] < BOUNDS.x1 && h.at[1] > BOUNDS.y0 && h.at[1] < BOUNDS.y1, h.name + ' is inside the map');
  }
  const { document } = parseHTML('<html><body><svg id="m" viewBox="0 0 720 460"></svg></body></html>');
  useDocument(t, document);
  const root = document.getElementById('m');
  drawColony(root, { selected: 'nexus', status: {}, crew: [] });
  const layer = root.querySelector('[data-layer="colony"]');
  const conduits = [...layer.querySelectorAll('[data-system-layer="service"] [data-conduit]')].map((c) => c.getAttribute('data-conduit'));
  assert.deepEqual(conduits.sort(), BRIDGES.map(([a, b]) => a + ':' + b).sort());
  const doors = [...layer.querySelectorAll('[data-system-layer="hidden"] [data-hidden-door]')];
  assert.deepEqual(doors.map((g) => g.getAttribute('data-hidden-door')), ['dream', 'sandbox']);
  assert.match(doors[0].querySelector('title').textContent, /Dream door.*Layout Studio/s);
  // A door takes the pointer (the layer around it does not) and a click selects its district.
  const picked = [];
  drawColony(root, { selected: 'nexus', status: {}, crew: [], onDistrict: (id) => picked.push(id) });
  for (const door of doors) door.dispatchEvent(new document.defaultView.Event('click', { bubbles: true }));
  assert.deepEqual(picked, ['dreamscape', 'backrooms']);
  assert.deepEqual(doors.map((g) => g.getAttribute('pointer-events')), ['all', 'all']);
  // Every switchable part of the drawing belongs to exactly one of the four layers; the gates are not switchable.
  const kinds = new Set([...layer.querySelectorAll('[data-system-layer]')].map((g) => g.getAttribute('data-system-layer')));
  assert.deepEqual([...kinds].sort(), ['concourse', 'expansion', 'hidden', 'service', 'transit']);
  // One group per layer, and the transit layer also holds the car that rides its lines.
  for (const l of LAYERS) assert.deepEqual([...layer.querySelectorAll('[data-system-layer="' + l.id + '"]')].map((g) => g.getAttribute('data-colony')),
    l.id === 'transit' ? ['transit', 'train'] : [l.id === 'concourse' ? 'bridges' : l.id], l.id);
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
// Boots the real app against a fresh world in a linkedom window.
async function boot(t, tag) {
  keepGlobals(t, 'window', 'document');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-' + tag + '-'));
  const mall = new Mall(dir);
  t.after(() => { mall.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const { window } = parseHTML(read('../src/ui/index.html'));
  Object.assign(globalThis, { window, document: window.document });
  window.Element.prototype.focus = function () {};
  window.mall = { call: async (name, ...args) => mall[name](...args) };
  await import('../src/ui/app.mjs?' + tag);
  const $ = (id) => document.getElementById(id);
  const press = (key) => { const e = new window.Event('keydown', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'key', { value: key }); window.dispatchEvent(e); };
  return { window, $, press, map: $('mall-map'), panel: $('panel') };
}

test('the app opens on the colony map; districts open their tools and rooms; C and the arrow keys work', async (t) => {
  const { window, $, press, map, panel } = await boot(t, 'colony-map');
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
    assert.deepEqual(buttons(), [...(d.tool ? [d.tool[0]] : []), ...d.more.map((m) => m[0]), ...d.enter.map((e) => 'Enter ' + e[0]), ...(routesFrom(d.id).gate ? ['Enter ' + routesFrom(d.id).gate.name] : []), 'Board'],
      'its tools and rooms, then the one transit button');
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

  // The Media Studio stands in the Dreamscape too.
  strip('dreamscape').click();
  click('Media Studio');
  for (let i = 0; i < 400 && heading() !== 'Media Studio'; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(heading(), 'Media Studio');
  press('Escape');
  assert.equal(heading(), '10 The Dreamscape');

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

test('the Overview window shows the world, a legend, the gates and four layer switches; keys 1 to 4 switch a layer', async (t) => {
  const { $, press, map, panel } = await boot(t, 'colony-world');
  const host = $('colony-overview');
  const facts = () => [...host.querySelectorAll('.world-facts li')].map((li) => li.textContent);
  const sw = (id) => host.querySelector('[data-layer-switch="' + id + '"]');
  const shown = () => map.dataset.layers.split(' ').filter(Boolean);
  assert.deepEqual([...host.querySelectorAll('h3')].map((h) => h.textContent), ['World overview', 'System layers', 'Legend', 'Expansion zones']);
  assert.equal(facts()[0], '12 districts, all open');
  assert.equal(facts()[1], '22 walkways · 2 rail lines · 1 lift');
  assert.match(facts()[2], /^\d+ crew members?/);
  assert.equal(facts()[4], 'Selected: 01 The Nexus');
  // L3 starts off; the other three start on.
  assert.deepEqual([...host.querySelectorAll('[data-layer-switch]')].map((b) => b.textContent + '=' + b.getAttribute('aria-pressed')),
    ['L1 Public concourse=true', 'L2 Transit=true', 'L3 Service deck=false', 'L4 Hidden rooms=true']);
  assert.deepEqual(shown(), ['concourse', 'transit', 'hidden']);
  sw('transit').click();
  assert.deepEqual(shown(), ['concourse', 'hidden']);
  assert.equal(sw('transit').getAttribute('aria-pressed'), 'false');
  assert.equal(map.querySelectorAll('[data-system-layer="transit"] [data-rail]').length, 13, 'a switch hides the rails by style; it removes nothing');
  press('3');
  assert.deepEqual(shown(), ['concourse', 'service', 'hidden']);
  assert.equal(sw('service').getAttribute('aria-pressed'), 'true');
  press('2'); press('4'); press('4');
  assert.deepEqual(shown(), ['concourse', 'transit', 'service', 'hidden'], 'always listed in layer order');
  press('5');
  assert.deepEqual(shown(), ['concourse', 'transit', 'service', 'hidden'], 'there is no fifth layer');
  // The legend explains every mark, and says plainly what is scenery and what is not built.
  const legend = [...host.querySelectorAll('.world-legend li')];
  assert.equal(legend.length, 9);
  assert.equal(host.querySelectorAll('.world-legend svg[data-swatch]').length, 9);
  assert.match(host.querySelector('.world-legend').textContent, /Service deck \(L3\): scenery.*Expansion gate · generated wing/s);
  // The four gates: each selects the district it stands beside.
  assert.deepEqual([...host.querySelectorAll('[data-gate]')].map((b) => b.textContent),
    ['N gate · Skylight Galleries', 'E gate · Freight Annex', 'S gate · Lower Concourse', 'W gate · After Hours']);
  host.querySelector('[data-gate="W"]').click();
  assert.equal(panel.querySelector('h2').textContent, '09 Midnight District');
  assert.equal(facts()[4], 'Selected: 09 Midnight District');
  assert.match(host.textContent, /Each gate opens a generated wing\./);
  // Number keys belong to the colony map only.
  $('map-toggle').click();
  assert.equal(map.dataset.mode, 'local');
  press('3');
  assert.deepEqual(shown(), ['concourse', 'transit', 'service', 'hidden']);
  await new Promise((resolve) => setTimeout(resolve, 0));
});

// R3: the world design's directory and a transit ride.
test('each district carries its entry from the world design directory, word for word', () => {
  const doc = read('../docs/dream-colony/WORLD_DESIGN.md');
  const table = doc.slice(doc.indexOf('## Directory and building plan')).split('\n\n')[1];
  const rows = table.split('\n').slice(2).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  assert.equal(rows.length, 12);
  rows.forEach(([who, landmark, plan, bay], i) => {
    const d = DISTRICTS[i];
    assert.equal(who.slice(0, 2), d.n, 'row ' + (i + 1) + ' is district ' + d.n);
    assert.deepEqual([d.landmark, d.plan, d.bay], [landmark, plan, bay], d.name);
  });
});

test('transit: three services, four interchanges, and a ride between every two districts with the fewest stops', () => {
  assert.deepEqual(SERVICES.map((s) => s.id + ' ' + s.name + ' ' + s.kind + ' ' + s.stops.length + (s.loop ? ' loop' : '')),
    ['violet Violet Loop rail 9 loop', 'glass Glass Shuttle rail 5', 'lift South lift lift 2']);
  assert.deepEqual(SERVICES[0].stops, ROUTES.rail[0].slice(0, -1).map(byNumber), 'the loop lists each stop once');
  assert.deepEqual(ids.filter(isInterchange), ['nexus', 'engineering', 'archive', 'hypernet']);
  assert.deepEqual(servicesAt('archive').map((s) => s.id), ['violet', 'glass']);
  assert.deepEqual(servicesAt('nexus').map((s) => s.id), ['glass', 'lift']);
  const rail = [...links(ROUTES.rail), ...links(ROUTES.lift)];
  const joined = (a, b) => rail.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const changedAt = new Set(), used = new Set();
  for (const from of ids) for (const to of ids) {
    if (from === to) { assert.equal(planRide(from, to), null); continue; }
    const plan = planRide(from, to), card = rideCard(plan), where = from + ' to ' + to;
    assert.ok(plan, where);
    assert.equal(plan.path[0], from); assert.equal(plan.path[plan.path.length - 1], to);
    assert.equal(plan.stops, plan.path.length - 1); assert.equal(plan.changes, plan.legs.length - 1);
    assert.equal(plan.stops, reach(from, rail).get(to), where + ' takes the fewest stops');
    assert.deepEqual(plan.legs.flatMap((l, i) => (i ? l.stops.slice(1) : l.stops)), plan.path, where + ': the legs join end to end');
    for (const leg of plan.legs) {
      used.add(leg.service.id);
      for (let i = 0; i + 1 < leg.stops.length; i++) {
        assert.ok(joined(leg.stops[i], leg.stops[i + 1]), where + ': neighbours on the map');
        assert.ok(leg.service.stops.includes(leg.stops[i]) && leg.service.stops.includes(leg.stops[i + 1]), where + ': both on ' + leg.service.name);
      }
    }
    plan.legs.slice(0, -1).forEach((l) => changedAt.add(l.stops[l.stops.length - 1]));
    assert.equal(card.destination, 'Destination: ' + district(to).n + ' ' + district(to).name);
    assert.match(card.interchange, /^(Next interchange: \d\d [A-Z]|No interchange ahead: \d\d [A-Z])/, where);
    assert.equal(card.legs.length, plan.legs.length);
    if (plan.interchange) assert.ok(isInterchange(plan.interchange.id), where);
  }
  assert.deepEqual([...used].sort(), ['glass', 'lift', 'violet']);
  assert.deepEqual([...changedAt].sort(), ['archive', 'engineering', 'hypernet', 'nexus'], 'both transfers and both ends of the lift are used');
  assert.equal(planRide('nexus', 'nowhere'), null);
  assert.equal(rideCard(null), null);
});

test('the boarding card says where a ride ends and its next interchange, before boarding', () => {
  const card = (a, b) => rideCard(planRide(a, b));
  const up = planRide('hypernet', 'observatory');
  assert.deepEqual(up.legs.map((l) => l.service.id + ':' + l.stops.join('>')), ['lift:hypernet>nexus', 'glass:nexus>engineering>observatory']);
  assert.deepEqual({ ...up.interchange, to: up.interchange.to.id }, { id: 'nexus', where: 'change', to: 'glass', after: 0 });
  assert.deepEqual({ ...card('hypernet', 'observatory') }, {
    destination: 'Destination: 05 The Observatory',
    first: 'Board the South lift at 12 Hypernet Transit Hub.',
    legs: ['South lift from 12 Hypernet Transit Hub to 01 The Nexus (1 stop)', 'Glass Shuttle from 01 The Nexus to 05 The Observatory (2 stops, passing 03 Engineering District)'],
    interchange: 'Next interchange: 01 The Nexus, where you change to the Glass Shuttle.',
    total: '3 stops, 1 change.',
  });
  // The loop runs both ways: 08 to 04 goes west, three stops, and arrives at an interchange.
  assert.deepEqual(planRide('botanical', 'archive').path, ['botanical', 'residential', 'midnight', 'archive']);
  assert.equal(card('botanical', 'archive').interchange, 'Next interchange: 04 The Archive, your stop. You can change there for the Glass Shuttle.');
  assert.equal(card('botanical', 'archive').total, '3 stops, no changes.');
  assert.equal(card('nexus', 'backrooms').interchange, 'Next interchange: 04 The Archive, which this ride passes. You could change there for the Violet Loop.');
  assert.equal(card('hypernet', 'botanical').interchange, 'Next interchange: 04 The Archive, 3 stops after yours on the Violet Loop.');
  assert.equal(card('hypernet', 'mall').interchange, 'Next interchange: 03 Engineering District, 2 stops after yours on the Violet Loop.');
  assert.equal(card('engineering', 'observatory').interchange, 'No interchange ahead: 05 The Observatory is the end of the Glass Shuttle.');
  assert.equal(card('hypernet', 'nexus').interchange, 'Next interchange: 01 The Nexus, your stop. You can change there for the Glass Shuttle.');
});

test('the car is drawn on its line in the transit layer, with windows the colour of the district ahead', (t) => {
  const { document } = parseHTML('<html><body><svg id="m" viewBox="0 0 720 460"></svg></body></html>');
  useDocument(t, document);
  const root = document.getElementById('m');
  assert.equal(moveTrain(root, null), null, 'nothing to move before the colony is drawn');
  drawColony(root, {});
  const car = root.querySelector('[data-colony="train"]');
  assert.equal(car.getAttribute('data-system-layer'), 'transit');
  assert.equal(car.getAttribute('display'), 'none', 'no car until a ride starts');
  const at = () => car.getAttribute('transform').match(/translate\(([-\d.]+),([-\d.]+)\)/).slice(1).map(Number);
  const [violet, , lift] = SERVICES;
  const track = root.querySelector('[data-rail="violet"][data-link="botanical:hypernet"]');
  const end = (n) => [Number(track.getAttribute('x' + n)), Number(track.getAttribute('y' + n))];
  moveTrain(root, { service: violet, from: 'hypernet', to: 'botanical', p: 0 });
  assert.equal(car.getAttribute('display'), null);
  assert.deepEqual(at(), end(2), 'it starts on the rail at the station it leaves');
  assert.deepEqual([car.getAttribute('data-service'), car.getAttribute('data-from'), car.getAttribute('data-to'), car.getAttribute('data-ahead')], ['violet', 'hypernet', 'botanical', 'botanical']);
  const windows = () => [...car.querySelectorAll('[data-train-window]')].map((w) => w.getAttribute('fill'));
  assert.deepEqual(windows(), Array(3).fill(district('botanical').color));
  moveTrain(root, { service: violet, from: 'hypernet', to: 'botanical', p: 0.5 });
  const mid = at();
  assert.ok(Math.abs(mid[0] - (end(1)[0] + end(2)[0]) / 2) < 0.2 && Math.abs(mid[1] - (end(1)[1] + end(2)[1]) / 2) < 0.2, 'halfway along the same rail');
  moveTrain(root, { service: violet, from: 'hypernet', to: 'botanical', p: 7 });
  assert.deepEqual(at(), end(1), 'and stops at the next station, never past it');
  // The same rail ridden the other way, and the window colour changes with the district ahead.
  moveTrain(root, { service: violet, from: 'botanical', to: 'hypernet', p: 0 });
  assert.deepEqual(at(), end(1));
  assert.deepEqual(windows(), Array(3).fill(district('hypernet').color));
  // The lift is a smaller cabin on its own line.
  const shaft = root.querySelector('[data-lift="nexus:hypernet"]');
  moveTrain(root, { service: lift, from: 'hypernet', to: 'nexus', p: 1 });
  assert.deepEqual(at(), [Number(shaft.getAttribute('x1')), Number(shaft.getAttribute('y1'))]);
  assert.deepEqual(windows(), [district('nexus').color]);
  moveTrain(root, null);
  assert.equal(car.getAttribute('display'), 'none');
  assert.equal(car.getAttribute('data-service'), null);
});

test('a ride in the app: the card comes first, boarding draws the car and asks nothing of the bridge, and the selection arrives', async (t) => {
  const { window, $, press, map, panel } = await boot(t, 'colony-ride');
  const strip = (id) => $('district-strip').querySelector('[data-district="' + id + '"]');
  const click = (label) => { const b = [...panel.querySelectorAll('button')].find((x) => x.textContent === label); assert.ok(b, label); b.click(); };
  const heading = () => panel.querySelector('h2').textContent;
  const car = () => map.querySelector('[data-colony="train"]');
  const pickStop = (id) => {
    const pick = $('ride-to');
    for (const o of pick.querySelectorAll('option')) { if (o.getAttribute('value') === id) o.setAttribute('selected', ''); else o.removeAttribute('selected'); }
    pick.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  let focused = null;
  window.Element.prototype.focus = function () { focused = this.id || this.tagName; };
  const calls = [], real = window.mall.call;
  window.mall.call = (name, ...args) => { calls.push(name); return real(name, ...args); };

  // The district plan is shown as a plan, not as working features.
  strip('hypernet').click();
  assert.deepEqual([...panel.querySelectorAll('h3')].map((h) => h.textContent), ['District plan', 'Routes from here', 'Transit (L2)']);
  assert.deepEqual([...$('district-plan').querySelectorAll('dd')].map((x) => x.textContent),
    ['Southern station and violet train hall', 'Change lines, add platforms, inspect authorized workers and route jobs by capacity', 'Dispatch room for local and remote workers']);
  assert.match(panel.textContent, /From the world design: what this district is for\. Only the buttons above work today, and the rest of the plan is not built yet\./);

  // Every other district is a stop, open at once; the card is there before anyone boards.
  const stops = [...$('ride-to').querySelectorAll('option')];
  assert.deepEqual(stops.map((o) => o.getAttribute('value')), ids.filter((id) => id !== 'hypernet'));
  assert.equal(stops.find((o) => o.hasAttribute('selected')).textContent, '01 The Nexus');
  assert.equal(panel.querySelector('label[for="ride-to"]').textContent, 'Ride to');
  assert.match($('ride-card').textContent, /Destination: 01 The Nexus.*Next interchange: 01 The Nexus, your stop\./s);
  pickStop('observatory');
  assert.equal($('ride-card').querySelector('.ride-destination').textContent, 'Destination: 05 The Observatory');
  assert.equal($('ride-card').querySelector('.ride-interchange').textContent, 'Next interchange: 01 The Nexus, where you change to the Glass Shuttle.');
  assert.deepEqual([...$('ride-card').querySelectorAll('li')].map((li) => li.textContent),
    ['South lift from 12 Hypernet Transit Hub to 01 The Nexus (1 stop)', 'Glass Shuttle from 01 The Nexus to 05 The Observatory (2 stops, passing 03 Engineering District)']);
  assert.match($('ride-card').textContent, /3 stops, 1 change\./);
  assert.equal(car().getAttribute('display'), 'none');
  press('t');
  assert.equal(focused, 'ride-to', 'T goes to the ride picker');

  // Boarding: a car on the lift toward the Nexus, a status line, and not one call over the bridge.
  await new Promise((resolve) => setTimeout(resolve, 0));
  calls.length = 0;
  click('Board');
  assert.equal(car().getAttribute('display'), null);
  assert.deepEqual([car().getAttribute('data-service'), car().getAttribute('data-from'), car().getAttribute('data-to')], ['lift', 'hypernet', 'nexus']);
  assert.equal(car().querySelector('[data-train-window]').getAttribute('fill'), district('nexus').color);
  assert.equal($('notice').textContent, 'Boarded the South lift at 12 Hypernet Transit Hub for 05 The Observatory. No task waits for this ride.');
  assert.equal($('ride-status').textContent, 'Riding the South lift from 12 Hypernet Transit Hub to 01 The Nexus. Change there to the Glass Shuttle.');
  assert.equal($('ride-card').dataset.riding, 'true');
  assert.equal($('ride-to'), null, 'no second ride while one is under way');
  assert.equal(heading(), '12 Hypernet Transit Hub', 'the selection stays put until the ride arrives');
  assert.equal(focused, 'ride-arrive');
  focused = null; press('t');
  assert.equal(focused, 'ride-arrive', 'during a ride T goes to Arrive now');

  // Work goes on during a ride: a tool opens and closes and the ride is still there.
  click('Relay Tower');
  assert.match(heading(), /^Relay Tower/);
  assert.equal(car().getAttribute('display'), null);
  click('Back to colony map');
  assert.match($('ride-status').textContent, /^Riding the /);
  await new Promise((resolve) => setTimeout(resolve, 0));
  calls.length = 0;
  click('Arrive now');
  assert.equal(heading(), '05 The Observatory');
  assert.equal(strip('observatory').getAttribute('aria-current'), 'location');
  assert.equal(car().getAttribute('display'), 'none');
  assert.equal($('notice').textContent, 'Arrived at 05 The Observatory after 3 stops.');
  assert.deepEqual(calls, [], 'boarding, riding and arriving ask nothing of the bridge');
  assert.ok($('ride-to'), 'and the next ride can be picked');

  // Selecting another district mid-ride gets off; leaving the colony map ends a ride too.
  click('Board');
  assert.equal(car().getAttribute('data-service'), 'glass');
  strip('mall').click();
  assert.equal($('notice').textContent, 'You got off: the ride to 01 The Nexus was dropped.');
  assert.equal(car().getAttribute('display'), 'none');
  assert.equal(heading(), '02 Infinite Mall');
  click('Board');
  assert.equal(car().getAttribute('display'), null);
  press('c');
  assert.equal(map.dataset.mode, 'local');
  press('c');
  assert.equal(car().getAttribute('display'), 'none');
  assert.ok($('ride-to'));

  // Left alone, a ride arrives by itself. With less motion asked for, the car stands at each stop instead of sliding.
  document.documentElement.dataset.motion = 'reduce';
  strip('mall').click();
  pickStop('hypernet');
  assert.match($('ride-card').textContent, /Violet Loop from 02 Infinite Mall to 12 Hypernet Transit Hub \(1 stop\)/);
  click('Board');
  const track = map.querySelector('[data-rail="violet"][data-link="mall:hypernet"]');
  const stand = car().getAttribute('transform');
  assert.match(stand, new RegExp('^translate\\(' + track.getAttribute('x1') + ',' + track.getAttribute('y1') + '\\)'), 'standing at the Mall end of the rail');
  await new Promise((resolve) => setTimeout(resolve, 350));
  assert.equal(car().getAttribute('transform'), stand, 'it has not slid');
  await new Promise((resolve) => setTimeout(resolve, 600));
  assert.equal(heading(), '12 Hypernet Transit Hub');
  assert.equal($('notice').textContent, 'Arrived at 12 Hypernet Transit Hub after 1 stop.');
  assert.equal(car().getAttribute('display'), 'none');
  delete document.documentElement.dataset.motion;
  await new Promise((resolve) => setTimeout(resolve, 0));
});
