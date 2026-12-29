// M4 of the Infinite City: functional buildings. What a building shows comes from the app's
// recorded state and from measurements, never from invention; the registration record; search
// that leads to a place; building types added by plugins as data.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { cityView } from '../src/ui/city/view.mjs';

const require = createRequire(import.meta.url);
const { CityStore } = require('../src/core/city-store.js');
const { removeLater } = require('./tempdir.js');
const { STRIDE } = await import('../src/ui/city/gl.mjs');
const SEED = city.DEFAULT_SEED;
const named = city.directory(SEED);
const at = (id) => named.find((b) => b.id === id);
const STATE = Object.freeze({
  agents: [{ id: 'a1', name: 'Mara', profession: 'Engineer', state: 'working' }, { id: 'a2', name: 'Ivo', profession: 'Oracle', state: 'idle', scripted: true },
    { id: 'a3', name: 'Tess', profession: 'Sentinel', state: 'approval' }, { id: 'a4', name: 'Bad\u0007Name', profession: 'Engineer', state: 'blocked' }],
  tasks: [{ agentId: 'a1', status: 'running', title: 'Build' }, { agentId: 'a2', status: 'done', title: 'Old' }, { agentId: 'a3', status: 'review', title: 'Check' }],
  approvals: [{ id: 'x' }], automation: { approvals: [{ id: 'y' }] }, projects: [{ id: 'p1', name: 'Atlas' }], departments: [{ id: 'd1', name: 'Build crew' }], memories: 12,
  plugins: { installed: 2, enabled: 1, running: 0 }, lab: { repos: 1, checks: 3, running: 1 }, workers: [{ id: 'w', online: true }, { id: 'v', online: false }], relay: { listening: true },
});
const MACHINE = Object.freeze({ measuredAt: '2026-12-28T19:00:00.000Z', system: { platform: 'linux', arch: 'x64', cpus: 4, totalMB: 8000, freeMB: 2000, load: [1, 0.8, 0.5], uptimeHours: 3.5 }, app: { processes: [], memoryMB: 310 }, harness: null });

test('the pulse is counted from recorded state, and what is not recorded stays unknown', () => {
  const p = city.pulseOf(STATE, MACHINE);
  assert.deepEqual(p.agents, { total: 4, working: 1, review: 1, held: 1, scripted: 1 });
  assert.deepEqual(p.tasks, { open: 2, done: 1, listed: 3 });
  assert.equal(p.approvals, 2, 'approvals and workflow approvals together');
  assert.equal(city.pulseOf({ ...STATE, proposals: 3 }).approvals, 5, 'and what outside clients proposed');
  assert.deepEqual([p.projects, p.departments, p.memories], [1, 1, 12]);
  assert.deepEqual(p.workers, { enrolled: 2, online: 1 });
  assert.equal(p.machine.loadShare, 0.25);
  assert.equal(p.machine.memoryShare, 0.75);
  assert.equal(city.pulseOf(null), null);
  assert.equal(city.pulseOf('nonsense'), null);
  const bare = city.pulseOf({});
  assert.deepEqual([bare.agents.total, bare.projects, bare.memories, bare.plugins, bare.lab, bare.workers, bare.machine], [0, null, null, null, null, null, null], 'a missing value is null, never a made-up zero');
  // Windows reports no load average: the reading says so and uses memory instead.
  const win = city.pulseOf(STATE, { ...MACHINE, system: { ...MACHINE.system, load: null } });
  assert.equal(win.machine.loadShare, null);
  assert.match(city.liveOf(at('technology.data-center'), win).line, /Processor load is not reported on this system, memory 75% in use/);
  assert.equal(city.pulseKey(p), city.pulseKey(city.pulseOf(STATE, MACHINE)));
  assert.notEqual(city.pulseKey(p), city.pulseKey(city.pulseOf({ ...STATE, approvals: [] }, MACHINE)));
});

