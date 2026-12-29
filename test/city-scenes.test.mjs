// The city at work (M15): scenes that stand for what the app recorded, and the map's overlays.
// Everything here is read from recorded state. A scene is on only while the record says so, it is
// said in words wherever it is shown in light, and an empty record lights nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { cityView, labelClear } from '../src/ui/city/view.mjs';
import { cityPanel } from '../src/ui/city/panel.mjs';
import { drawMap } from '../src/ui/city/map2d.mjs';
import { createWorld } from '../src/ui/city/world.mjs';
import { KIND, STRIDE } from '../src/ui/city/gl.mjs';

const SEED = city.DEFAULT_SEED, NOW = 1_800_000_000_000, HOUR = 3600e3;
const DIR = city.directory(SEED, null), at = (id) => DIR.find((b) => b.id === id);
const agents = () => [{ id: 'a1', name: 'Mara', profession: 'Engineer', state: 'working' }, { id: 'a2', name: 'Odo', profession: 'Engineer', state: 'tool' }, { id: 'a3', name: 'Pia', profession: 'Oracle', state: 'idle' }];
const record = (over = {}) => ({ agents: agents(), projects: [{ id: 'p1', name: 'Harbour' }, { id: 'p2', name: 'Ledger' }], memories: 312,
  tasks: [{ id: 't1', projectId: 'p1', agentId: 'a1', status: 'running', title: 'Dock plan', usage: { tokensIn: 4000, tokensOut: 8200 } },
    { id: 't2', projectId: 'p1', agentId: 'a2', status: 'running', title: 'Crane', usage: { tokensIn: 100, tokensOut: 300, estimated: true } },
    { id: 't3', projectId: 'p2', agentId: 'a3', status: 'failed', title: 'Close the books', finishedAt: NOW - HOUR, usage: { tokensIn: 0, tokensOut: 0 } },
    { id: 't4', projectId: 'p2', agentId: 'a3', status: 'queued', title: 'Audit' }], ...over });
const shown = (state, id, now = NOW) => city.scenesAt(at(id), city.scenesOf(state, now), city.peopleOf(state, DIR));
const one = (state, id, kind, now = NOW) => shown(state, id, now).find((s) => s.kind === kind);

