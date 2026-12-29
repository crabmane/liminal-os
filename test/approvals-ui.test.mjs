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
  assert.match(panel.textContent, /Ada \(scripted, not AI\) wants to write file/);
  assert.match(panel.textContent, /This changes a file or a record · task “Field note” in Garden · autonomy level 5 · waiting /);
  assert.match(panel.textContent, /notes\.md/);
  assert.match(panel.textContent, /Nothing has been decided yet\./);
  const all = [...panel.querySelectorAll('button')].map(b => b.textContent);
  assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), [], 'no two buttons share a name');

  // Bo's request, the last in the queue, is approved first. A press decides the call its name
  // says, wherever it stands: that one file is written, and the two before it still wait.
  btn('Approve Bo’s write file in “Tide table”').click();
  await until(() => api.harnessTask(second.id).task.status === 'done');
  assert.equal(fs.readFileSync(file('table.md'), 'utf8'), 'Low tide at six.');
  assert.deepEqual([api.harnessTask(first.id).task.status, api.harnessTask(again.id).task.status, fs.existsSync(file('notes.md'))], ['approval', 'approval', false], 'approving the last request approved no other');
  await until(() => /Waiting for you \(2\)/.test(panel.textContent) && btn('Approve ' + nameOf(older)) && btn('Approve ' + nameOf(newer)));

  // The newer of the two is denied next. The older one still waits, under the same name as
  // before, and nothing was written.
  btn('Deny ' + nameOf(newer)).click();
  await until(() => /Denied\. The agent is told\./.test(notice()) && /Waiting for you \(1\)/.test(panel.textContent));
  await until(() => ['done', 'failed'].includes(api.harnessTask(again.id).task.status));
  assert.equal(api.harnessTask(first.id).task.status, 'approval', 'the older call still waits for its own decision');
  assert.equal(fs.existsSync(file('notes.md')), false, 'the denied write did not happen, and the other was not approved by it');
  assert.ok(btn('Approve ' + nameOf(older)), 'the request that still waits kept its name');
  assert.equal(btn('Approve ' + nameOf(newer)), undefined);
  assert.equal(btn('Approve Ada’s write file in “Field note”'), undefined, 'and no shorter name passed to it');

  // Approving the call that is left writes its file.
  btn('Approve ' + nameOf(older)).click();
  await until(() => api.harnessTask(first.id).task.status === 'done');
  assert.equal(fs.readFileSync(file('notes.md'), 'utf8'), 'Low tide at six.');
  await until(() => /Waiting for you \(0\)/.test(panel.textContent));
  btn('Open Command Mode').click();
  await until(() => !panel.querySelector('section.approvals'));
  document.querySelector('#district-strip [data-district="nexus"]').click();
  await until(() => btn('Approval Office'));
  btn('Approval Office').click();
  await until(() => /Decided \(3\)/.test(panel.textContent));
  assert.match(panel.textContent, /Approved and carried out · Ada \(scripted, not AI\) · write file · task “Field note”/);
  assert.match(panel.textContent, /Denied · Ada \(scripted, not AI\) · write file · task “Field note”/);
  assert.match(panel.textContent, /Approved and carried out · Bo \(scripted, not AI\) · write file · task “Tide table”/);
  assert.match(panel.textContent, /Nothing is waiting\./);
});

