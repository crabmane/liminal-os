import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';

// Enterprise District, phase 5a: the Model Lab screen, driven through the page's own controls over
// a real harness. Ada's model is an Ollama setting that points at a small server run by this test
// on this computer; no model runs and no prompt is sent anywhere.
test('the Model Lab shows each route, adds and removes a fallback, refuses one off this computer until allowed, and checks reachability', async t => {
  keepGlobals(t, 'window', 'document');
  const asked = [];
  const server = http.createServer((req, res) => { asked.push(req.method + ' ' + req.url); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ models: [{ name: 'qwen3:8b', model: 'qwen3:8b' }] })); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-models-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  t.after(async () => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); await new Promise(r => server.close(r)); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: true };
  // As the real window does (src/desktop/main.js): an action takes at most three arguments.
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness() {} };
  const ada = api.harnessAgentCreate({ name: 'Ada', profession: 'Engineer', provider: { kind: 'ollama', model: 'qwen3:8b', endpoint: 'http://127.0.0.1:' + server.address().port } });
  api.harnessAgentCreate({ name: 'Bot', profession: 'Scout', provider: { kind: 'scripted' } });
  await import('../src/ui/app.mjs?models');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 300; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 2000) + ' | notice: ' + notice());
  };
  const control = label => { const el = panel.querySelector('[aria-label="' + label + '"]'); assert.ok(el, 'no control named ' + label); return el; };
  const field = (label, value) => { const el = control(label); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const choose = (label, value) => {
    const el = control(label);
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="' + value + '"]').setAttribute('selected', '');
    el.dispatchEvent(new window.Event('change'));
  };
  const route = () => api.harnessModels().routes.find(r => r.agentId === ada.id);

  await until(() => document.querySelector('#district-strip [data-district="observatory"]'));
  document.querySelector('#district-strip [data-district="observatory"]').click();
  await until(() => btn('Model Lab'));
  btn('Model Lab').click();
  await until(() => btn('Check Ada’s models now'));
  assert.match(panel.textContent, /Routes \(2\)/);
  assert.match(panel.textContent, /Uses .*qwen3:8b.* · on this computerNot checked yet\./);
  assert.match(panel.textContent, /scripted \(not AI\)/);
  assert.match(panel.textContent, /A script is not a model, so there is nothing to fall back from\./);
  assert.equal(btn('Check Bot’s models now'), undefined, 'a scripted agent has no model to check');
  assert.match(panel.textContent, /Calls that moved to another model \(0\)[^]*None so far\./);
  assert.match(panel.textContent, /Uses scripted \(not AI\) · on this computerA script\. No model is used\./);

  // A local fallback is added. One off this computer is refused until the owner allows it.
  field('Ada: fallback model', 'llama3.2:3b');
  btn('Add fallback for Ada').click();
  await until(() => /Ada now falls back to 1 model\./.test(notice()));
  assert.match(panel.textContent, /Then .*llama3\.2:3b.* · on this computer/);
  choose('Ada: fallback kind', 'claude-code');
  field('Ada: fallback model', 'sonnet');
  btn('Add fallback for Ada').click();
  await until(() => /would send the task's text off it\. Say that you allow this/.test(notice()));
  assert.equal(route().fallbacks.length, 1);
  choose('Ada: fallback kind', 'claude-code');
  field('Ada: fallback model', 'sonnet');
  control('Ada: allow this fallback to send task text off this computer').checked = true;
  btn('Add fallback for Ada').click();
  await until(() => /Ada now falls back to 2 models\./.test(notice()));
  assert.deepEqual(route().fallbacks.map(p => [p.kind, p.where]), [['ollama', 'here'], ['claude-code', 'cloud']]);
  assert.match(panel.textContent, /Then .*sonnet.* · at a service on the internet/);

  // The check asks the provider on this computer which models it has, and the page shows the answer.
  btn('Check Ada’s models now').click();
  await until(() => /Reachable · Ollama is running and has qwen3:8b\./.test(panel.textContent));
  assert.match(panel.textContent, /Not asked · Not asked here\. It is tried when a task uses it\./);
  assert.equal(notice(), 'Asked 2 of 3 providers on Ada’s route; the others cannot be asked without running them. No prompt was sent.');
  assert.deepEqual([...new Set(asked)], ['GET /api/tags'], 'only the list of models was asked for');

  // A moved call, recorded as the runner records it (test/harness-models.test.js), is shown with both models and why.
  const { harness } = hub.open('w', root, { paused: true });
  const task = harness.createTask({ projectId: harness.createProject({ name: 'Garden' }).id, agentId: ada.id, title: 'Water it', goal: 'Water.' });
  harness.events.append('route.fallback', { from: 'qwen3:8b on this computer', to: 'llama3.2:3b on this computer', reason: 'Could not reach Ollama.' }, { agentId: ada.id, taskId: task.id });
  btn('Check Ada’s models now').click();
  await until(() => /Calls that moved to another model \(1\)/.test(panel.textContent));
  assert.match(panel.querySelector('.models-moved').textContent, /Ada · “Water it” · from qwen3:8b on this computer to llama3\.2:3b on this computer · Could not reach Ollama\./);

  btn('Remove Ada’s last fallback').click();
  await until(() => /Fallback removed\./.test(notice()) && route().fallbacks.length === 1);
  const s = api.harnessState();
  assert.deepEqual([s.tasks.length, s.approvals.length], [1, 0], 'the screen made no task: the one is the fixture, and no model was run');
});
