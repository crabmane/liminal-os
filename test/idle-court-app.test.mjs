import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const require = createRequire(import.meta.url);
const { HarnessHub } = require('../src/harness/desktop.js');
const display = require('../src/core/display.js');
const { tempDir } = require('./tempdir.js');

// The idle scene under the app's own rule for when the desk is free (src/ui/app.mjs), not a stub:
// a waiting approval or work in hand keeps it away. The agent is a scripted test fixture.
test('Palm Court never opens over a waiting approval or a busy desk, and opens once both are over', async (t) => {
  keepGlobals(t, 'window', 'document', 'setInterval');
  const root = tempDir('liminal-court-app-');
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  let clock = 0;
  Object.defineProperty(window, 'performance', { configurable: true, value: { now: () => clock } });
  window.requestAnimationFrame = () => 1;
  window.cancelAnimationFrame = () => {};
  document.hasFocus = () => true;
  const court = document.getElementById('idle-court'), ink = new Proxy({}, { get: (_, k) => k in _ ? _[k] : () => ink, set: (o, k, v) => { o[k] = v; return true; } });
  court.showModal = () => { court.open = true; };
  court.close = () => { court.open = false; };
  Object.getPrototypeOf(document.createElement('canvas')).getContext = () => ink;
  court.querySelector('canvas').getContext = () => ink;
  court.querySelector('canvas').getBoundingClientRect = () => ({ width: 640, height: 360 });
  const ticks = [];
  globalThis.setInterval = (fn, ms) => { if (ms === 1000) ticks.push(fn); return { unref() {} }; };
  let listener = () => {}, hold = null;
  const hub = new HarnessHub({ send: (worldId, event) => listener({ worldId, event }) });
  t.after(() => hub.closeAll());
  const actions = hub.actions(() => ({ id: 'w', root, paused: false }));
  const { harness } = hub.open('w', root, { paused: false });
  const agent = harness.createAgent({ name: 'Kit', provider: { kind: 'scripted', script: [{ say: 'Writing.', tool: { name: 'write_file', arguments: { path: 'a.md', content: 'a' } } }, { say: 'Done.' }] } });
  const project = actions.harnessProjectCreate({ name: 'Garden' });
  actions.harnessTaskCreate({ projectId: project.id, agentId: agent.id, title: 'Write', goal: 'Write.' });
  const until = async (ok, label) => { for (let i = 0; i < 600; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  await until(() => harness.approvals().length === 1, 'the write waits');
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: false, events: [] };
      if (name === 'harnessProjectCreate' && hold) await hold;
      if (name === 'displayGet') { return { prefs: display.normalize({ idleMinutes: 1 }), gpu: { drawing: true } }; }
      if (name === 'cinematicGet') return { opening: false };
      if (Object.hasOwn(actions, name)) return actions[name](...args);
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: (fn) => { listener = fn; },
  };
  await import('../src/ui/app.mjs?court');
  await until(() => document.querySelector('[data-crew^="h:"][data-agent-state="approval"]'), 'the app has read the approval');
  const idleFor = (ms) => { clock += ms; for (const tick of ticks) tick(); };
  idleFor(61000);
  assert.ok(!court.open, 'not over a waiting approval');

  actions.harnessDecide(harness.approvals()[0].id, 'approved');
  await until(() => harness.tasks()[0].status === 'done' && !document.querySelector('[data-agent-state="approval"]'), 'the app has read the answer');
  // Work in hand: a press in Command Mode whose answer has not come yet.
  document.getElementById('command-open').click();
  const panel = document.getElementById('panel'), create = () => [...panel.querySelectorAll('button')].find((x) => x.textContent === 'Create project');
  await until(() => create() && panel.querySelector('[aria-label="New project name"]'), 'Command Mode');
  const name = panel.querySelector('[aria-label="New project name"]');
  name.value = 'Orchard'; name.dispatchEvent(new window.Event('input'));
  let release;
  hold = new Promise((done) => { release = done; });
  create().click();
  await new Promise((r) => setTimeout(r, 20));
  idleFor(61000);
  assert.ok(!court.open, 'not over a busy desk');
  const before = panel.querySelector('h2');
  release(); hold = null;
  await until(() => panel.querySelector('h2') !== before, 'the press was answered');
  idleFor(0);
  assert.ok(!court.open, 'the wait starts again');
  idleFor(61000);
  assert.equal(court.open, true, 'control: a free desk is given to the scene');
});
