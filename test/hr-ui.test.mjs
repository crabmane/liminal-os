import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';

test('Residential HR desk hires, assigns, confirms firing and rehires on the actual colony map', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-hr-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: true };
  window.mall = {
    call: async (key, ...args) => key === 'summary' ? { ...summary } : api[key](...args),
    onUpdate() {}, onHarness() {},
  };
  const lead = api.harnessAgentCreate({ name: 'Atlas', profession: 'Architect', provider: { kind: 'scripted' } });
  api.harnessProjectCreate({ name: 'Archive Wing' });
  await import('../src/ui/app.mjs?hr');
  const panel = document.getElementById('panel');
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 200; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent + document.getElementById('notice').textContent);
  };
  const pawn = id => document.querySelector('[data-colony-crew="h:' + id + '"]');
  await until(() => pawn(lead.id));
  document.querySelector('#district-strip [data-district="residential"]').click();
  btn('HR Department').click();
  await until(() => btn('Hire sub-agent'));
  assert.match(panel.querySelector('[aria-label="Lead agent"]').textContent,/0 team open/);
  assert.match(panel.querySelector('[data-hr-workload]').textContent,/Recorded open tasks: 0 for lead; 0 for 0 active direct report/);
  const preset = panel.querySelector('[aria-label="Hiring role template"]');
  for (const opt of preset.querySelectorAll('option[selected]')) opt.removeAttribute('selected');
  preset.querySelector('option[value="researcher"]').setAttribute('selected','');
  assert.equal(preset.value,'researcher');
  preset.dispatchEvent(new window.Event('change'));
  assert.match(panel.textContent, /Compare local research sources/);
  assert.equal(api.harnessState().agents.length, 1);
  const name = panel.querySelector('[aria-label="Sub-agent name"]');
  name.value = 'Ren';
  name.dispatchEvent(new window.Event('input'));
  btn('Hire sub-agent').click();
  await until(() => btn('Fire Ren'));
  const hire = api.harnessState().agents.find(a => a.name === 'Ren');
  assert.ok(pawn(hire.id));
  assert.equal(hire.profession, 'Oracle');
  assert.equal(api.harnessClasses().members.find(m=>m.agentId===hire.id).classId,'researcher');
  assert.match(panel.textContent, /scripted \(not AI\)/);
  btn('Assign task').click();
  await until(() => btn('Queue task'));
  assert.equal(panel.querySelector('[aria-label="Task agent"]').value, hire.id);
  btn('HR Department').click();
  await until(() => btn('Fire Ren'));
  btn('Fire Ren').click();
  await until(() => btn('Keep Ren'));
  btn('Keep Ren').click();
  assert.equal(api.harnessState().agents.length, 2);
  btn('Fire Ren').click();
  await until(() => btn('Confirm firing'));
  btn('Confirm firing').click();
  await until(() => btn('Rehire Ren'));
  assert.equal(pawn(hire.id), null);
  assert.ok(pawn(lead.id));
  btn('Rehire Ren').click();
  await until(() => btn('Fire Ren'));
  assert.ok(pawn(hire.id));
});
