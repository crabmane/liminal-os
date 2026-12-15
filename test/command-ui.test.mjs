import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { avatarSprite, stamp } from '../src/ui/sprites.mjs';

const require = createRequire(import.meta.url);
const { HarnessHub } = require('../src/harness/desktop.js');
const { PARTS } = require('../src/harness/avatar.js');

test('every avatar part combination draws inside the sprite grid with a colour for every pixel', () => {
  for (const body of PARTS.body) for (const hair of PARTS.hair) for (const accessory of PARTS.accessory) {
    const s = avatarSprite({ body, hair, accessory, skin: PARTS.skin[2], hairColor: PARTS.hairColor[3], outfit: PARTS.outfit[1] });
    assert.equal(s.rows.length, 18);
    for (const row of s.rows) { assert.equal(row.length, 14, `${hair}/${accessory}`); for (const c of row) if (c !== '.') assert.ok(s.colors[c], `${hair}/${accessory} colour ${c}`); }
    assert.ok(stamp(s, 0, 0).length > 4);
  }
  assert.equal(avatarSprite({ body: 'robot' }).colors.e, '#7cf3ff', 'robots have lit eyes');
  assert.equal(avatarSprite({ outfit: 'url(javascript:1)' }).colors.J, '#1fa39a', 'only hex colours reach the SVG');
});

