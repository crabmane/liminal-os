import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const require = createRequire(import.meta.url);
const { HarnessHub } = require('../src/harness/desktop.js');
const providers = require('../src/harness/providers');
const { tempDir } = require('./tempdir.js');

// Two agents wait for the owner at once, and the usage table is read after real runs. The model is
// a stand-in function handed to the real runner (a test fixture, not inference).
test('Command Mode names each waiting write after its agent, and shows done, failed, tokens and model time from the record', async (t) => {
  keepGlobals(t, 'window', 'document');
  const root = tempDir('liminal-approvals-');
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  let listener = () => {};
  const chat = async (config, { messages }) => {
    await new Promise((r) => setTimeout(r, 120));
    if (config.model === 'broken:1b') throw Error('The stand-in model failed.');
    const wrote = messages.some((m) => m.role === 'tool');
    return { text: wrote ? 'Done.' : 'Writing.', model: config.model, usage: { input: 100, output: 20, estimated: false },
      toolCalls: wrote ? [] : [{ id: 'c1', name: 'write_file', arguments: { path: config.model.replace(':', '-') + '.md', content: 'log' } }] };
  };
  const hub = new HarnessHub({ send: (worldId, event) => listener({ worldId, event }), chat });
  t.after(() => hub.closeAll());
  const actions = hub.actions(() => ({ id: 'w', root, paused: false }));
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: false, events: [] };
      if (Object.hasOwn(actions, name)) return actions[name](...args);
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: (fn) => { listener = fn; },
  };
  const { harness } = hub.open('w', root, { paused: false });
  const project = actions.harnessProjectCreate({ name: 'Moon garden' });
  const [kit, june, moss] = [['Kit', 'kit:1b'], ['June', 'june:1b'], ['Moss', 'broken:1b']]
    .map(([name, model]) => harness.createAgent({ name, provider: providers.validate({ kind: 'ollama', model }) }));
  await import('../src/ui/app.mjs?approvals-names');
  const until = async (ok, label) => { for (let i = 0; i < 600; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const panel = document.getElementById('panel');
  document.getElementById('command-open').click();
  for (const a of [kit, june, moss]) actions.harnessTaskCreate({ projectId: project.id, agentId: a.id, title: a.name + ' log', goal: 'Write the log.' });
  const waiting = (start) => [...panel.querySelectorAll('button')].filter((b) => b.getAttribute('aria-label')?.startsWith(start));
  await until(() => waiting('Approve this write').length === 2, 'two writes wait');
  assert.deepEqual(waiting('Approve this write').map((b) => b.getAttribute('aria-label')).sort(), ['Approve this write: June', 'Approve this write: Kit']);
  assert.deepEqual(waiting('Deny').map((b) => b.getAttribute('aria-label')).sort(), ['Deny: June', 'Deny: Kit']);
  assert.deepEqual(waiting('Deny').map((b) => b.textContent), ['Deny', 'Deny'], 'the visible words stay short');

  // The name answers its own agent's write.
  waiting('Approve this write: June')[0].click();
  await until(() => harness.tasks().find((x) => x.agentId === june.id).status === 'done', 'June finishes');
  assert.equal(harness.tasks().find((x) => x.agentId === kit.id).status, 'approval', 'Kit still waits');
  await until(() => waiting('Approve this write').length === 1, 'one left');
  waiting('Approve this write: Kit')[0].click();
  await until(() => harness.tasks().every((x) => ['done', 'failed'].includes(x.status)), 'all settle');

  const row = (name) => [...panel.querySelectorAll('table.usage tr')].map((tr) => [...tr.children].map((c) => c.textContent)).find((r) => r[0] === name);
  await until(() => row('Kit')?.[2] === '1' && row('June')?.[2] === '1' && row('Moss')?.[3] === '1', 'usage table follows');
  // Who, Tasks, Done, Stopped, Open, Tokens in, Tokens out, Model time
  for (const name of ['Kit', 'June']) {
    assert.deepEqual(row(name).slice(1, 7), ['1', '1', '0', '0', '200', '40'], name);
    assert.ok(parseFloat(row(name)[7]) > 0, name + ' model time: ' + row(name)[7]);
  }
  assert.deepEqual(row('Moss').slice(1, 5), ['1', '0', '1', '0']);
});