test('the record is counted once: who is on one project together, which projects are open, what failed lately, what was kept and used', () => {
  const s = city.scenesOf(record(), NOW);
  assert.deepEqual(s.meetings, [{ projectId: 'p1', project: 'Harbour', agents: ['Mara', 'Odo'] }]);
  assert.deepEqual(s.offices.map((o) => [o.project, o.open, o.agentIds]), [['Harbour', 2, ['a1', 'a2']], ['Ledger', 1, ['a3']]]);
  assert.deepEqual(s.alerts, { count: 1, latest: 'Close the books' });
  assert.equal(s.memories, 312); assert.equal(s.listed, 4);
  assert.deepEqual(s.usage, { tokens: 12600, tokensIn: 4100, tokensOut: 8500, estimated: true, tasks: 2, byAgent: [{ id: 'a1', name: 'Mara', tokens: 12200, tasks: 1 }, { id: 'a2', name: 'Odo', tokens: 400, tasks: 1 }] });
  assert.equal(city.scenesOf(null), null); assert.equal(city.scenesOf('x'), null);
  // A meeting takes two agents whose own recorded state is a working one, each with a task running in the project.
  const idle = record(); idle.agents[1].state = 'idle';
  assert.deepEqual(city.scenesOf(idle, NOW).meetings, [], 'one of the two is idle: no meeting');
  const done = record(); done.tasks[1].status = 'done';
  assert.deepEqual(city.scenesOf(done, NOW).meetings, [], 'one of the two tasks is done: no meeting');
  const apart = record(); apart.tasks[1].projectId = 'p2';
  assert.deepEqual(city.scenesOf(apart, NOW).meetings, [], 'two projects: no meeting');
  const same = record(); same.tasks[1].agentId = 'a1';
  assert.deepEqual(city.scenesOf(same, NOW).meetings, [], 'one agent with two tasks is not a meeting');
  // A task that waits its turn is not work being done: two agents busy elsewhere, each with a task
  // queued in Harbour, are not working on Harbour, and nothing says they are.
  const queued = record({ projects: [{ id: 'p1', name: 'Harbour' }, { id: 'p2', name: 'Ledger' }, { id: 'p3', name: 'Quay' }] });
  queued.tasks[0].status = 'queued'; queued.tasks[1].status = 'queued';
  queued.tasks.push({ id: 't5', projectId: 'p2', agentId: 'a1', status: 'running' }, { id: 't6', projectId: 'p3', agentId: 'a2', status: 'running' });
  assert.deepEqual(city.scenesOf(queued, NOW).meetings, [], 'queued in one project, running in two others: no meeting');
  assert.equal(one(queued, 'enterprise.planning-rooms', 'meeting').line, 'No two agents are working on the same project right now.');
  assert.deepEqual(city.scenesOf(queued, NOW).offices.find((o) => o.project === 'Harbour').open, 2, 'the two queued tasks are still open tasks of Harbour');
  for (const waiting of ['queued', 'approval', 'waiting']) { const r = record(); r.tasks[1].status = waiting; assert.deepEqual(city.scenesOf(r, NOW).meetings, [], `one of the two tasks is ${waiting}: no meeting`); }
  const ghost = record(); ghost.tasks.push({ id: 't9', projectId: 'p9', agentId: 'a1', status: 'running' });
  assert.equal(city.scenesOf(ghost, NOW).offices.length, 2, 'a task of a project that is not on record opens no office');
  // A failure is an alert for a day, and never from a date that has not come yet or that cannot be read.
  assert.equal(city.scenesOf(record(), NOW + 22 * HOUR).alerts.count, 1);
  assert.equal(city.scenesOf(record(), NOW + 24 * HOUR).alerts.count, 0);
  assert.equal(city.scenesOf(record(), NOW - 2 * HOUR).alerts.count, 0);
  const undated = record(); delete undated.tasks[2].finishedAt;
  assert.equal(city.scenesOf(undated, NOW).alerts.count, 0);
  const iso = record(); iso.tasks[2].finishedAt = new Date(NOW - HOUR).toISOString();
  assert.equal(city.scenesOf(iso, NOW).alerts.count, 1);
  // A state with holes in it is read for what it has; a hostile name cannot write control characters into a sign.
  const odd = city.scenesOf({ agents: 'no', tasks: [null, 7, { status: 'running' }, { usage: { tokensIn: -5, tokensOut: 'x' } }], projects: [{ id: 'p', name: 'A\u0007B\u202eC' + 'x'.repeat(90) }], memories: -3 }, NOW);
  assert.deepEqual([odd.meetings, odd.offices, odd.alerts.count, odd.memories, odd.usage.tokens], [[], [], 0, null, 0]);
  const named = city.scenesOf({ agents: [], projects: [{ id: 'p', name: 'A\u0007B\u202eC' + 'x'.repeat(90) }], tasks: [{ projectId: 'p', status: 'queued' }] }, NOW);
  assert.doesNotMatch(named.offices[0].project, /[\u0000-\u001f\u202a-\u202e]/); assert.ok(named.offices[0].project.length <= 40);
  assert.equal(city.grouped(12600), '12,600'); assert.equal(city.grouped(999), '999'); assert.equal(city.grouped(1234567), '1,234,567');
});