// The whole loop from the window: a scripted crew (labelled, no model) is created, given a task,
// asks to write, waits for the user, and finishes, with the floor and roster following real state.
test('Command Mode creates a crew, queues a task, shows the approval and the avatars follow harness state', async (t) => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-cmd-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  let listener = () => {};
  const hub = new HarnessHub({ send: (worldId, event) => listener({ worldId, event }) });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const actions = hub.actions(() => ({ id: 'w1', root, paused: false }));
  const calls = [];
  window.mall = {
    call: async (name, ...args) => {
      calls.push(name);
      if (name === 'summary') return { worldId: 'w1', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: false, events: [] };
      if (Object.hasOwn(actions, name)) return actions[name](...args);
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: (fn) => { listener = fn; },
  };
  await import('../src/ui/app.mjs?command');
  const until = async (ok, label) => { for (let i = 0; i < 300; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const panel = document.getElementById('panel');
  const btn = (text) => [...panel.querySelectorAll('button')].find((b) => b.textContent === text);
  const field = (label, value) => { const el = panel.querySelector(`[aria-label="${label}"]`); el.value = value; el.dispatchEvent(new window.Event('input')); };
  // An action re-renders the whole panel when it is done; wait for that before the next click.
  const acted = async (fn, label) => { const h = panel.querySelector('h2'); fn(); await until(() => panel.querySelector('h2') !== h, label); };
  const choose = (label, value) => {
    const sel = panel.querySelector(`[aria-label="${label}"]`);
    sel.querySelector('option[selected]')?.removeAttribute('selected');
    sel.querySelector(`option[value="${value}"]`).selected = true;
    sel.dispatchEvent(new window.Event('change'));
  };

  document.getElementById('command-open').click();
  await until(() => /No agents yet/.test(panel.textContent), 'empty Command Mode');
  assert.match(panel.textContent, /^Command Mode · AI agents/);
  assert.match(panel.textContent, /Every write, and every call to a plugin tool, waits for your approval/);
  await acted(() => choose('Starter crew provider', 'scripted'), 'provider picked');
  assert.equal(panel.querySelector('[aria-label="Starter crew model"]'), null, 'scripted needs no model');
  await acted(() => btn('Create starter crew').click(), 'crew created');
  await until(() => document.querySelector('[aria-label="Open Command Mode for Rivet"]'), 'crew in the roster');
  assert.match(document.getElementById('crew-roster').textContent, /Rivet.*Engineer · AI agent · idle · scripted, not AI/);
  assert.equal(document.querySelectorAll('[data-crew^="h:"]').length, 3, 'three avatars on the floor');
  assert.equal(document.querySelectorAll('[data-crew^="h:"] [data-sprite="avatar"]').length, 3);
  assert.doesNotMatch(document.body.textContent, /#\d/);

  // Customize Rivet's look from the roster.
  await acted(() => document.querySelector('[aria-label="Open Command Mode for Rivet"]').click(), 'Rivet selected');
  await until(() => /Customize Rivet/.test(panel.textContent), 'avatar editor');
  await acted(() => choose('Rivet hair', 'spiky'), 'hair picked');
  await acted(() => btn('Save look').click(), 'look saved');
  assert.equal(actions.harnessState().agents.find((a) => a.name === 'Rivet').avatar.hair, 'spiky');

  field('New project name', 'Moon garden');
  await acted(() => btn('Create project').click(), 'project created');
  await until(() => panel.querySelector('[aria-label="Task goal"]'), 'task form');
  choose('Task agent', actions.harnessState().agents.find((a) => a.name === 'Rivet').id);
  field('Task title', 'Start a log');
  field('Task goal', 'Write the colony log.');
  await acted(() => btn('Queue task').click(), 'task queued');
  await until(() => btn('Approve this write'), 'approval shown live');
  assert.match(panel.textContent, /Rivet wants to write file/);
  assert.match(panel.textContent, /colony-log\.md/);
  const rivet = document.querySelector('[data-crew^="h:"][data-agent-state="approval"]');
  assert.ok(rivet, 'the waiting agent shows the approval state on the floor');
  assert.equal(rivet.getAttribute('data-status'), 'review');
  await acted(() => btn('Approve this write').click(), 'approved');
  await until(() => actions.harnessState().tasks[0].status === 'done', 'task finishes');
  await until(() => /Start a log · Rivet · done/.test(panel.textContent), 'task shown done');
  assert.match(panel.textContent, /scripted step \(not AI\)/);
  const project = actions.harnessState().projects[0];
  assert.ok(fs.existsSync(path.join(root, 'harness', 'workspaces', project.folder, 'colony-log.md')));
  assert.ok(!calls.includes('staffSummary'), 'no storefront, no Staff Tower call');
});

// M5 management from the window: departments, a priority on each task, the task board with its
// filters and the usage table, all read from the harness. Dispatch is stopped so tasks stay queued.
test('Command Mode manages departments, task priority, the task board and usage', async (t) => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-board-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub({ send: () => {} });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const actions = hub.actions(() => ({ id: 'w2', root, paused: true }));
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w2', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: true, events: [] };
      if (Object.hasOwn(actions, name)) return actions[name](...args);
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: () => {},
  };
  await import('../src/ui/app.mjs?board');
  const until = async (ok, label) => { for (let i = 0; i < 300; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const panel = document.getElementById('panel');
  const btn = (text, scope = panel) => [...scope.querySelectorAll('button')].find((b) => b.textContent === text);
  const field = (label, value) => { const el = panel.querySelector(`[aria-label="${label}"]`); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const acted = async (fn, label) => { const h = panel.querySelector('h2'); fn(); await until(() => panel.querySelector('h2') !== h, label); };
  const choose = (label, value) => {
    const sel = panel.querySelector(`[aria-label="${label}"]`);
    sel.querySelector('option[selected]')?.removeAttribute('selected');
    sel.querySelector(`option[value="${value}"]`).selected = true;
    sel.dispatchEvent(new window.Event('change'));
  };
  const queued = () => [...panel.querySelectorAll('[data-column="queued"] [data-task]')].map((li) => li.textContent.split(' · ')[0]);

  actions.harnessStarter({ kind: 'scripted' });
  const id = (name) => actions.harnessState().agents.find((a) => a.name === name).id;
  document.getElementById('command-open').click();
  await until(() => /No departments yet/.test(panel.textContent), 'departments section');
  field('New department name', 'Builders');
  await acted(() => btn('Create department').click(), 'department created');
  await until(() => panel.querySelector('[data-department]'), 'department listed');
  await acted(() => document.querySelector('[aria-label="Open Command Mode for Rivet"]').click(), 'Rivet selected');
  await until(() => panel.querySelector('[aria-label="Rivet department"]'), 'department picker');
  const builders = actions.harnessState().departments[0].id;
  await acted(() => choose('Rivet department', builders), 'Rivet assigned');
  assert.equal(actions.harnessState().agents.find((a) => a.name === 'Rivet').departmentId, builders);
  await until(() => /Builders · Rivet/.test(panel.textContent), 'members shown');

  field('New project name', 'Moon garden');
  await acted(() => btn('Create project').click(), 'project created');
  await until(() => panel.querySelector('[aria-label="Task goal"]'), 'task form');
  const queue = async (agent, title, priority) => {
    choose('Task agent', id(agent));
    if (priority) choose('Task priority', priority);
    field('Task title', title);
    field('Task goal', 'Write the colony log.');
    await acted(() => btn('Queue task').click(), title + ' queued');
  };
  await queue('Rivet', 'Fence repair', 'low');
  await queue('Vesper', 'Storm shelter', 'high');
  await queue('Lumen', 'Star chart');
  await until(() => panel.querySelector('[data-column="queued"]'), 'board');
  assert.match(panel.textContent, /Dispatch is stopped/);
  assert.deepEqual(queued(), ['Storm shelter', 'Star chart', 'Fence repair'], 'highest priority first');
  assert.match(panel.querySelector('[data-column="queued"] h4').textContent, /Queued \(3\)/);

  await acted(() => choose('Priority for Fence repair', 'high'), 'priority raised');
  assert.equal(actions.harnessState().tasks.find((x) => x.title === 'Fence repair').priority, 'high');
  await until(() => queued()[2] !== 'Fence repair', 'board reordered');
  assert.deepEqual(queued().slice(0, 2).sort(), ['Fence repair', 'Storm shelter']);

  await acted(() => choose('Board department', builders), 'board filtered');
  assert.deepEqual(queued(), ['Fence repair'], 'only the Builders department');
  const rows = [...panel.querySelectorAll('table.usage tr')].map((tr) => [...tr.children].map((c) => c.textContent));
  assert.deepEqual(rows.find((r) => r[0] === 'Rivet').slice(1, 5), ['1', '0', '0', '1']);
  assert.deepEqual(rows.find((r) => r[0] === 'Department Builders').slice(1, 2), ['1']);
  assert.deepEqual(rows.find((r) => r[0] === 'No department').slice(1, 2), ['2']);

  await acted(() => btn('Remove', panel.querySelector('[data-department]')).click(), 'department removed');
  assert.equal(actions.harnessState().departments.length, 0);
  assert.equal(actions.harnessState().agents.find((a) => a.name === 'Rivet').departmentId, null);
  await until(() => queued().length === 3, 'filter dropped with the department');
  // accept-ui reads the first "#<number>" on the page as a receipt id; the board and usage add none.
  assert.doesNotMatch(panel.querySelector('.task-board').textContent + panel.querySelector('table.usage').textContent, /#\d/);
});
