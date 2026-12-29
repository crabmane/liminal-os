import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';

// Enterprise District, phase 1b: the Executive Headquarters screen, driven through the page's own
// controls over a real harness. No model is used.
test('Executive Headquarters founds the organization, then writes, edits, archives and restores its records from the window', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-hq-'));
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
  const dept = api.harnessDepartmentCreate({ name: 'Charts' });
  await import('../src/ui/app.mjs?hq');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 200; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 1500) + ' | notice: ' + notice());
  };
  const control = label => { const el = panel.querySelector('[aria-label="' + label + '"]'); assert.ok(el, 'no control named ' + label); return el; };
  const field = (label, value) => { const el = control(label); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const choose = (label, value) => {
    const el = control(label);
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="' + value + '"]').setAttribute('selected', '');
    el.dispatchEvent(new window.Event('change'));
  };

  // Reached from a menu, with no walking.
  await until(() => btn('Executive Headquarters'));
  btn('Executive Headquarters').click();
  await until(() => btn('Found organization'));
  assert.match(panel.textContent, /This world has no organization yet/);
  assert.equal(btn('Found organization').disabled, true, 'nothing to found until it has a name');
  field('Organization name', 'Tidewater Works');
  field('Mission', 'Make tide tables people can trust.');
  field('Tagline', 'Slow and exact');
  choose('Emblem', 'harbor');
  btn('Found organization').click();
  await until(() => btn('Save profile'));
  const org = api.harnessOrg();
  assert.deepEqual([org.name, org.mission, org.identity], ['Tidewater Works', 'Make tide tables people can trust.', { tagline: 'Slow and exact', emblem: 'harbor' }]);
  assert.match(panel.textContent, /Tidewater Works/);
  assert.match(panel.textContent, /0 agent\(s\) · 1 department\(s\) · 0 project\(s\)/, 'the counts are the harness\'s own');
  assert.match(panel.textContent, /does not measure these yet/);
  assert.match(panel.textContent, /does not pause work yet/);
  // Every field, button and disclosure on the page, by the name a person or a screen reader meets.
  const names = () => [...[...panel.querySelectorAll('[aria-label]')].map(el => el.getAttribute('aria-label')), ...[...panel.querySelectorAll('button, summary')].map(el => el.textContent)];
  const distinct = (why) => { const all = names(); assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), [], why); };
  distinct('every control has its own name');

  field('New kpi title', 'On time');
  field('New kpi Target', '95');
  field('New kpi Unit', '%');
  choose('New kpi department', dept.id);
  btn('Save new kpi').click();
  await until(() => btn('Archive On time'));
  const kpi = api.harnessOrg().records[0];
  assert.deepEqual([kpi.kind, kpi.data, kpi.departmentId], ['kpi', { target: 95, unit: '%' }, dept.id]);
  assert.match(panel.textContent, /Target: 95 · Unit: % · Department: Charts/);
  assert.match(panel.textContent, /KPIs \(1\)/);

  // The harness refuses; the page says why and keeps nothing.
  field('New budget title', 'Monthly');
  field('New budget Amount, in minor units such as cents', '500');
  btn('Save new budget').click();
  await until(() => /together with its currency/.test(notice()));
  assert.equal(api.harnessOrg().records.length, 1);

  field('On time: Current value', '91');
  field('On time: Read on', '2026-12-20');
  btn('Save On time').click();
  await until(() => api.harnessOrg().records[0].revision === 2 && /Current value: 91/.test(panel.textContent));
  assert.deepEqual(api.harnessOrg().records[0].data, { target: 95, unit: '%', current: 91, asOf: '2026-12-20' });

  field('Organization name', 'Tidewater & Sons');
  btn('Save profile').click();
  await until(() => api.harnessOrg().name === 'Tidewater & Sons' && /Tidewater & Sons/.test(panel.textContent));
  assert.equal(api.harnessOrg().id, org.id, 'renaming keeps the same organization');

  btn('Archive On time').click();
  await until(() => btn('Restore On time'));
  assert.deepEqual([api.harnessOrg().records.length, api.harnessOrg().archived.length], [0, 1]);
  btn('Restore On time').click();
  await until(() => btn('Archive On time'));
  assert.deepEqual([api.harnessOrg().records.length, api.harnessOrg().archived.length], [1, 0]);

  // Records may share a title, within a kind and across kinds. Their controls still get names of their own.
  api.harnessOrgRecordAdd({ kind: 'kpi', title: 'On time', data: { target: 1 } });
  api.harnessOrgRecordAdd({ kind: 'policy', title: 'On time' });
  btn('Save profile').click(); // nothing to save; the page is drawn again from the harness
  const mark = r => r.title + ' (' + r.id.slice(0, 6) + ')', twins = api.harnessOrg().records;
  await until(() => twins.every(r => btn('Archive ' + mark(r))));
  distinct('records that share a title do not share a control name');
  assert.ok(twins.every(r => control(mark(r) + ': title')) && [...panel.querySelectorAll('summary')].some(s => s.textContent === 'Edit ' + mark(twins[0])));

  // A click made from what the page read earlier is refused once the record has moved on.
  const now = api.harnessOrg().records[0];
  api.harnessOrgRecordUpdate(now.id, { body: 'Changed from elsewhere.' }, now.revision);
  btn('Archive ' + mark(now)).click();
  await until(() => /changed since you opened it/.test(notice()));
  assert.equal(api.harnessOrg().records.length, 3);

  const s = api.harnessState();
  assert.deepEqual([s.agents.length, s.tasks.length, s.approvals.length], [0, 0, 0], 'the screen hired no one and started nothing');
  const types = hub.open('w', root).harness.events.list({ limit: 1000 }).map(e => e.type).filter(x => x.startsWith('org.'));
  assert.deepEqual(types, ['org.created', 'org.record.saved', 'org.record.saved', 'org.updated', 'org.record.archived', 'org.record.archived', 'org.record.saved', 'org.record.saved', 'org.record.saved']);
});