test('each scene has its buildings, is on only while the record says so, and says what it stands for', () => {
  const s = record();
  assert.deepEqual(one(s, 'enterprise.planning-rooms', 'meeting'), { kind: 'meeting', on: true, short: 'meeting: Harbour', line: 'Mara and Odo are working on Harbour.' });
  assert.deepEqual(one(s, 'research.research-lab', 'office'), { kind: 'office', on: true, short: 'open: 2 projects', line: 'Open tasks: Harbour (2) and Ledger (1).' });
  assert.deepEqual(one(s, 'technology.network-operations', 'alert'), { kind: 'alert', on: true, short: '1 failed task', line: '1 task failed in the last day. The latest: “Close the books”.' });
  assert.deepEqual(one(s, 'enterprise.operations-center', 'alert').on, true);
  assert.deepEqual(one(s, 'memory.archive-warehouse', 'archive'), { kind: 'archive', on: true, short: '312 memories', line: '312 memories kept.' });
  assert.deepEqual(one(s, 'enterprise.treasury', 'budget'), { kind: 'budget', on: true, short: '12,600 tokens', line: 'The last 4 tasks used 12,600 tokens (4,100 in, 8,500 out). Some of these counts are estimates.' });
  // The board of a workplace lists who works there with what each used; it is never on a sign.
  const board = one(s, 'technology.dev-studio', 'board');
  assert.equal(board.on, true); assert.equal(board.short, null);
  assert.equal(board.line, 'On the board: Mara 12,200 tokens in 1 task and Odo 400 tokens in 1 task.');
  assert.deepEqual(board.rows.map((r) => [r.name, r.tokens]), [['Mara', 12200], ['Odo', 400]]);
  assert.equal(one(s, 'research.research-lab', 'board').line, 'On the board: no token use is recorded for anyone who works here.');
  // Buildings a scene has nothing to do with show none.
  for (const id of ['central.city-hall', 'entertainment.cinema', 'forgotten.abandoned-tower']) assert.deepEqual(shown(s, id), []);
  assert.deepEqual(city.scenesAt(at('enterprise.treasury'), null, []), []);
  // Every scene kind has a building in the first twelve districts.
  for (const [kind, types] of Object.entries(city.SCENE_HOMES)) assert.ok(DIR.some((b) => types.includes(b.type)), kind + ' has a home');
});

test('an empty record lights nothing, and each scene goes dark in words when its reason is gone', () => {
  const empty = { agents: [], tasks: [], projects: [], memories: 0 };
  for (const b of DIR) for (const s of city.scenesAt(b, city.scenesOf(empty, NOW), city.peopleOf(empty, DIR))) { assert.equal(s.on, false, `${b.id} ${s.kind}`); assert.equal(s.short, null); assert.ok(s.line.length > 10); }
  assert.equal(one(empty, 'enterprise.planning-rooms', 'meeting').line, 'No two agents are working on the same project right now.');
  assert.equal(one(empty, 'research.research-lab', 'office').line, 'No project has an open task.');
  assert.equal(one(empty, 'technology.network-operations', 'alert').line, 'No task failed in the last day.');
  assert.equal(one(empty, 'memory.archive-warehouse', 'archive').line, '0 memories kept.');
  assert.equal(one(empty, 'enterprise.treasury', 'budget').line, 'No token use is recorded in the last 0 tasks.');
  // A state that does not carry a count shows no counter at all, rather than a made-up zero.
  assert.equal(one({ agents: [], tasks: [], projects: [] }, 'memory.archive-warehouse', 'archive'), undefined);
  // Every scene line is plain text.
  for (const b of DIR) for (const s of shown(record(), b.id)) assert.doesNotMatch(s.line, /[\u0000-\u001f]|undefined|NaN|null/, b.id);
});