const CARDS = Object.freeze({ measuredAt: '2026-12-28T19:00:00.000Z', cards: [{ vendor: 'NVIDIA', name: 'RTX 3060', totalMB: 12288, usedMB: 3072, busy: 40 }, { vendor: 'Intel', name: null, totalMB: null, usedMB: null, busy: null }] });
const USAGE = Object.freeze({ ...MACHINE, harness: { tasks: 3, calls: 4, tokensIn: 1200, tokensOut: 300, estimated: true, modelSeconds: 45.2 } });

test('the GPU room reads graphics cards, never processor load, and lights nothing where no use is reported', () => {
  const room = at('technology.gpu-room');
  assert.equal(city.liveOf(room, city.pulseOf(STATE, MACHINE)), null, 'processor load is not a graphics reading');
  const read = city.liveOf(room, city.pulseOf(STATE, MACHINE, CARDS));
  assert.equal(read.source, 'graphics');
  assert.equal(read.share, 0.28);
  assert.equal(read.line, 'RTX 3060: 3.0 of 12.0 GB of graphics memory in use, 40% busy. Intel graphics card: no memory figure reported.');
  assert.deepEqual(read.readings.map((r) => [r.label, r.value]), [['Graphics cards', 2], ['Graphics memory', 12], ['Graphics memory in use', 3]]);
  const bare = city.liveOf(room, city.pulseOf(STATE, MACHINE, { cards: [{ vendor: 'NVIDIA', name: 'T4', totalMB: 16384, usedMB: null, busy: null }] }));
  assert.equal(bare.share, null);
  assert.equal(bare.line, 'T4: 16.0 GB of graphics memory, use not reported.');
  assert.deepEqual(bare.readings.map((r) => r.label), ['Graphics cards', 'Graphics memory']);
  const none = city.liveOf(room, city.pulseOf(STATE, MACHINE, { cards: [] }));
  assert.deepEqual([none.share, none.line], [null, 'No graphics card was reported.']);
  // A card that tells nothing about its use is not "quiet" on the infrastructure map either.
  assert.deepEqual([bare.state, none.state], [null, null]);
  const map = city.overlayOf('infrastructure', { pulse: city.pulseOf(STATE, MACHINE, { cards: [] }), buildings: [room] });
  assert.equal(map.entries.get(room.id).color, map.legend.find((l) => l.label === 'No reading right now').color);
  const some = city.liveOf(room, city.pulseOf(STATE, MACHINE, { cards: [CARDS.cards[0], { vendor: 'AMD', name: 'RX', totalMB: 20480, usedMB: null, busy: null }] }));
  assert.ok(some.readings.some((r) => r.label === 'Graphics memory in use (1 of 2 cards report it)'));
  const key = (c) => city.pulseKey(city.pulseOf(STATE, MACHINE, c));
  assert.notEqual(key(CARDS), key(null));
  assert.notEqual(key(CARDS), key({ cards: [{ ...CARDS.cards[0], usedMB: 9000 }, CARDS.cards[1]] }));
});

test('the inference facility reads recorded model use and who is being answered, not processor load', () => {
  const hall = at('technology.inference-facility');
  assert.equal(city.liveOf(hall, city.pulseOf(STATE, MACHINE)), null, 'no recorded use, no reading');
  const read = city.liveOf(hall, city.pulseOf(STATE, USAGE));
  assert.equal(read.source, 'inference');
  assert.equal(read.line, '1200 tokens in and 300 out over 4 model calls, 45.2 s of model time, recorded for this world’s tasks (some counts estimated). 1 model is answering now.');
  assert.equal(read.state, 'busy');
  const scripted = city.liveOf(hall, city.pulseOf({ ...STATE, agents: [{ ...STATE.agents[0], scripted: true }] }, { ...MACHINE, harness: { tasks: 2, calls: 0, tokensIn: 0, tokensOut: 0, estimated: false, modelSeconds: 0 } }));
  assert.deepEqual([scripted.state, scripted.line], ['quiet', 'No model call is recorded for this world’s tasks.']);
  assert.notEqual(city.pulseKey(city.pulseOf(STATE, USAGE)), city.pulseKey(city.pulseOf(STATE, { ...USAGE, harness: { ...USAGE.harness, tokensOut: 301 } })));
});

