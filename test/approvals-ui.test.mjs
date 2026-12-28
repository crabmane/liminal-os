import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';

// Enterprise District, phase 4b: the Approval Office screen over a real harness and a real runner.
// The two agents are scripted (not AI): each asks to write one file, which needs an approval.
test('the Approval Office shows what waits, and approving or denying there decides that one call', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-approvals-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  // The world is not paused here: the hub's own runner carries the scripted tasks.
  const api = hub.actions(() => ({ id: 'w', root, paused: false }));
  const { harness } = hub.open('w', root, { paused: false });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: false };
  // As the real window does (src/desktop/main.js): an action takes at most three arguments.
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness() {} };
  const writer = (name, file) => harness.createAgent({ name, profession: 'Engineer', provider: { kind: 'scripted', script: [{ tool: { name: 'write_file', arguments: { path: file, content: 'Low tide at six.' } } }, { say: 'Wrote ' + file + '.' }] } });
  const ada = writer('Ada', 'notes.md'), bo = writer('Bo', 'table.md');
  const project = api.harnessProjectCreate({ name: 'Garden' });
  const first = api.harnessTaskCreate({ projectId: project.id, agentId: ada.id, title: 'Field note', goal: 'Write notes.md' });
  const second = api.harnessTaskCreate({ projectId: project.id, agentId: bo.id, title: 'Tide table', goal: 'Write table.md' });
  await import('../src/ui/app.mjs?approvals');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 400; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 1800) + ' | notice: ' + notice());
  };
  await until(() => api.harnessApprovalOffice().calls === 2);

  await until(() => document.querySelector('#district-strip [data-district="nexus"]'));
  document.querySelector('#district-strip [data-district="nexus"]').click();
  await until(() => btn('Approval Office'));
  btn('Approval Office').click();
  await until(() => btn('Approve Ada’s write file') && btn('Deny Bo’s write file'));
  assert.match(panel.textContent, /Waiting for you \(2\)/);
  assert.match(panel.textContent, /Ada wants to write file/);
  assert.match(panel.textContent, /This changes a file or a record · task “Field note” in Garden · autonomy level 5 · waiting /);
  assert.match(panel.textContent, /notes\.md/);
  assert.match(panel.textContent, /Nothing has been decided yet\./);
  const all = [...panel.querySelectorAll('button')].map(b => b.textContent);
  assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), [], 'no two buttons share a name');

  // Approving one call writes that one file; the other still waits.
  btn('Approve Ada’s write file').click();
  await until(() => api.harnessTask(first.id).task.status === 'done');
  assert.equal(fs.readFileSync(path.join(harness.project(project.id).workspace, 'notes.md'), 'utf8'), 'Low tide at six.');
  assert.equal(fs.existsSync(path.join(harness.project(project.id).workspace, 'table.md')), false);
  await until(() => /Waiting for you \(1\)/.test(panel.textContent) && !btn('Approve Ada’s write file'));
  btn('Deny Bo’s write file').click();
  await until(() => /Denied\. The agent is told\./.test(notice()) && /Waiting for you \(0\)/.test(panel.textContent));
  await until(() => ['done', 'failed'].includes(api.harnessTask(second.id).task.status));
  assert.equal(fs.existsSync(path.join(harness.project(project.id).workspace, 'table.md')), false, 'the denied write did not happen');
  btn('Open Command Mode').click();
  await until(() => !panel.querySelector('section.approvals'));
  document.querySelector('#district-strip [data-district="nexus"]').click();
  await until(() => btn('Approval Office'));
  btn('Approval Office').click();
  await until(() => /Decided \(2\)/.test(panel.textContent));
  assert.match(panel.textContent, /Approved and carried out · Ada · write file · task “Field note”/);
  assert.match(panel.textContent, /Denied · Bo · write file · task “Tide table”/);
  assert.match(panel.textContent, /Nothing is waiting\./);
});
