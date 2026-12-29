import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { avatarSprite, stamp } from '../src/ui/sprites.mjs';
import { commandPanel } from '../src/ui/command-panel.mjs';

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
  await until(() => document.querySelector('[aria-label="Open Command Mode for Kit"]'), 'crew in the roster');
  assert.match(document.getElementById('crew-roster').textContent, /Kit.*Engineer · AI agent · idle · scripted, not AI/);
  assert.equal(document.querySelectorAll('[data-crew^="h:"]').length, 3, 'three avatars on the floor');
  assert.equal(document.querySelectorAll('[data-crew^="h:"] [data-sprite="avatar"]').length, 3);
  assert.doesNotMatch(document.body.textContent, /#\d/);

  // Customize Kit's look from the roster.
  await acted(() => document.querySelector('[aria-label="Open Command Mode for Kit"]').click(), 'Kit selected');
  await until(() => /Customize Kit/.test(panel.textContent), 'avatar editor');
  await acted(() => choose('Kit hair', 'spiky'), 'hair picked');
  await acted(() => btn('Save look').click(), 'look saved');
  assert.equal(actions.harnessState().agents.find((a) => a.name === 'Kit').avatar.hair, 'spiky');

  field('New project name', 'Moon garden');
  await acted(() => btn('Create project').click(), 'project created');
  await until(() => panel.querySelector('[aria-label="Task goal"]'), 'task form');
  choose('Task agent', actions.harnessState().agents.find((a) => a.name === 'Kit').id);
  field('Task title', 'Start a log');
  field('Task goal', 'Write the colony log.');
  await acted(() => btn('Queue task').click(), 'task queued');
  await until(() => btn('Approve this write'), 'approval shown live');
  assert.match(panel.textContent, /Kit wants to write file/);
  assert.match(panel.textContent, /colony-log\.md/);
  const rivet = document.querySelector('[data-crew^="h:"][data-agent-state="approval"]');
  assert.ok(rivet, 'the waiting agent shows the approval state on the floor');
  assert.equal(rivet.getAttribute('data-status'), 'review');
  await acted(() => btn('Approve this write').click(), 'approved');
  await until(() => actions.harnessState().tasks[0].status === 'done', 'task finishes');
  await until(() => /Start a log · Kit · done/.test(panel.textContent), 'task shown done');
  assert.match(panel.textContent, /scripted step \(not AI\)/);
  await until(() => /Treasury · historical usage/.test(panel.textContent), 'historical ledger visible');
  const ledger=panel.querySelector('table.treasury');
  assert.match(ledger.textContent,/No department at dispatch/);
  assert.deepEqual([...ledger.querySelectorAll('tr')].find(r=>r.textContent.startsWith('No department')).children[4].textContent,'3');
  assert.match(panel.textContent,/Cost is not known/);
  const project = actions.harnessState().projects[0];
  assert.ok(fs.existsSync(path.join(root, 'harness', 'workspaces', project.folder, 'colony-log.md')));
  assert.ok(!calls.includes('staffSummary'), 'no storefront, no Staff Tower call');
});

test('Command Mode says when the runner waits because the disk takes no writes', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-cmd-'));
  const hub = new HarnessHub({ send: () => {} });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const actions = hub.actions(() => ({ id: 'w1', root, paused: false }));
  const { harness, runner } = hub.open('w1', root);
  const agent = harness.createAgent({ name: 'Ada', provider: { kind: 'scripted', script: [{ say: 'Done.' }] } });
  const project = harness.createProject({ name: 'Garden' });
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  const node = (tag, text, attrs = {}) => { const el = document.createElement(tag); if (text != null) el.textContent = text; for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
  const group = (...els) => { const d = node('div'); d.append(...els); return d; };
  const page = async () => (await commandPanel({ call: async (name, ...args) => actions[name](...args), act() {}, say() {}, open() {}, node, button: (label) => node('button', label), row: group, box: group, text: (s) => node('p', s) })).textContent;
  assert.doesNotMatch(await page(), /could not save/);
  harness.createTask({ projectId: project.id, agentId: agent.id, title: 'T', goal: 'G' });
  harness.db.exec('PRAGMA query_only=1');
  runner.schedule();
  await new Promise((resolve) => setImmediate(resolve));
  const said = await page();
  harness.db.exec('PRAGMA query_only=0');
  assert.match(said, /This world could not save to its database \(attempt to write a readonly database\)\. What was about to start waits, and is tried again every few seconds\./);
});