// Two approval steps of one workflow run may share a title. Each button still names one step.
test('two steps of one run that read the same are told apart by their own step ids, and a press decides the step it names', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-approval-steps-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  const api = hub.actions(() => ({ id: 'w', root, paused: false }));
  const { harness } = hub.open('w', root, { paused: false });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: false };
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness() {} };
  const project = api.harnessProjectCreate({ name: 'Garden' });
  const flow = harness.automation.create({ name: 'Nightly release', projectId: project.id, enabled: true, steps: [
    { id: 'legal', kind: 'approval', title: 'Sign-off', prompt: 'Has legal read it?' },
    { id: 'money', kind: 'approval', title: 'Sign-off', prompt: 'Is the budget agreed?' }] });
  const run = api.harnessWorkflowRun(flow.id);
  await import('../src/ui/app.mjs?approval-steps');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 400; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 1800) + ' | notice: ' + notice());
  };
  const waiting = () => api.harnessApprovalOffice().items.filter(x => x.kind === 'step').map(x => x.stepId).sort();
  await until(() => waiting().length === 2);
  await until(() => document.querySelector('#district-strip [data-district="nexus"]'));
  document.querySelector('#district-strip [data-district="nexus"]').click();
  await until(() => btn('Approval Office'));
  btn('Approval Office').click();
  await until(() => btn('Approve Nightly release · Sign-off (step legal)') && btn('Approve Nightly release · Sign-off (step money)'));
  const all = [...panel.querySelectorAll('button')].map(b => b.textContent);
  assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), [], 'no two buttons share a name');
  assert.ok(btn('Deny Nightly release · Sign-off (step legal)') && btn('Deny Nightly release · Sign-off (step money)'));
  assert.match(panel.textContent, /Has legal read it\?/);
  assert.match(panel.textContent, /Is the budget agreed\?/);

  // The second of the two is approved: the first still waits, under the name it had.
  btn('Approve Nightly release · Sign-off (step money)').click();
  await until(() => /Approved\. The workflow goes on\./.test(notice()) && /Waiting for you \(1\)/.test(panel.textContent));
  assert.deepEqual(waiting(), ['legal']);
  const steps = () => Object.fromEntries(harness.all('SELECT step_id, status FROM workflow_steps WHERE run_id=?', run.id).map(s => [s.step_id, s.status]));
  assert.deepEqual(steps(), { legal: 'waiting', money: 'done' });
  assert.ok(btn('Deny Nightly release · Sign-off (step legal)'), 'the step that still waits kept its name');
  btn('Deny Nightly release · Sign-off (step legal)').click();
  await until(() => /Waiting for you \(0\)/.test(panel.textContent));
  assert.equal(steps().legal !== 'waiting' && steps().money === 'done', true);
});

test('a file write longer than its summary is read whole on the page before it is decided', async t => {
  const { approvalsPanel } = await import('../src/ui/approvals-panel.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-approvals-whole-'));
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: false }));
  const { harness } = hub.open('w', root, { paused: false });
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  const node = (tag, text, attrs = {}) => { const el = document.createElement(tag); if (text != null) el.textContent = text; for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
  const group = (...els) => { const d = node('div'); d.append(...els.filter(Boolean)); return d; };
  const said = [];
  const ctx = { call: async (key, ...args) => api[key](...args), act: fn => fn(), say(m) { said.push(m); }, open() {}, node,
    button: (label, fn) => { const b = node('button', label); b.addEventListener('click', fn); return b; }, row: group, box: group, text: s => node('p', s) };
  const long = Array.from({ length: 80 }, (_, i) => 'Line ' + (i + 1) + ' of the page.').join('\n') + '\nThe last line.';
  const ada = harness.createAgent({ name: 'Ada', provider: { kind: 'scripted', script: [{ tool: { name: 'write_file', arguments: { path: 'page.html', content: long } } }, { say: 'Done.' }] } });
  const project = api.harnessProjectCreate({ name: 'Quay' });
  api.harnessTaskCreate({ projectId: project.id, agentId: ada.id, title: 'Page', goal: 'Write the page.' });
  for (let i = 0; i < 400 && api.harnessApprovalOffice().calls !== 1; i++) await new Promise(r => setTimeout(r, 5));
  const name = 'Ada’s write file in “Page”';
  const press = async (el, label) => { const b = [...el.querySelectorAll('button')].filter(x => x.textContent === label); assert.equal(b.length, 1, label); await b[0].dispatchEvent(new document.defaultView.Event('click')); await new Promise(r => setTimeout(r, 5)); };
  let page = await approvalsPanel(ctx);
  assert.match(page.textContent, /These are the first 600 of \d+ characters\. Read the whole file before you approve/);
  assert.equal(page.textContent.includes('The last line.'), false, 'the summary alone does not hold the end of the file');
  assert.equal(page.querySelector('pre.approvals-whole'), null);
  await press(page, 'Read all of ' + name);
  page = await approvalsPanel(ctx);
  assert.equal(page.querySelector('pre.approvals-whole').textContent, long, 'the whole file, exactly as the call holds it');
  assert.match(page.textContent, /The whole file, \d+ characters, to be written to page\.html:/);
  assert.equal(api.harnessApprovalOffice().calls, 1, 'reading decided nothing');
  await press(page, 'Fold away all of ' + name);
  page = await approvalsPanel(ctx);
  assert.equal(page.querySelector('pre.approvals-whole'), null);
  await press(page, 'Approve ' + name);
  assert.equal(said.at(-1), 'Approved. The agent goes on with that one call.');
});