test('the open city reads the graphics cards at most once a minute', async () => {
  let now = 0;
  const ui = open3d({ cards: CARDS, now: () => now });
  const reads = () => ui.asked.filter((n) => n === 'modelFit').length;
  await ui.view.readLive();
  assert.equal(reads(), 0, 'a closed city starts no card reading');
  await ui.view.open(); ui.view.frame(0);
  await ui.view.readLive(); now = 59000; await ui.view.readLive();
  assert.equal(reads(), 1);
  assert.deepEqual(ui.args.modelFit, 'cards', 'only the cards: no disk, no Ollama');
  ui.view.card.show(at('technology.gpu-room'));
  assert.match(ui.layer.querySelector('.city-card-live').textContent, /^Now: RTX 3060: .* Read on this computer\.$/);
  now = 61000; await ui.view.readLive();
  assert.equal(reads(), 2);
});

test('a slow graphics driver holds nothing up, and an older look never replaces a newer one', async () => {
  let finish;
  const slow = new Promise((done) => { finish = done; });
  const ui = open3d({ cards: slow });
  await ui.view.open(); ui.view.frame(0);
  const first = await ui.view.readLive();
  assert.ok(first, 'the state is drawn while the driver is still asked');
  assert.equal(ui.view.live().graphics, null);
  finish(CARDS);
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(ui.view.live().graphics.length, 2, 'the cards are drawn when they come');
  const late = ui.hold('harnessState');
  const old = ui.view.readLive();
  ui.set({ ...STATE, approvals: [] });
  await ui.view.readLive();
  assert.equal(ui.view.live().approvals, 1);
  late();
  await old;
  assert.equal(ui.view.live().approvals, 1, 'the look that began earlier and ended later is dropped');
});

test('every live source belongs to a building type, and a building without one has no reading', () => {
  const p = city.pulseOf(STATE, { ...USAGE, backups: { kept: 2, newestDays: 1 } }, CARDS);
  const used = new Set();
  for (const [id, t] of Object.entries(city.TYPES)) if (t.live) { assert.ok(city.LIVE_SOURCES.includes(t.live), id); used.add(t.live); }
  assert.deepEqual([...used].sort(), [...city.LIVE_SOURCES].sort());
  for (const b of named) {
    const live = city.liveOf(b, p);
    if (!city.typeOf(b.type).live) { assert.equal(live, null, b.id); continue; }
    assert.ok(live.share >= 0 && live.share <= 1, b.id);
    assert.ok(['quiet', 'busy', 'attention', 'held'].includes(live.state), b.id);
    assert.ok(live.line.length > 8 && live.readings.length > 0 && live.readings.every((r) => r.value !== null), b.id);
    assert.equal(city.liveOf(b, null), null);
  }
  assert.equal(city.liveOf(at('central.admin-tower'), p).state, 'attention');
  assert.match(city.liveOf(at('central.admin-tower'), p).line, /2 open tasks, 2 approvals waiting for you/);
  assert.match(city.liveOf(at('enterprise.headquarters'), p).line, /1 of 4 agents working, 1 waiting for you, 1 held/);
  assert.match(city.liveOf(at('technology.data-center'), p).line, /Processor load 25%, memory 75% in use, this app 310 MB/);
  assert.match(city.liveOf(at('transit.relay-tower'), p).line, /1 of 2 worker machines online/);
  assert.match(city.liveOf(at('memory.infinite-library'), p).line, /12 memories kept/);
  assert.match(city.liveOf(at('enterprise.headquarters'), city.pulseOf({ agents: [] })).line, /No agent is on staff/);
  const generated = city.chunk(SEED, 5, 1).buildings[0];
  assert.equal(city.liveOf(generated, p), null, 'a vacant building is scenery');
});

