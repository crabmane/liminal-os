import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';

// Enterprise District, phase 6a: the Sales Floor screen, driven through the page's own controls
// over a real harness. The agent that drafts is scripted (not AI), so the draft is the script's.
test('the Sales Floor keeps a contact, records consent, files an agent’s draft and deletes on a second press', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-crm-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  // The world is not paused here: the hub's own runner carries the scripted task.
  const api = hub.actions(() => ({ id: 'w', root, paused: false }));
  const { harness } = hub.open('w', root, { paused: false });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: false };
  // As the real window does (src/desktop/main.js): an action takes at most three arguments.
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness() {} };
  const ada = harness.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'Dear Mara, the tide tables are ready.' }] } });
  const cy = harness.createAgent({ name: 'Cy', profession: 'Writer', provider: { kind: 'openai-compatible', model: 'big-model', endpoint: 'https://api.example.com/v1', keyEnv: 'EXAMPLE_KEY', remote: true } });
  // Eve's own model is on this computer, but her route holds a setting this build refuses (as a
  // file from another build, or one edited by hand, might).
  const eve = harness.createAgent({ name: 'Eve', profession: 'Writer', provider: { kind: 'ollama', model: 'qwen3:8b' } });
  harness.run('UPDATE agents SET fallbacks=? WHERE id=?', JSON.stringify([{ kind: 'mystery', model: 'x' }]), eve.id);
  const project = api.harnessProjectCreate({ name: 'Sales' });
  await import('../src/ui/app.mjs?crm');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 400; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 2500) + ' | notice: ' + notice());
  };
  const control = label => { const el = panel.querySelector('[aria-label="' + label + '"]'); assert.ok(el, 'no control named ' + label); return el; };
  const field = (label, value) => { const el = control(label); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const choose = (label, value) => {
    const el = control(label);
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="' + value + '"]').setAttribute('selected', '');
    el.dispatchEvent(new window.Event('change'));
  };
  const contacts = () => api.harnessCrm({}).contacts;
  const record = () => api.harnessCrmContact(contacts()[0].id);

  await until(() => document.querySelector('#district-strip [data-district="mall"]'));
  document.querySelector('#district-strip [data-district="mall"]').click();
  await until(() => btn('Sales Floor'));
  btn('Sales Floor').click();
  await until(() => btn('Save new contact'));
  assert.match(panel.textContent, /Nothing here sends anything to a contact/);
  assert.match(panel.textContent, /0 contacts · 0 open · 0 to follow up now · 0 put away/);
  assert.match(panel.textContent, /None yet\. Add one below\./);

  // A contact without a name is refused and says why; nothing is saved.
  btn('Save new contact').click();
  await until(() => /Enter the name/.test(notice()));
  assert.equal(contacts().length, 0);
  field('New contact name', 'Mara Voss'); field('New contact company', 'Harbour Charts'); field('New contact e-mail address', 'mara@example.com');
  field('New contact phone number', '+1 555 0100'); field('New contact value', '1200'); field('New contact currency', 'eur');
  field('New contact tags', 'charts; north'); field('New contact follow-up date', '2027-03-31'); field('New contact notes', 'Met at the fair.');
  btn('Save new contact').click();
  await until(() => btn('Close Mara Voss'));
  assert.deepEqual((({ name, company, email, phone, value, currency, tags, followUpAt, stage, consent }) => ({ name, company, email, phone, value, currency, tags, followUpAt, stage, consent }))(record()),
    { name: 'Mara Voss', company: 'Harbour Charts', email: 'mara@example.com', phone: '+1 555 0100', value: 1200, currency: 'EUR', tags: ['charts', 'north'], followUpAt: Date.UTC(2027, 2, 31), stage: 'lead', consent: 'unknown' });
  assert.match(panel.textContent, /1 contact · 1 open · 0 to follow up now · 0 put away/);
  assert.match(panel.textContent, /Value in EUR: open 1,200, won 0 \(your own figures, in whole units\)/);
  assert.match(panel.textContent, /Lead · consent not recorded · 1,200 EUR · follow up 2027-03-31 · tags: charts, north/);

  choose('Stage for Mara Voss', 'qualified');
  btn('Move Mara Voss').click();
  await until(() => record().stage === 'qualified' && /Stage/.test(panel.querySelector('.crm-history')?.textContent ?? ''));
  assert.match(panel.querySelector('.crm-history').textContent, /lead → qualified/);

  await until(() => btn('Record consent for Mara Voss'));
  choose('Consent for Mara Voss', 'granted'); field('Consent note for Mara Voss', 'by phone');
  btn('Record consent for Mara Voss').click();
  await until(() => record().consent === 'granted' && /granted: by phone/.test(panel.textContent));
  assert.match(notice(), /Consent recorded as granted\. Nothing was sent\./);

  await until(() => btn('Add entry for Mara Voss'));
  choose('Kind of entry for Mara Voss', 'call'); field('Entry for Mara Voss', 'Asked for a quote by Friday.');
  btn('Add entry for Mara Voss').click();
  await until(() => /Asked for a quote by Friday\./.test(panel.querySelector('.crm-history')?.textContent ?? ''));

  await until(() => btn('Save Mara Voss'));
  field('Company of Mara Voss', 'Harbour Charts Ltd'); field('Follow-up date of Mara Voss', '2027-02-31'); // a day the calendar does not have
  btn('Save Mara Voss').click();
  await until(() => /A follow-up is a date/.test(notice()));
  assert.equal(record().company, 'Harbour Charts', 'a refused change saved nothing');
  await until(() => btn('Save Mara Voss'));
  field('Company of Mara Voss', 'Harbour Charts Ltd'); field('Follow-up date of Mara Voss', '');
  btn('Save Mara Voss').click();
  await until(() => record().company === 'Harbour Charts Ltd' && record().followUpAt === null && /Harbour Charts Ltd/.test(panel.textContent));

  // An agent with a model off this computer is asked only with the owner's tick for that request.
  await until(() => btn('Ask for a draft for Mara Voss'));
  assert.match(panel.textContent, /Cy \(a model off this computer\)/);
  assert.equal(control('Allow this contact’s record to be sent off this computer for this draft').disabled, true, 'nothing to allow for an agent on this computer');
  choose('Agent for the draft for Mara Voss', cy.id);
  assert.match(panel.textContent, /This agent has a model at a service on the internet/);
  field('Request for the draft for Mara Voss', 'A short hello after the fair.');
  btn('Ask for a draft for Mara Voss').click();
  await until(() => /Cy has a model that runs off this computer/.test(notice()));
  assert.equal(api.harnessState().tasks.length, 0, 'no task was made');

  // A model setting that cannot be placed is not called "on this computer": the page says what
  // the harness will say, and leaves the choice to the owner.
  await until(() => btn('Ask for a draft for Mara Voss'));
  assert.match(panel.textContent, /Eve \(a model setting this build refuses\)/);
  choose('Agent for the draft for Mara Voss', eve.id);
  assert.match(panel.textContent, /This agent has a model setting this build refuses, so where it runs cannot be told/);
  assert.equal(control('Allow this contact’s record to be sent off this computer for this draft').disabled, false, 'the owner can allow it, or fix the setting');
  field('Request for the draft for Mara Voss', 'A short hello after the fair.');
  btn('Ask for a draft for Mara Voss').click();
  await until(() => /Eve has a model that runs off this computer/.test(notice()));
  assert.equal(api.harnessState().tasks.length, 0, 'no task was made');

  await until(() => btn('Ask for a draft for Mara Voss'));
  assert.match(control('Agent for the draft for Mara Voss').querySelector('option[value="' + ada.id + '"]').textContent, /^Ada \(scripted, not AI\)$/);
  assert.doesNotMatch(control('Agent for the draft for Mara Voss').querySelector('option[value="' + eve.id + '"]').textContent, /scripted/, 'an agent with a real model is not labelled');
  choose('Agent for the draft for Mara Voss', ada.id); choose('Project for the draft for Mara Voss', project.id);
  field('Request for the draft for Mara Voss', 'A short hello after the fair.');
  btn('Ask for a draft for Mara Voss').click();
  await until(() => record().entries.some(e => e.kind === 'draft' && e.body === 'Dear Mara, the tide tables are ready.'));
  const draft = record().entries.find(e => e.kind === 'draft');
  assert.doesNotMatch(harness.task(draft.taskId).goal, /mara@example\.com|555 0100/);
  assert.equal(api.harnessMemories({}).total, 0, 'the draft is not in shared memory');
  btn('Close Mara Voss').click();
  await until(() => btn('Open Mara Voss'));
  btn('Open Mara Voss').click();
  await until(() => /Draft by Ada \(scripted, not AI\) · task done/.test(panel.querySelector('.crm-history')?.textContent ?? ''));
  assert.match(panel.querySelector('.crm-history').textContent, /Dear Mara, the tide tables are ready\./);

  // The filter is applied by the harness; put away and brought back; deleted on the second press.
  field('Search contacts', 'nobody');
  btn('Apply filter').click();
  await until(() => /No contact matches the filter\./.test(panel.textContent));
  field('Search contacts', '');
  btn('Apply filter').click();
  await until(() => btn('Put away Mara Voss'));
  btn('Put away Mara Voss').click();
  await until(() => /0 contacts · 0 open · 0 to follow up now · 1 put away/.test(panel.textContent));
  btn('Show contacts put away').click();
  await until(() => btn('Open Mara Voss'));
  btn('Open Mara Voss').click();
  await until(() => btn('Bring back Mara Voss'));
  assert.equal(btn('Move Mara Voss'), undefined, 'a contact put away is not moved');
  btn('Bring back Mara Voss').click();
  await until(() => btn('Show contacts in use') && /None put away\./.test(panel.textContent));
  btn('Show contacts in use').click();
  await until(() => btn('Open Mara Voss'));
  btn('Open Mara Voss').click();
  await until(() => btn('Delete Mara Voss'));
  btn('Delete Mara Voss').click();
  await until(() => btn('Keep Mara Voss'));
  assert.equal(contacts().length, 1, 'the first press deletes nothing');
  btn('Delete Mara Voss and its history for good').click();
  await until(() => contacts().length === 0 && /None yet\. Add one below\./.test(panel.textContent));
  assert.match(notice(), /Deleted\. 1 task written for it keeps its own record in Command Mode\./);
});

