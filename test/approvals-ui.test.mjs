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
  // Ada has two tasks of one title that both wait on the same tool; Bo has one. A waiting task leaves its agent free for the next.
  const first = api.harnessTaskCreate({ projectId: project.id, agentId: ada.id, title: 'Field note', goal: 'Write notes.md' });
  await new Promise(r => setTimeout(r, 5));
  const again = api.harnessTaskCreate({ projectId: project.id, agentId: ada.id, title: 'Field note', goal: 'Write notes.md once more' });
  const second = api.harnessTaskCreate({ projectId: project.id, agentId: bo.id, title: 'Tide table', goal: 'Write table.md' });
  await import('../src/ui/app.mjs?approvals');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 400; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 1800) + ' | notice: ' + notice());
  };
  await until(() => api.harnessApprovalOffice().calls === 3);
  const waiting = task => api.harnessApprovalOffice().items.find(x => x.taskId === task.id);
  const older = waiting(first), newer = waiting(again);
  const nameOf = x => 'Ada’s write file in “Field note” (' + x.id.slice(0, 8) + ')';
  const file = name => path.join(harness.project(project.id).workspace, name);

  await until(() => document.querySelector('#district-strip [data-district="nexus"]'));
  document.querySelector('#district-strip [data-district="nexus"]').click();
  await until(() => btn('Approval Office'));
  btn('Approval Office').click();
  // Two requests that read the same each carry their own id; one that reads like no other needs none.
  await until(() => btn('Approve ' + nameOf(older)) && btn('Approve ' + nameOf(newer)) && btn('Deny Bo’s write file in “Tide table”'));
  assert.match(panel.textContent, /Waiting for you \(3\)/);
  assert.match(panel.textContent, /Ada wants to write file/);
  assert.match(panel.textContent, /This changes a file or a record · task “Field note” in Garden · autonomy level 5 · waiting /);
  assert.match(panel.textContent, /notes\.md/);
  assert.match(panel.textContent, /Nothing has been decided yet\./);
  const all = [...panel.querySelectorAll('button')].map(b => b.textContent);
  assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), [], 'no two buttons share a name');

  // The newer of the two is denied first. A press decides the call its name says: the older one
  // still waits, under the same name as before, and nothing was written.
  btn('Deny ' + nameOf(newer)).click();
  await until(() => /Denied\. The agent is told\./.test(notice()) && /Waiting for you \(2\)/.test(panel.textContent));
  await until(() => ['done', 'failed'].includes(api.harnessTask(again.id).task.status));
  assert.equal(api.harnessTask(first.id).task.status, 'approval', 'the older call still waits for its own decision');
  assert.equal(fs.existsSync(file('notes.md')), false, 'the denied write did not happen, and the other was not approved by it');
  assert.ok(btn('Approve ' + nameOf(older)), 'the request that still waits kept its name');
  assert.equal(btn('Approve ' + nameOf(newer)), undefined);
  assert.equal(btn('Approve Ada’s write file in “Field note”'), undefined, 'and no shorter name passed to it');

  // Approving one call writes that one file; Bo's still waits.
  btn('Approve ' + nameOf(older)).click();
  await until(() => api.harnessTask(first.id).task.status === 'done');
  assert.equal(fs.readFileSync(file('notes.md'), 'utf8'), 'Low tide at six.');
  assert.equal(fs.existsSync(file('table.md')), false);
  await until(() => /Waiting for you \(1\)/.test(panel.textContent) && !btn('Approve ' + nameOf(older)));
  btn('Deny Bo’s write file in “Tide table”').click();
  await until(() => /Waiting for you \(0\)/.test(panel.textContent));
  await until(() => ['done', 'failed'].includes(api.harnessTask(second.id).task.status));
  assert.equal(fs.existsSync(file('table.md')), false, 'the denied write did not happen');
  btn('Open Command Mode').click();
  await until(() => !panel.querySelector('section.approvals'));
  document.querySelector('#district-strip [data-district="nexus"]').click();
  await until(() => btn('Approval Office'));
  btn('Approval Office').click();
  await until(() => /Decided \(3\)/.test(panel.textContent));
  assert.match(panel.textContent, /Approved and carried out · Ada · write file · task “Field note”/);
  assert.match(panel.textContent, /Denied · Ada · write file · task “Field note”/);
  assert.match(panel.textContent, /Denied · Bo · write file · task “Tide table”/);
  assert.match(panel.textContent, /Nothing is waiting\./);
});