test('the map\'s overlays answer one question each from the same record, in colour with a legend in words', () => {
  const s = record(), people = city.peopleOf(s, DIR), scenes = city.scenesOf(s, NOW), pulse = city.pulseOf(s, { system: { cpus: 4, load: [3.8], totalMB: 8000, freeMB: 2000 }, app: { memoryMB: 300 }, measuredAt: 'now' });
  const ask = (kind, with_ = { scenes, pulse, people, buildings: DIR }) => city.overlayOf(kind, with_);
  assert.deepEqual(city.OVERLAYS, ['none', 'projects', 'infrastructure', 'usage']); assert.deepEqual(city.OVERLAY_IDS, city.OVERLAYS);
  assert.equal(ask('none'), null); assert.equal(ask('profit'), null); assert.equal(ask(undefined), null);
  // Projects: one colour per project with open tasks, on the buildings where its agents work.
  const p = ask('projects');
  assert.deepEqual(p.legend, [{ color: '#7fe9ff', label: 'Harbour · 2 open tasks' }, { color: '#ffd166', label: 'Ledger · 1 open task' }]);
  assert.deepEqual([...p.entries].map(([id, e]) => [id, e.color]), [['technology.dev-studio', '#7fe9ff'], ['research.research-lab', '#ffd166']]);
  assert.match(p.entries.get('technology.dev-studio').line, /open tasks in Harbour/);
  // Infrastructure: only buildings that measure this computer, model use, the relay, plugins or checks, each by its reading.
  const i = ask('infrastructure');
  for (const [id] of i.entries) assert.ok(['machine', 'graphics', 'inference', 'relay', 'plugins', 'lab'].includes(city.typeOf(at(id).type).live), id);
  assert.equal(i.entries.get('technology.data-center').color, '#ffb454', 'a processor at 95% needs a look');
  assert.match(i.entries.get('technology.data-center').line, /Processor load 95%/);
  assert.equal(i.entries.get('technology.network-operations').color, '#59606b'); assert.equal(i.entries.get('technology.network-operations').line, 'No live reading right now.');
  assert.deepEqual(i.legend.map((e) => e.label), ['Quiet', 'Busy', 'Needs a look', 'No reading right now']);
  assert.equal(i.entries.has('central.city-hall'), false);
  // Usage: where the tokens of the listed tasks were used, in four steps up to the most.
  const u = ask('usage');
  assert.deepEqual([...u.entries], [['technology.dev-studio', { color: '#ffd95a', line: '12,600 tokens: Mara 12,200 and Odo 400.' }]]);
  assert.deepEqual(u.legend.map((e) => e.label), ['Up to 3,150', 'Up to 6,300', 'Up to 9,450', 'Up to 12,600 tokens']);
  // Nothing recorded: no colour, and the legend says so.
  const none = { scenes: city.scenesOf({ agents: [], tasks: [], projects: [] }, NOW), pulse: null, people: [], buildings: DIR };
  assert.deepEqual(ask('projects', none).legend, [{ color: null, label: 'No project has an open task.' }]); assert.equal(ask('projects', none).entries.size, 0);
  assert.deepEqual(ask('usage', none).legend, [{ color: null, label: 'No token use is recorded in the last 0 tasks.' }]);
  assert.deepEqual(ask('usage', {}).legend, [{ color: null, label: 'Nothing is recorded yet.' }]);
  for (const e of ask('infrastructure', none).entries.values()) assert.equal(e.color, '#59606b');
  // The choice is one of the view's settings, and an unknown word keeps none.
  assert.equal(city.normalizePrefs().overlay, 'none'); assert.equal(city.normalizePrefs({ overlay: 'usage' }).overlay, 'usage'); assert.equal(city.normalizePrefs({ overlay: 'x' }).overlay, 'none');
  // On the flat map an overlay colours its buildings and greys the rest.
  const fills = [], ctx = { fillRect() { fills.push(this.fillStyle); }, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {}, fillText() {}, measureText: () => ({ width: 10 }) };
  const world = createWorld(); world.set({ seed: SEED, edits: city.emptyEdits() });
  const studio = at('technology.dev-studio');
  drawMap(ctx, 300, 300, world, { x: studio.x, z: studio.z, scale: 2 }, { overlay: u });
  assert.ok(fills.includes('#ffd95a') && fills.includes('#3b3e46'), 'the studio in its colour, the others grey');
  fills.length = 0; drawMap(ctx, 300, 300, world, { x: studio.x, z: studio.z, scale: 2 }, {});
  assert.ok(!fills.includes('#ffd95a') && !fills.includes('#3b3e46'));
});