test('the registration record has the thirteen fields and says what a building is, does and may do', () => {
  const p = city.pulseOf(STATE, MACHINE);
  const tower = city.registration(at('central.admin-tower'), { pulse: p, employees: ['a1'] });
  assert.deepEqual(Object.keys(tower), [...city.BUILDING_FIELDS]);
  assert.equal(city.BUILDING_FIELDS.length, 13);
  assert.deepEqual([tower.id, tower.type, tower.districtId], ['central.admin-tower', 'admin_tower', 'central']);
  assert.deepEqual(tower.coordinates.chunk, [0, -1]);
  assert.deepEqual(tower.app, { panel: 'command', label: 'Command Mode' });
  assert.deepEqual(tower.points.map((x) => [x.id, x.space, x.does]), [['door', 'street', 'open'], ['exit', 'room', 'leave'], ['app', 'room', 'open']]);
  assert.equal(tower.interior.kind, 'lobby');
  assert.deepEqual([tower.status.state, tower.status.activity], ['open', 'attention']);
  assert.deepEqual(tower.employees, ['a1']);
  assert.equal(tower.telemetry.source, 'tasks');
  assert.deepEqual(tower.permissions, { open: true, enter: true, rename: true, assign: true, restyle: true, move: false, remove: false });
  assert.deepEqual([tower.persistence.origin, tower.persistence.saved, tower.persistence.format], ['landmark', 'generated', city.FORMAT]);
  assert.equal(JSON.stringify(tower).includes('function'), false);
  // A screen that is not in this build: the record explains, and no point opens anything.
  const treasury = city.registration(at('enterprise.treasury'), { hasPanel: (id) => id !== 'treasury' });
  assert.deepEqual([treasury.status.state, treasury.permissions.open], ['not_built', false]);
  assert.ok(treasury.points.every((x) => x.does !== 'open'));
  assert.equal(treasury.telemetry, null);
  const vacant = city.registration(city.chunk(SEED, 5, 1).buildings[0]);
  assert.deepEqual([vacant.status.state, vacant.app, vacant.interior.kind, vacant.permissions.remove, vacant.persistence.origin], ['unassigned', null, 'empty', true, 'generated']);
  const kiosk = city.registration(at('central.search-terminal'));
  assert.deepEqual([kiosk.interior, kiosk.permissions.enter, kiosk.points.length], [null, false, 1]);
});

test('search leads to a place: apps, agents, projects, departments and documents', () => {
  const index = city.cityIndex(named, STATE), kinds = (k) => index.filter((e) => e.kind === k);
  assert.equal(kinds('district').length, 12);
  assert.equal(kinds('building').length, named.length);
  const panels = new Set(named.map((b) => city.opensOf(b)?.panel).filter(Boolean));
  assert.equal(kinds('app').length, panels.size, 'one entry for every panel a building opens');
  assert.ok(kinds('app').some((e) => /^Command Mode · app, in /.test(e.label) && city.opensOf(e.building).panel === 'command'));
  assert.deepEqual(kinds('agent').map((e) => e.label), ['Mara · agent, Engineer, working', 'Ivo · agent, Oracle, idle', 'Tess · agent, Sentinel, waiting for you', 'Bad Name · agent, Engineer, held']);
  // Each agent leads to where it is right now (test/city-people.test.mjs): a seat's building, or a door.
  assert.deepEqual(kinds('agent').map((e) => e.building.id), ['technology.dev-studio', 'research.research-lab', 'technology.cybersecurity-hq', 'technology.dev-studio']);
  assert.ok(kinds('agent').every((e) => named.includes(e.building)));
  assert.deepEqual(kinds('project').map((e) => [e.label, e.entity]), [['Atlas · project', 'p1']]);
  assert.deepEqual(kinds('department').map((e) => e.label), ['Build crew · department']);
  assert.match(kinds('documents')[0].label, /^Documents and memories \(12\) · in Infinite Library$/);
  for (const e of index) { assert.ok(e.building && e.label && e.hay, e.label); assert.equal(/[\u0000-\u001f]/.test(e.label), false); }
  assert.equal(city.cityIndex(named).some((e) => ['agent', 'project', 'department', 'documents'].includes(e.kind)), false, 'nothing is listed that was not recorded');
  const doc = city.documentEntry(named, { id: 'm1', title: 'Launch\nplan' });
  assert.deepEqual([doc.label, doc.building.id, doc.entity], ['Launch plan · document, in Infinite Library', 'memory.infinite-library', 'm1']);
  assert.equal(city.documentEntry(named, { id: 'm2' }), null);
});

