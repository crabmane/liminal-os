// M4: districts, building footprints in the walking rules, buildings on the map and the
// construction box in the Passage Gate console.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { ROOMS, accessible, drawMap, stationWorld } from '../src/ui/map.mjs';
import { createChunk, DISTRICTS, HIDDEN, SIZE } from '../src/ui/expedition.mjs';
import { openWorld, tileOf, inFootprint, FOOTPRINT } from '../src/ui/world.mjs';
import { constructionBox } from '../src/ui/construction.mjs';
import { useDocument } from './dom.mjs';

test('every wing gets a district from its seed; hidden zones only far from the hub', () => {
  const seen = new Set();
  for (let x = -12; x <= 12; x++) for (let y = 1; y <= 12; y++) {
    const a = createChunk('after-hours', x, y, 'local'), b = createChunk('after-hours', x, y, 'local');
    assert.equal(a.district, b.district);
    assert.deepEqual(a.grid, b.grid);
    if (a.district === 'hidden') assert.ok(Math.max(Math.abs(x), Math.abs(y)) >= 5, x + ',' + y);
    else assert.ok(DISTRICTS.some((d) => d.id === a.district));
    seen.add(a.district);
  }
  assert.equal(seen.size, DISTRICTS.length + 1, 'all ten districts and a hidden zone turn up');
  assert.equal(HIDDEN.name, 'Hidden Zone');
  for (let x = 0; x < 5; x++) for (let y = 1; y < 5; y++) assert.notEqual(createChunk('after-hours', x, y, 'local').district, 'hidden');
});

test('a building blocks its plot but never cuts the wing off', () => {
  const built = new Set(['1:0']);
  const world = openWorld({ seed: 'after-hours', worldId: 'local', atrium: accessible, building: (cx, cy) => built.has(cx + ':' + cy) });
  const plain = stationWorld('after-hours', 'local');
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const tile = tileOf(1, 0, x, y);
    assert.equal(world.walkable(...tile), inFootprint(x, y) ? false : plain.walkable(...tile), x + ',' + y);
  }
  // Gate to gate and to the nook, through the crossing.
  assert.ok(world.path(tileOf(1, 0, 0, 3), tileOf(1, 0, 6, 3)).length);
  assert.ok(world.path(tileOf(1, 0, 3, 6), tileOf(1, 0, 3, 2)).length);
  assert.ok(world.path(tileOf(0, 0, 3, 3), tileOf(2, 0, 3, 3)).length, 'the station still joins up across the built wing');
  assert.deepEqual(FOOTPRINT, [4, 4, 2]);
});

test('buildings stand on the map, hide their plot scenery and open on click or Enter', (t) => {
  const { window } = parseHTML('<html><body><svg id="map"></svg></body></html>');
  useDocument(t, window.document);
  const root = document.getElementById('map');
  const built = new Map(), opened = [];
  const world = stationWorld('after-hours', 'local', (cx, cy) => built.has(cx + ':' + cy));
  const draw = () => drawMap(root, tileOf(1, 0, 0, 3), 'passage', {}, () => {}, undefined, undefined,
    { world, nooks: new Map(), buildings: built, onBuilding: (cx, cy) => opened.push([cx, cy]) });
  draw();
  assert.equal(root.querySelectorAll('[data-building]').length, 0);
  const hiddenBefore = root.querySelectorAll('[display="none"]').length;
  built.set('1:0', { kind: 'server_room', label: 'Server Room' });
  built.set('0:0', { kind: 'commons', label: 'Colony Commons' }); // the hub never shows one
  built.set('2:0', { kind: 'casino', label: 'Nope' });           // unknown kinds are not drawn
  draw();
  const shown = [...root.querySelectorAll('[data-building]')];
  assert.deepEqual(shown.map((g) => [g.getAttribute('data-wing'), g.getAttribute('data-building')]), [['1:0', 'server_room']]);
  assert.match(shown[0].textContent, /SERVER ROOM/);
  assert.equal(shown[0].getAttribute('role'), 'button');
  assert.ok(root.querySelectorAll('[display="none"]').length >= hiddenBefore, 'scenery on the plot is hidden, not drawn through');
  shown[0].dispatchEvent(new window.Event('click'));
  const key = new window.Event('keydown'); key.key = 'Enter'; shown[0].dispatchEvent(key);
  assert.deepEqual(opened, [[1, 0], [1, 0]]);
  built.set('1:0', { kind: 'approval_desk', label: 'Approval Desk', status: '2 waiting', alert: true });
  draw();
  assert.match(root.querySelector('[data-building]').getAttribute('aria-label'), /Approval Desk · 2 waiting/);
  built.set('1:0', { kind: 'hr_department', label: 'HR Department', status: '2 sub-agents on staff' });
  draw();
  const hr = root.querySelector('[data-building="hr_department"]');
  assert.match(hr.getAttribute('aria-label'), /HR Department · 2 sub-agents on staff/);
  assert.match(hr.textContent, /HR DEPARTMENT/);
  hr.dispatchEvent(new window.Event('click'));
  assert.deepEqual(opened, [[1, 0], [1, 0], [1, 0]]);
  built.clear();
  draw();
  assert.equal(root.querySelectorAll('[data-building]').length, 0);
  assert.equal(root.querySelectorAll('[display="none"]').length, hiddenBefore, 'demolished: the seed scenery comes back');
});