// ---- in the window --------------------------------------------------------------------------------
// The window reads the clock itself, so its record's failure is an hour before the real now.
const recent = () => { const s = record(); s.tasks[2].finishedAt = Date.now() - HOUR; return s; };
function open3d(state) {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const moving = [], said = [];
  const saved = { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, canUndo: false, pluginTypes: [], counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer');
  let prefs = city.normalizePrefs({ passersBy: false, traffic: false });
  const call = async (name, arg) => (name === 'cityPrefsGet' ? prefs : name === 'cityPrefsSet' ? (prefs = city.mergePrefs(prefs, arg)) : name === 'harnessState' ? state : name === 'serverRoom' ? null : saved);
  // The stand-in renderer keeps the glowing boxes of the street layer (lit signs, roof colours): [x, y, z, r, g, b] each.
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, draw: () => true, upload: (mesh, data, n, l) => { if (l !== 2 || mesh !== 0) return; const lit = []; for (let i = 0; i < n; i++) if (data[i * STRIDE + 10] === KIND.glow) lit.push([...data.subarray(i * STRIDE, i * STRIDE + 3), ...data.subarray(i * STRIDE + 6, i * STRIDE + 9)].map((v) => Math.round(v * 100) / 100)); moving.push(lit); } });
  const view = cityView({ layer, renderer, call, say: (m) => said.push(m), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  let clock = 0;
  const frames = (n) => { for (let i = 0; i < n; i++) view.frame(clock += 100); };
  const labels = () => [...layer.querySelectorAll('.city-label')].filter((n) => !n.hidden).map((n) => ({ text: n.textContent, scene: n.dataset.scene ?? null }));
  return { document, layer, view, said, moving, frames, labels, state, lit: () => moving.at(-1) };
}

test('in the window a scene that is on is a lit sign over the door, written on the building\'s label and said on its card; it goes dark with the record', async () => {
  const state = recent(), ui = open3d(state), rooms = at('enterprise.planning-rooms');
  await ui.view.open(); await ui.view.readLive(); ui.frames(2);
  assert.equal(ui.layer.dataset.scenes, String(DIR.reduce((n, b) => n + shown(state, b.id, Date.now()).filter((s) => s.on).length, 0)));
  // Stand at the Planning Rooms: the sign over its door is lit in the meeting's colour and its label says why.
  ui.view.goTo(rooms); ui.frames(8);
  assert.ok(Number(ui.layer.dataset.beacons) >= 1, ui.layer.dataset.beacons + ' signs lit near here');
  const sign = ui.lit().find(([x, y, z]) => Math.abs(x - rooms.door[0]) < 0.01 && Math.abs(z - rooms.door[1]) < 0.01 && y === 3.3);
  assert.deepEqual(sign?.slice(3), [1, 0.91, 0.66], 'a warm light over the door of the Planning Rooms');
  // From above, where a building's label is in the picture: it says the scene after the name.
  ui.view.setMode('top'); ui.frames(8);
  const label = ui.labels().find((l) => l.text.startsWith(rooms.name));
  assert.deepEqual(label, { text: rooms.name + ' · meeting: Harbour', scene: 'meeting' });
  assert.ok(ui.lit().some(([x, y, z]) => Math.abs(x - rooms.door[0]) < 0.01 && Math.abs(z - rooms.door[1]) < 0.01 && y === 3.3), 'the sign is lit from above too');
  ui.view.card.show(rooms);
  assert.equal(ui.layer.querySelector('.city-card-work').textContent, 'Mara and Odo are working on Harbour.'); assert.equal(ui.layer.querySelector('.city-card-work').hidden, false);
  ui.view.card.close();
  // City Hall is told the same sentences, building by building.
  const work = ui.view.atWork();
  assert.deepEqual(work.find((w) => w.id === rooms.id), { id: rooms.id, name: rooms.name, lines: ['Mara and Odo are working on Harbour.'] });
  assert.ok(work.some((w) => w.id === 'technology.network-operations' && /failed in the last day/.test(w.lines[0])));
  // Odo stops: the next reading has no meeting, and the sign is dark and the label plain.
  state.agents[1].state = 'idle';
  await ui.view.readLive(); ui.frames(8);
  assert.equal(ui.lit().some(([x, y, z]) => Math.abs(x - rooms.door[0]) < 0.01 && Math.abs(z - rooms.door[1]) < 0.01 && y === 3.3), false);
  assert.deepEqual(ui.labels().find((l) => l.text.startsWith(rooms.name)), { text: rooms.name, scene: null });
  ui.view.card.show(rooms);
  assert.equal(ui.layer.querySelector('.city-card-work').textContent, 'No two agents are working on the same project right now.');
  // A building no scene concerns has no line on its card.
  ui.view.card.show(at('central.city-hall'));
  assert.equal(ui.layer.querySelector('.city-card-work').hidden, true);
});

test('inside a workplace the board is read out in words, and outside it is gone', async () => {
  const state = recent(), ui = open3d(state), studio = at('technology.dev-studio');
  await ui.view.open(); await ui.view.readLive();
  ui.view.enter(studio); ui.frames(3);
  const board = ui.layer.querySelector('.city-board');
  assert.equal(board.hidden, false); assert.equal(board.textContent, 'On the board: Mara 12,200 tokens in 1 task and Odo 400 tokens in 1 task.'); assert.equal(board.getAttribute('role'), 'status');
  ui.view.leave(); ui.frames(3);
  assert.equal(board.hidden, true);
  ui.view.enter(at('central.user-settings')); ui.frames(3);
  assert.equal(board.hidden, true, 'a room with no scene shows no board');
});

test('choosing an overlay colours the roofs, shows its legend in words, is saved with the view\'s settings, and City Hall says it too', async () => {
  const state = recent(), ui = open3d(state), studio = at('technology.dev-studio');
  await ui.view.open(); await ui.view.readLive();
  ui.view.goTo(studio); ui.frames(8);
  const legend = ui.layer.querySelector('.city-legend'), pick = ui.layer.querySelector('select[aria-label="Map overlay"]');
  assert.equal(legend.hidden, true); assert.equal(ui.layer.dataset.overlay, 'none');
  assert.deepEqual([...pick.querySelectorAll('option')].map((o) => o.textContent), ['Overlay: none', 'Overlay: projects', 'Overlay: infrastructure', 'Overlay: usage']);
  const roof = () => ui.lit().find(([x, y, z]) => Math.abs(x - (studio.x + studio.w / 2)) < 0.01 && Math.abs(z - (studio.z + studio.d / 2)) < 0.01 && Math.abs(y - (studio.h + 0.2)) < 0.01);
  assert.equal(roof(), undefined);
  await ui.view.setPrefs({ overlay: 'usage' }); ui.frames(8);
  assert.equal(ui.layer.dataset.overlay, 'usage'); assert.equal(legend.hidden, false);
  assert.equal(legend.querySelector('h4').textContent, 'Tokens the listed tasks used, by where the agents work');
  assert.deepEqual([...legend.querySelectorAll('li')].map((li) => li.textContent), ['Up to 3,150', 'Up to 6,300', 'Up to 9,450', 'Up to 12,600 tokens']);
  assert.equal(legend.querySelectorAll('.city-swatch').length, 4);
  assert.deepEqual(roof()?.slice(3), [1, 0.85, 0.35], 'the studio\'s roof in the strongest step');
  assert.equal([...pick.querySelectorAll('option')].find((o) => o.hasAttribute('selected')).value, 'usage');
  ui.view.card.show(studio);
  assert.match(ui.layer.querySelector('.city-card-work').textContent, /Usage overlay: 12,600 tokens: Mara 12,200 and Odo 400\./);
  ui.view.card.close();
  // Projects, then none again.
  await ui.view.setPrefs({ overlay: 'projects' }); ui.frames(8);
  assert.deepEqual([...legend.querySelectorAll('li')].map((li) => li.textContent), ['Harbour · 2 open tasks', 'Ledger · 1 open task']);
  assert.deepEqual(roof()?.slice(3), [0.5, 0.91, 1]);
  // City Hall: the scenes that are on, each with a way there, and the overlay's legend as a sentence.
  const node = (tag, text, attrs = {}) => { const n = ui.document.createElement(tag); if (text != null) n.textContent = text; for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); return n; };
  const went = [];
  const panel = await cityPanel({ node, button: (t, fn) => { const b = node('button', t, { type: 'button' }); b.addEventListener('click', fn); return b; }, row: (...k) => { const r = node('div'); r.append(...k); return r; }, box: (...k) => { const r = node('div'); r.append(...k); return r; }, text: (t) => node('p', t),
    call: async () => ({ format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } }), act: async (fn) => fn(), say() {}, hasPanel: () => true, openApp() {}, finder() {}, goRoom() {},
    city: { ...ui.view, open: async () => {}, goTo: (b) => went.push(b.id), refresh: async () => {} } });
  const box = panel.querySelector('.city-work');
  assert.ok(box, 'an "At work now" box'); assert.equal(box.querySelector('h3').textContent, 'At work now');
  const rows = [...box.querySelectorAll('li[data-scene]')];
  assert.deepEqual(rows.map((li) => li.dataset.scene), ui.view.atWork().map((w) => w.id));
  const meeting = rows.find((li) => li.dataset.scene === 'enterprise.planning-rooms');
  assert.equal(meeting.textContent.replace('Go there', ''), 'Planning Rooms · Mara and Odo are working on Harbour.');
  assert.equal(meeting.querySelector('button').getAttribute('aria-label'), 'Go to Planning Rooms in the city');
  meeting.querySelector('button').click(); await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(went, ['enterprise.planning-rooms']);
  assert.match(box.textContent, /Map overlay: Projects with open tasks, by where their agents work\. Harbour · 2 open tasks; Ledger · 1 open task\./);
  assert.equal(panel.querySelectorAll('li[data-building]').length, DIR.length, 'the directory still has one row per building');
  // A building's label keeps off the legend while one is shown.
  assert.equal(labelClear(150, 380, 1180, 700, true, false), true); assert.equal(labelClear(150, 380, 1180, 700, true, true), false);
  await ui.view.setPrefs({ overlay: 'none' }); ui.frames(8);
  assert.equal(legend.hidden, true); assert.equal(legend.textContent, ''); assert.equal(roof(), undefined);
});

test('with nothing recorded the city shows no scene anywhere, and says so in City Hall', async () => {
  const ui = open3d({ agents: [], tasks: [], projects: [], memories: 0 });
  await ui.view.open(); await ui.view.readLive(); ui.frames(8);
  assert.equal(ui.layer.dataset.scenes, '0'); assert.equal(ui.layer.dataset.beacons, '0');
  assert.deepEqual(ui.view.atWork(), []);
  assert.ok(ui.labels().every((l) => l.scene === null));
  // No harness at all (another world, or it is closed): the same, and nothing throws.
  const none = open3d(null);
  await none.view.open(); await none.view.readLive(); none.frames(4);
  assert.equal(none.layer.dataset.scenes, '0'); assert.equal(none.view.scenes(), null); assert.deepEqual(none.view.atWork(), []);
});