test('a draft whose task waits for an approval is said to wait for you, not to have ended', async t => {
  const { crmPanel } = await import('../src/ui/crm-panel.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-crm-wait-'));
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const { harness } = hub.open('w', root, { paused: true });
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  const node = (tag, text, attrs = {}) => { const el = document.createElement(tag); if (text != null) el.textContent = text; for (const [k, v] of Object.entries(attrs ?? {})) el.setAttribute(k, v); return el; };
  const group = (...els) => { const d = node('div'); d.append(...els.filter(Boolean)); return d; };
  const ctx = { call: async (key, ...args) => api[key](...args), act: fn => fn(), say() {}, open() {}, node, row: group, box: group, text: s => node('p', s),
    button: (label, fn) => { const b = node('button', label); b.addEventListener('click', fn); return b; } };
  const ada = harness.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'x' }] } }), project = harness.createProject({ name: 'Sales' });
  const m = harness.crm.add({ name: 'Mara Voss' });
  const { taskId } = harness.crm.draft(m.id, { agentId: ada.id, projectId: project.id, ask: 'A hello.' });
  let el = await crmPanel(ctx);
  await [...el.querySelectorAll('button')].find(b => b.textContent.includes('Mara Voss')).dispatchEvent(new document.defaultView.Event('click'));
  const history = async () => { el = await crmPanel(ctx); return el.querySelector('.crm-history')?.textContent ?? ''; };
  assert.match(await history(), /Draft by Ada \(scripted, not AI\) · task queuedNot written yet: the task is queued\./);
  harness.setStatus(taskId, 'running'); harness.setStatus(taskId, 'approval');
  assert.match(await history(), /Not written yet: the task waits for your approval\./);
  harness.finish(taskId, 'failed', { error: 'x' });
  assert.match(await history(), /The task ended without a report\./);
});