test('the construction box builds, opens and demolishes in the wing the walker stands in', async (t) => {
  const { document } = parseHTML('<html><body></body></html>');
  useDocument(t, document);
  const node = (tag, label, attrs = {}) => { const n = document.createElement(tag); if (label != null) n.textContent = label; for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const group = (tag, ...args) => { const el = node(tag); el.append(...args); return el; };
  const world = stationWorld('after-hours', 'local'), buildings = new Map(), calls = [], changes = [], opened = [];
  const catalog = [{ kind: 'server_room', label: 'Server Room', about: 'Measured numbers.' }, { kind: 'project_lab', label: 'Project Lab', needsProject: true, about: 'One project.' }];
  const call = async (name, ...args) => {
    calls.push([name, ...args]);
    if (name === 'buildingCatalog') return catalog;
    if (name === 'harnessState') return { projects: [{ id: 'p1', name: 'Moon garden' }] };
    if (name === 'build') return { cx: args[1][0], cy: args[1][1], kind: args[2].kind, label: catalog.find((c) => c.kind === args[2].kind).label, projectId: args[2].projectId };
    if (name === 'demolish') return { cx: args[1][0], cy: args[1][1] };
    throw Error('unexpected ' + name);
  };
  const box = constructionBox({ node, button: (label, action) => { const b = node('button', label); b.addEventListener('click', action); return b; },
    row: (...a) => group('div', ...a), text: (x) => node('p', x), box: (...a) => group('section', ...a), world, call, buildings,
    onChange: (cx, cy, b) => { changes.push([cx, cy, b?.kind ?? null]); if (b) buildings.set(cx + ':' + cy, b); else buildings.delete(cx + ':' + cy); },
    onOpen: (b) => opened.push(b.kind) });
  document.body.append(box.element);
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const click = (name) => [...box.element.querySelectorAll('button')].find((b) => b.textContent === name).click();
  box.update(ROOMS.passage.at);
  assert.equal(box.element.hidden, true, 'nothing to build in the atrium');
  box.update(tileOf(0, 0, 3, 3));
  assert.equal(box.element.hidden, true, 'nor in the hub');
  box.update(tileOf(1, 0, 3, 3));
  await tick();
  assert.equal(box.element.hidden, false);
  assert.match(box.element.textContent, /Measured numbers\./);
  const buildButton = () => [...box.element.querySelectorAll('button')].find((b) => b.textContent === 'Build here');
  box.update(tileOf(1, 0, 5, 4));
  assert.equal(buildButton().disabled, true, 'no building over the walker');
  assert.match(box.element.textContent, /standing on the building plot/);
  box.update(tileOf(1, 0, 3, 3));
  assert.equal(buildButton().disabled, false);
  click('Build here'); await tick(); await tick();
  assert.deepEqual(calls.find((c) => c[0] === 'build'), ['build', 'after-hours', [1, 0], { kind: 'server_room', projectId: null }]);
  assert.match(box.element.textContent, /This wing has a Server Room/);
  click('Open Server Room');
  assert.deepEqual(opened, ['server_room']);
  click('Demolish'); await tick(); await tick();
  assert.deepEqual(changes, [[1, 0, 'server_room'], [1, 0, null]]);
  // A lab needs a project from Command Mode.
  const kind = box.element.querySelector('#build-kind');
  for (const o of kind.children) o.selected = o.value === 'project_lab';
  kind.dispatchEvent(new document.defaultView.Event('change')); await tick(); await tick();
  assert.equal(box.element.querySelector('#build-project').value, 'p1');
  click('Build here'); await tick(); await tick();
  assert.deepEqual(calls.filter((c) => c[0] === 'build').at(-1)[3], { kind: 'project_lab', projectId: 'p1' });
});