test('a plugin may add a building type as data; switched off, its buildings stay and say why', (t) => {
  t.after(() => city.setPluginTypes([]));
  const def = { id: 'depot', name: 'Acme Depot', style: 'warehouse', floors: 2, about: 'Spare parts.', opens: { panel: 'market' } };
  const type = city.validPluginType('acme', def);
  assert.deepEqual(type, { id: 'plugin.acme.depot', label: 'Acme Depot', style: 'warehouse', floors: 2, opens: { panel: 'market' }, about: 'Spare parts.', plugin: 'acme' });
  assert.equal(city.validPluginType('acme', { ...def, opens: undefined }).opens, null);
  for (const [bad, why] of [[{ ...def, id: 'Depot' }, /lowercase/], [{ ...def, style: 'castle' }, /needs a style/], [{ ...def, floors: 0 }, /floors/], [{ ...def, about: '' }, /line about it/],
    [{ ...def, opens: { panel: 'shell' } }, /one of the app's own panels/], [{ ...def, opens: { action: 'finder' } }, /own panels/], [{ ...def, run: 'rm -rf' }, /has no "run"/], [{ ...def, name: 'x'.repeat(80) }, /./]]) assert.throws(() => city.validPluginType('acme', bad), why);
  assert.throws(() => city.validPluginType('Acme!', def), /plugin id/);
  assert.equal(city.typeOf('plugin.acme.depot'), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-citylive-')); removeLater(dir);
  const db = new (require('node:sqlite').DatabaseSync)(path.join(dir, 'housing.db'));
  t.after(() => db.close());
  const store = new CityStore({ db });
  // A park block has no building, so the lot is free.
  assert.equal(city.chunk(SEED, 3, -4).pattern, 'park');
  const clear = { name: 'Depot', type: 'plugin.acme.depot', style: 'warehouse', floors: 2, x: 3 * 64 + 20, z: -4 * 64 + 20, w: 12, d: 12 };
  assert.throws(() => store.place(clear), /plugin that is not switched on/);
  city.setPluginTypes([type]);
  assert.equal(city.typeOf('plugin.acme.depot').label, 'Acme Depot');
  assert.deepEqual(city.pluginTypes().map((x) => x.id), ['plugin.acme.depot']);
  const placed = store.place(clear);
  {
    assert.deepEqual(placed.pluginTypes.map((x) => x.id), ['plugin.acme.depot']);
    const b = city.directory(SEED, placed.edits).find((x) => x.type === 'plugin.acme.depot');
    assert.deepEqual(city.opensOf(b), { panel: 'market' });
    assert.equal(city.registration(b).persistence.plugin, 'acme');
    // The plugin is switched off: the saved city is still valid, the building stays, and it explains itself.
    city.setPluginTypes([]);
    assert.doesNotThrow(() => city.validEdits(store.state().edits));
    const off = city.directory(SEED, store.state().edits).find((x) => x.type === 'plugin.acme.depot');
    assert.deepEqual(city.accessOf(off), { state: 'plugin_off', reason: 'The plugin this building came from is not switched on.' });
    assert.equal(city.opensOf(off), null);
    assert.equal(city.interior(off).kind, 'empty');
  }
  assert.throws(() => city.validEdits({ ...city.emptyEdits(), buildings: [{ ...clear, id: 'u_00000000-0000-4000-8000-000000000000', tint: 0, rot: 0, type: 'plugin.evil/../x.y' }] }), /Unknown building type/);
});

// The view with a stand-in renderer and a recorded state to read.
function open3d(extra = {}) {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const said = [], asked = [], uploads = [], args = {}, held = {}, boxes = {};
  const saved = { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, canUndo: false, pluginTypes: [], counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer');
  let state = extra.state === undefined ? STATE : extra.state;
  const call = async (name, arg) => {
    asked.push(name); args[name] = arg;
    if (held[name]) { const gate = held[name], was = state; delete held[name]; await gate; return was; }
    if (name === 'modelFit') return extra.cards ?? null;
    if (name.startsWith('cityPrefs')) return city.normalizePrefs(name === 'cityPrefsSet' ? { ...extra.prefs, ...arg } : extra.prefs);
    if (name === 'harnessState') { if (!state) throw Error('No harness.'); return state; }
    if (name === 'serverRoom') return extra.machine ?? MACHINE;
    if (name === 'harnessMemories') return { memories: [{ id: 'm1', title: 'Launch plan for ' + arg.q }], total: 1 };
    return saved;
  };
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, upload: (mesh, data, n, l) => { if (l === 0) { uploads.push(n); if (mesh === 0) boxes.data = data.slice(0, n * STRIDE); } else if (mesh === 0) boxes[l] = Array.from(data.slice(0, n * STRIDE)); }, draw: () => true });
  const frames = [];
  const view = cityView({ layer, renderer: () => ({ ...renderer(), draw: (f) => { frames.push(f); return true; } }), call, say: (m) => said.push(m), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {}, now: extra.now });
  return { document, layer, view, said, asked, args, uploads, boxes, frames, set: (s) => { state = s; }, hold: (name) => { let go; held[name] = new Promise((done) => { go = done; }); return go; } };
}

test('the window lights buildings from recorded state, says so on the card, and never invents a reading', async () => {
  const ui = open3d();
  await ui.view.open(); ui.view.frame(0);
  await ui.view.readLive();
  assert.equal(ui.layer.dataset.live, 'on');
  assert.deepEqual(ui.view.live().agents, { total: 4, working: 1, review: 1, held: 1, scripted: 1 });
  const before = ui.uploads.length;
  ui.view.frame(100);
  assert.ok(ui.uploads.length > before, 'the blocks are drawn again with the new light');
  const card = ui.layer.querySelector('.city-card'), liveLine = () => card.querySelector('.city-card-live');
  ui.view.card.show(at('central.admin-tower'));
  assert.equal(liveLine().textContent, 'Now: 2 open tasks, 2 approvals waiting for you.');
  assert.equal(liveLine().dataset.state, 'attention');
  ui.view.card.show(at('technology.data-center'));
  assert.equal(liveLine().textContent, 'Now: Processor load 25%, memory 75% in use, this app 310 MB. Measured on this computer.');
  ui.view.card.show(at('central.city-hall'));
  assert.equal(liveLine().textContent, 'Its lit windows are scenery: nothing is measured here.');
  const record = ui.view.record(at('technology.data-center'));
  assert.deepEqual(Object.keys(record), [...city.BUILDING_FIELDS]);
  assert.deepEqual(record.telemetry.readings.find((r) => r.label === 'Processor load'), { label: 'Processor load', value: 25, unit: '%' });
  // The same reading again changes nothing; no reading at all turns the live light off.
  const still = ui.uploads.length;
  await ui.view.readLive(); ui.view.frame(200);
  assert.equal(ui.uploads.length, still, 'an unchanged pulse rebuilds nothing');
  ui.set(null);
  await ui.view.readLive();
  assert.equal(ui.layer.dataset.live, 'off');
  assert.equal(ui.view.live(), null);
  ui.view.card.show(at('central.admin-tower'));
  assert.equal(liveLine().textContent, 'No live reading right now.');
});

test('fast travel finds an agent, a project, an app and a document, and goes to their building', async () => {
  const ui = open3d();
  await ui.view.open(); ui.view.frame(0);
  await ui.view.readLive();
  ui.view.trigger('travel');
  const menu = ui.layer.querySelector('.city-travel'), filter = menu.querySelector('input');
  const shown = () => [...menu.querySelectorAll('li')].filter((li) => !li.hidden).map((li) => li.textContent);
  const type = async (text) => { filter.value = text; filter.dispatchEvent(new ui.document.defaultView.Event('input')); await new Promise((r) => setTimeout(r, 0)); };
  await type('mara');
  assert.deepEqual(shown(), ['Mara · agent, Engineer, working', 'Launch plan for mara · document, in Infinite Library']);
  await type('atl');
  assert.ok(shown().includes('Atlas · project'));
  await type('command mode');
  assert.ok(shown().some((s) => /^Command Mode · app, in /.test(s)));
  await type('ma');
  assert.equal(shown().some((s) => /document, in/.test(s)), false, 'documents are looked up from three letters on');
  assert.equal(ui.asked.filter((n) => n === 'harnessMemories').length, 3);
  await type('mara');
  menu.querySelector('li:not([hidden]) button').click();
  assert.equal(ui.said.at(-1), 'Mara, Engineer: working on “Build”. Inside Software Development Studio.');
  ui.view.frame(300); ui.view.frame(500);
  assert.equal(ui.layer.dataset.near, 'technology.dev-studio');
});

test('under low effects rain and snow hang still, water keeps one time and a flickering light stays on', async (t) => {
  // A fixed night: the first one on which a light flickers beside one of the district's buildings.
  const chunk = (v) => Math.floor(v / 64);
  let night, flickering;
  for (let d = 1; !flickering && d <= 60; d++) {
    night = new Date(2026, 0, d, 23, 30);
    const day = night.getFullYear() * 372 + night.getMonth() * 31 + night.getDate();
    flickering = named.find((b) => b.districtId === 'forgotten' && city.strangeAt(SEED, city.blockOf(SEED, chunk(b.x), chunk(b.z)), 23.5, day)?.kind === 'flicker');
  }
  assert.ok(flickering, 'a flickering light beside one of the district’s buildings');
  t.mock.timers.enable({ apis: ['Date'], now: night });
  for (const weather of ['rain', 'snow']) {
    const ui = open3d({ prefs: { clock: 'night', weather, strange: true } });
    await ui.view.open();
    ui.view.goTo(flickering); await ui.view.setPrefs({ strange: true });
    // The light is the one box of its own size and colour in the layer of people.
    const lamp = () => { const d = ui.boxes[1]; for (let i = 0; i < d.length; i += STRIDE) if (Math.abs(d[i + 3] - 1.4) < 0.01 && Math.abs(d[i + 4] - 1.6) < 0.01 && Math.abs(d[i + 6] - 0.9) < 0.01) return true; return false; };
    let now = 0;
    const look = () => {
      const drops = [], times = [], lamps = [];
      for (let i = 0; i < 12; i++) { ui.view.frame(now += 130); drops.push(ui.boxes[3]); times.push(ui.frames.at(-1).time); lamps.push(lamp()); }
      return { drops, times, lamps };
    };
    const full = look();
    assert.ok(full.drops[0].length > 0, weather + ' falls');
    assert.notDeepEqual(full.drops.at(-1), full.drops[0], 'control: in full it falls');
    assert.ok(new Set(full.times).size > 1, 'control: in full the water moves');
    assert.ok(full.lamps.includes(true) && full.lamps.includes(false), 'control: in full the light flickers');
    ui.document.documentElement.dataset.effects = 'low';
    const low = look();
    assert.ok(low.drops[0].length > 0);
    for (const drops of low.drops) assert.deepEqual(drops, low.drops[0], weather + ' hangs still');
    assert.deepEqual([...new Set(low.times)], [0], 'water keeps one time');
    assert.deepEqual([...new Set(low.lamps)], [true], 'the light stays on');
    ui.view.close();
  }
});

// The share of lit windows each building was last uploaded with: its body is the one box at its
// middle, standing on the pavement, and the share is that instance's second number.
function litShares(data) {
  const out = new Map();
  for (const b of named) for (let i = 0; i < data.length; i += STRIDE) {
    if (Math.abs(data[i] - (b.x + b.w / 2)) < 0.01 && Math.abs(data[i + 1] - 0.2) < 0.01 && Math.abs(data[i + 2] - (b.z + b.d / 2)) < 0.01 && Math.abs(data[i + 4] - b.h) < 0.01) out.set(b.id, Math.round(data[i + 11] * 100) / 100);
  }
  return out;
}

test('lit windows are what the record or a reading gives each building, and everything else keeps its own', async () => {
  const ui = open3d();
  await ui.view.open(); ui.view.frame(0);
  const shown = () => litShares(ui.boxes.data);
  const own = (id) => city.LOOKS[at(id).style].lit;
  const near = (got, want, why) => assert.ok(Math.abs(got - want) < 0.006, why + ': ' + got + ' is not ' + want); // the upload is read to two places
  const scenery = shown();
  assert.ok(scenery.size > 10, scenery.size + ' buildings found in the upload');
  for (const [id, share] of scenery) near(share, own(id), id + ' before any reading');
  const check = async (step) => {
    await ui.view.readLive(); ui.view.frame(step);
    const pulse = ui.view.live();
    for (const [id, share] of shown()) near(share, city.liveOf(at(id), pulse)?.share ?? own(id), id);
    return shown();
  };
  const busy = await check(100);
  assert.notDeepEqual(busy, scenery, 'a recorded state changes some windows');
  near(busy.get('central.city-hall'), own('central.city-hall'), 'no source: unchanged');
  ui.set({ ...STATE, approvals: [], tasks: [] });
  const quiet = await check(200);
  assert.notEqual(quiet.get('central.admin-tower'), busy.get('central.admin-tower'), 'the tasks are gone, so are their lights');
});

test('the data center’s state and share follow the measured processor load', async () => {
  const seen = [];
  for (const load of [0.4, 3.9]) {
    const ui = open3d({ machine: { ...MACHINE, system: { ...MACHINE.system, load: [load, load, load] } } });
    await ui.view.open(); ui.view.frame(0); await ui.view.readLive(); ui.view.frame(100);
    ui.view.card.show(at('technology.data-center'));
    const line = ui.layer.querySelector('.city-card-live'), record = ui.view.record(at('technology.data-center'));
    seen.push([line.dataset.state, record.status.activity, record.telemetry.share, line.textContent.match(/Processor load \d+%/)[0]]);
    ui.view.close();
  }
  assert.deepEqual(seen, [['busy', 'busy', 0.16, 'Processor load 10%'], ['attention', 'attention', 0.86, 'Processor load 98%']]);
});

test('under low effects nothing in the city loops: traffic and passers-by stand still, and move again in full', async () => {
  const ui = open3d();
  await ui.view.open(); ui.view.frame(0); await ui.view.readLive();
  const root = ui.document.documentElement;
  // Layer 1 is people, layer 2 what stands or drives in the street; two looks five seconds apart.
  const twice = (from) => { ui.view.frame(from); const a = [ui.boxes[1], ui.boxes[2]]; ui.view.frame(from + 5000); return [a, [ui.boxes[1], ui.boxes[2]]]; };
  const [a, b] = twice(1000);
  assert.ok(a[1].length > 0);
  assert.notDeepEqual(b, a, 'control: in full, something moves');
  root.dataset.effects = 'low';
  const [c, d] = twice(20000);
  assert.deepEqual(d, c);
  ui.view.close();
});
