import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const require = createRequire(import.meta.url);
const { HarnessHub } = require('../src/harness/desktop.js');
const { join, WorkerNode } = require('../src/harness/worker.js');

// The Relay Tower from the window: open the link on this computer, make a join code, a real worker
// joins with it and comes online, an agent is set to run on it, and the worker is revoked.
test('Relay Tower opens the link, enrolls a real worker, routes an agent to it and revokes it', async (t) => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-relay-ui-'));
  const wdir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-relay-worker-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  let listener = () => {};
  const hub = new HarnessHub({ send: (worldId, event) => listener({ worldId, event }) });
  let node = null;
  t.after(() => { node?.stop(); hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(wdir, { recursive: true, force: true }); });
  const actions = hub.actions(() => ({ id: 'w1', root, paused: false }));
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w1', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: false, events: [] };
      if (name === 'harnessWorkersListenNetwork') throw Error('network listen is the main process');
      if (Object.hasOwn(actions, name)) return actions[name](...args);
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: (fn) => { listener = fn; },
  };
  await import('../src/ui/app.mjs?relay');
  const until = async (ok, label) => { for (let i = 0; i < 400; i++) { const v = ok(); if (v) return v; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const panel = document.getElementById('panel');
  const btn = (text) => [...panel.querySelectorAll('button')].find((b) => b.textContent === text);
  const field = (label, value) => { const el = panel.querySelector(`[aria-label="${label}"]`); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const acted = async (fn, label) => { const h = panel.querySelector('h2'); fn(); await until(() => panel.querySelector('h2') !== h, label); };
  const choose = (label, value) => {
    const sel = panel.querySelector(`[aria-label="${label}"]`);
    sel.querySelector('option[selected]')?.removeAttribute('selected');
    sel.querySelector(`option[value="${value}"]`).selected = true;
    sel.dispatchEvent(new window.Event('change'));
  };

  // The app opens on the colony map, where the Relay Tower is the Hypernet Transit Hub's tool.
  const stop = await until(() => document.querySelector('#district-strip [data-district="hypernet"]'), 'district directory');
  stop.click();
  await until(() => btn('Relay Tower'), 'the district console');
  assert.match(panel.querySelector('h2').textContent, /12 Hypernet Transit Hub/);
  btn('Relay Tower').click();
  await until(() => panel.querySelector('.relay-link'), 'relay opened');
  assert.match(panel.textContent, /^Relay Tower · worker machines/);
  assert.match(panel.textContent, /Workers never run tools, read files or answer approvals/);
  assert.equal(panel.querySelector('.relay-link').getAttribute('data-listening'), 'no');
  assert.match(panel.textContent, /Open the worker link first/);
  assert.equal(btn('Make a join code'), undefined, 'no join code while the link is off');

  field('Worker link port', '0');
  await acted(() => btn('Open the link').click(), 'link opened');
  assert.equal(panel.querySelector('.relay-link').getAttribute('data-listening'), 'yes');
  assert.match(panel.textContent, /Open on 127\.0\.0\.1:\d+ \(this computer only\)\. 0 of 0 enrolled workers online/);

  await acted(() => btn('Make a join code').click(), 'code made');
  const line = panel.querySelector('.relay-code').textContent;
  assert.match(line, /^liminal-worker join LW1\.[A-Za-z0-9_-]+$/);
  assert.match(panel.textContent, /within 10 minutes \(until \d{1,2}:\d{2}/, 'expiry time is shown');
  await join(line.split(' ').pop(), { dir: wdir, name: 'ui-pi' });
  node = new WorkerNode({ dir: wdir, discover: async () => ({ needs: ['model:scripted', 'model:ollama'], models: ['qwen3:8b'] }), backoffMs: 20 });
  node.start();
  await until(() => actions.harnessWorkers().online === 1, 'worker online');

  await acted(() => btn('Hide the code').click(), 'code hidden');
  const card = panel.querySelector('.relay-card');
  assert.equal(card.getAttribute('data-online'), 'yes');
  assert.match(card.textContent, /ui-pi · online/);
  assert.match(card.textContent, /offers the scripted demo, Ollama · Ollama models: qwen3:8b/);
  assert.match(card.textContent, /connected \d{1,2}:\d{2}/, 'connection time is shown');

  // Reuse this already established disposable authenticated loopback link
  // to exercise the new read-only capacity surface. No new enrollment,
  // socket connection, worker dispatch, model, or key lookup is requested.
  document.getElementById('desktop-open').click();
  (await until(() => panel.querySelector('[data-launch-app="workerCapacity"]'), 'worker capacity launcher')).click();
  await until(() => btn('Read registered worker capacity'), 'capacity panel');
  choose('Worker provider class','scripted');
  btn('Read registered worker capacity').click();
  await until(() => panel.textContent.includes('1 unreserved of 1 configured slots'), 'real loopback worker capacity');
  assert.match(panel.textContent,/1 matching fresh live links/);
  assert.match(panel.textContent,/Scripted demo \(not AI\)/);
  assert.doesNotMatch(panel.textContent,/ui-pi|qwen3:8b|127\.0\.0\.1|LW1\./);
  assert.equal(actions.harnessWorkers().jobs.length,0,'capacity preview did not dispatch a job');

  // Command Mode offers the worker as a place to run an agent's model.
  document.getElementById('command-open').click();
  await until(() => /No agents yet/.test(panel.textContent), 'Command Mode');
  assert.match(panel.textContent, /Open the Relay Tower \(1 worker online\)/);
  await acted(() => choose('Starter crew provider', 'scripted'), 'scripted');
  const runsOn = panel.querySelector('[aria-label="Starter crew runs on"]');
  assert.deepEqual([...runsOn.querySelectorAll('option')].map((o) => o.textContent), ['This computer', 'Any worker (Relay Tower)', 'Worker ui-pi']);
  await acted(() => choose('Starter crew runs on', 'any'), 'any worker');
  await acted(() => btn('Create starter crew').click(), 'crew created');
  const agents = actions.harnessState().agents;
  assert.equal(agents.length, 3);
  for (const a of agents) assert.match(a.providerLabel, /on any worker/);
  await acted(() => choose('New agent provider', 'openai-compatible'), 'openai picked');
  assert.equal(panel.querySelector('[aria-label="New agent runs on"]'), null, 'an OpenAI-compatible server never runs on a worker');

  // Revoke from the tower: the worker is cut off and stops for good.
  let fatal = false;
  node.onFatal = () => { fatal = true; };
  [...panel.querySelectorAll('button')].find((b) => b.textContent.startsWith('Open the Relay Tower')).click();
  await until(() => panel.querySelector('.relay-card'), 'back to relay');
  await acted(() => btn('Revoke…').click(), 'confirm shown');
  await acted(() => btn('Revoke ui-pi').click(), 'revoked');
  assert.equal(panel.querySelector('.relay-card').getAttribute('data-status'), 'revoked');
  assert.match(panel.textContent, /Its key no longer works/);
  await until(() => fatal, 'worker gives up after revoke');
  const revokedCapacity=actions.harnessWorkerCapacity('w1','scripted');
  assert.equal(revokedCapacity.active,0);assert.equal(revokedCapacity.fresh,0);assert.equal(revokedCapacity.free,0);
  await acted(() => btn('Remove from the list').click(), 'forgotten');
  assert.match(panel.textContent, /No workers enrolled yet/);
  await acted(() => btn('Turn the link off').click(), 'link off');
  assert.equal(panel.querySelector('.relay-link').getAttribute('data-listening'), 'no');
});
