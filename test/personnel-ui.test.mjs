import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';

// Enterprise District, phase 2a: the personnel file inside the HR Department, driven through the
// page's own controls over a real harness. The lead here uses the scripted provider (not AI).
test('the HR Department shows a personnel file: title, reviews, counted experience and a rank that unlocks only with verified work', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-personnel-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: true };
  window.mall = { call: async (key, ...args) => key === 'summary' ? { ...summary } : api[key](...args), onUpdate() {}, onHarness() {} };
  const lead = api.harnessAgentCreate({ name: 'Atlas', profession: 'Architect', provider: { kind: 'scripted' } });
  await import('../src/ui/app.mjs?personnel');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 200; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 1200) + ' | notice: ' + notice());
  };
  const field = (label, value) => { const el = panel.querySelector('[aria-label="' + label + '"]'); assert.ok(el, label); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const file = () => api.harnessPersonnel().files[lead.id];
  const before = JSON.stringify(api.harnessState().agents.find(a => a.id === lead.id));

  await until(() => document.querySelector('#district-strip [data-district="residential"]'));
  document.querySelector('#district-strip [data-district="residential"]').click();
  await until(() => btn('HR Department'));
  btn('HR Department').click();
  await until(() => btn('Promote Atlas to Junior Associate'));
  const box = () => panel.querySelector('[data-personnel="' + lead.id + '"]');
  assert.match(box().textContent, /Personnel file · Intern · 0 experience/);
  assert.match(box().textContent, /They change no tool, approval, budget or permission\./);
  assert.equal(btn('Promote Atlas to Junior Associate').disabled, true, 'no rank before the work supports it');
  assert.equal(btn('Move Atlas down to Intern'), undefined);

  field('Job title for Atlas', 'Chief Architect');
  btn('Save title for Atlas').click();
  await until(() => file().title === 'Chief Architect' && /Chief Architect · Intern/.test(box().textContent));

  for (let i = 1; i <= 4; i++) {
    field('Review note for Atlas', 'Good plan ' + i);
    btn('Commend Atlas').click();
    await until(() => file().reviews.length === i && new RegExp(i * 15 + ' experience').test(box().textContent));
  }
  assert.match(box().textContent, /This supports Junior Associate\. Associate needs 90 more\./);
  assert.equal(btn('Promote Atlas to Junior Associate').disabled, false);
  btn('Promote Atlas to Junior Associate').click();
  await until(() => file().rank.index === 1 && btn('Move Atlas down to Intern'));
  assert.match(notice(), /Atlas is now Junior Associate\. Nothing else changed\./);
  assert.equal(btn('Promote Atlas to Associate').disabled, true, 'the next rank waits for more verified work');

  field('Review note for Atlas', 'Dates go first.');
  btn('Correct Atlas').click();
  await until(() => file().reviews.length === 5 && /corrected · Dates go first\./.test(box().textContent));
  assert.equal(file().xp.total, 60, 'a correction adds no experience');

  // How far the agent may go: the owner's own controls, each naming what it sets.
  assert.match(box().textContent, /Autonomy level 5: Delegation\./);
  const level = panel.querySelector('[aria-label="Autonomy level for Atlas"]');
  level.querySelector('option[selected]')?.removeAttribute('selected');
  level.querySelector('option[value="1"]').setAttribute('selected', '');
  btn('Set level for Atlas').click();
  await until(() => file().autonomy.level === 1 && /Autonomy level 1: Research and recommendations\./.test(box().textContent));
  assert.equal(file().rank.index, 1, 'changing the level leaves the rank alone');
  btn('Suspend Atlas').click();
  await until(() => file().autonomy.suspended && btn('Reinstate Atlas'));
  assert.match(box().textContent, /Suspended: no new task is given and none queued is started\./);
  assert.throws(() => api.harnessProjectCreate({ name: 'P' }) && api.harnessTaskCreate({ agentId: lead.id, projectId: api.harnessState().projects[0].id, title: 'T', goal: 'G' }), /Atlas is suspended/);
  btn('Reinstate Atlas').click();
  await until(() => !file().autonomy.suspended && btn('Suspend Atlas'));

  assert.equal(JSON.stringify(api.harnessState().agents.find(a => a.id === lead.id)), before, 'the agent the rest of the app sees is unchanged');
  const s = api.harnessState();
  assert.deepEqual([s.tasks.length, s.approvals.length], [0, 0]);

  const project=s.projects[0];
  const task=api.harnessTaskCreate({agentId:lead.id,projectId:project.id,title:'A reviewed task',goal:'Test feedback'});
  await api.harnessCancel(task.id);
  // A normal panel action updates the existing view with the persisted task choices.
  btn('Save title for Atlas').click();
  await until(()=>panel.querySelector('[aria-label="Review task for Atlas"] option[value="'+task.id+'"]'));
  const chooser=panel.querySelector('[aria-label="Review task for Atlas"]');
  chooser.querySelector('option[selected]')?.removeAttribute('selected');
  chooser.querySelector('option[value="'+task.id+'"]').setAttribute('selected','');
  field('Review note for Atlas','Keep the test report.');
  btn('Correct Atlas').click();
  await until(()=>file().reviews.some(r=>r.taskId===task.id&&r.note==='Keep the test report.')&&/Task: A reviewed task/.test(box().textContent));
  assert.equal(file().xp.total,60);
  assert.match(box().textContent,/Task: A reviewed task/);
  const earlier=[...box().querySelectorAll('summary')].find(el=>el.textContent.startsWith('Earlier reviews for Atlas'));
  assert.ok(earlier,'older feedback can be opened');
});
