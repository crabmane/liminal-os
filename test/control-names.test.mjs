import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { HarnessHub } from '../src/harness/desktop.js';
import { namer, nameAll } from '../src/ui/names.mjs';
import { hqPanel } from '../src/ui/hq-panel.mjs';
import { academyPanel } from '../src/ui/academy-panel.mjs';
import { treasuryPanel } from '../src/ui/treasury-panel.mjs';

// Enterprise District: a control's name points at one record for as long as that record exists.
// Each screen is drawn by its own module over a real harness; only the page helpers (node, button,
// row, text, box) are the test's own, so a press goes to the real action with the real id.

const heard = (s) => String(s).replace(/\s+/g, ' ').trim().toLowerCase();
const pause = () => new Promise((r) => setTimeout(r, 3)); // records made in order, never in one millisecond

function stage(t, prefix) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  const node = (tag, text, attrs = {}) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const group = (...els) => { const d = node('div'); d.append(...els.filter(Boolean)); return d; };
  const ctx = { call: async (key, ...args) => api[key](...args), act: (fn) => fn(), say() {}, open() {}, node,
    button: (label, fn) => { const b = node('button', label); b.addEventListener('click', fn); return b; },
    row: group, box: group, text: (s) => node('p', s) };
  const draw = async (panel) => {
    const el = await panel(ctx);
    const names = [...el.querySelectorAll('button, summary')].map((b) => b.textContent)
      .concat([...el.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label')));
    const said = names.map(heard);
    assert.deepEqual(said.filter((n, i) => said.indexOf(n) !== i), [], 'no two controls on the screen are heard the same');
    return { names, has: (name) => names.includes(name),
      press: async (name) => { const b = [...el.querySelectorAll('button')].filter((x) => x.textContent === name); assert.equal(b.length, 1, name); await b[0].dispatchEvent(new document.defaultView.Event('click')); await pause(); } };
  };
  return { api, draw };
}

test('names are given in the order records were made, heard as they are said, and never a reserved one', () => {
  const give = namer(['profile']);
  assert.deepEqual(['On time', 'on  TIME', 'On time (2)', 'profile', ' Profile '].map(give), ['On time', 'on TIME (2)', 'On time (2) (2)', 'profile (2)', 'Profile (3)']);
  const a = { id: 'b', title: 'Safety', createdAt: 1 }, b = { id: 'a', title: 'Safety', createdAt: 2 }, c = { id: 'c', title: 'Safety', createdAt: 2 };
  // The same names whatever order the lists arrive in, and whatever else joined later.
  for (const list of [[a, b, c], [c, b, a], [b, a, c]]) assert.deepEqual([...nameAll(list)], [['b', 'Safety'], ['a', 'Safety (2)'], ['c', 'Safety (3)']]);
  assert.equal(nameAll([b, a]).get('a'), 'Safety (2)');
});

test('at headquarters a name stays with its record through archiving, and never repeats one of the page\'s own', async (t) => {
  const { api, draw } = stage(t, 'liminal-names-hq-');
  api.harnessOrgFound({ name: 'Tidewater Works' });
  const add = async (kind, title) => { const r = api.harnessOrgRecordAdd({ kind, title, data: kind === 'kpi' ? { target: 95, unit: '%' } : {} }); await pause(); return r; };
  // A brand record sorts before a KPI on the page, but it was made later.
  const first = await add('kpi', 'On time'), second = await add('kpi', 'On time'), spaced = await add('kpi', 'On  time');
  const brand = await add('brand', 'On time'), own = await add('policy', 'profile'), form = await add('policy', 'new kpi');
  const active = () => api.harnessOrg().records.map((r) => r.id);

  let page = await draw(hqPanel);
  for (const name of ['Archive On time', 'Archive On time (2)', 'Archive On time (3)', 'Archive On time (4)', 'Edit profile', 'Edit profile (2)', 'Save new kpi', 'Save new kpi (2)']) assert.ok(page.has(name), name);
  await page.press('Archive On time');
  assert.ok(!active().includes(first.id) && active().includes(second.id), 'the oldest record holds the plain name');

  page = await draw(hqPanel);
  assert.ok(page.has('Restore On time') && page.has('Archive On time (2)') && !page.has('Archive On time'), 'archiving one record moved no name to another');
  await page.press('Archive On time (2)');
  assert.ok(!active().includes(second.id) && active().includes(spaced.id) && active().includes(brand.id));
  await page.press('Archive On time (4)');
  assert.ok(!active().includes(brand.id), 'a record that sorts first on the page did not take an older record\'s name');

  // A newer record with the same title takes the next number; the older ones keep theirs.
  const late = await add('objective', 'On time');
  page = await draw(hqPanel);
  for (const name of ['Restore On time', 'Restore On time (2)', 'Archive On time (3)', 'Restore On time (4)', 'Archive On time (5)']) assert.ok(page.has(name), name);
  await page.press('Archive On time (5)');
  assert.ok(!active().includes(late.id) && active().includes(spaced.id) && active().includes(own.id) && active().includes(form.id));
});

test('in the Academy a name stays with its instruction and its correction', async (t) => {
  const { api, draw } = stage(t, 'liminal-names-academy-');
  const atlas = api.harnessAgentCreate({ name: 'Atlas', profession: 'Architect', provider: { kind: 'scripted' } });
  const write = async (title) => { const x = api.harnessAcademyAdd({ scope: 'colony', ownerId: null, kind: 'instruction', title, body: 'Start every note with the date.' }); await pause(); return x; };
  const older = await write('Dates first'), newer = await write('Dates first'), own = await write('instruction');
  const note = async (text) => { const r = api.harnessPersonnelReview(atlas.id, { rating: 'corrected', note: text }); await pause(); return r; };
  await note('Use metric units.'); await note('Name the source.'); await note('Keep it short.');
  const book = () => api.harnessAcademy();
  const corrections = () => [...book().corrections].sort((a, b) => a.at - b.at);

  let page = await draw(academyPanel);
  for (const name of ['Retire Dates first', 'Retire Dates first (2)', 'Save instruction', 'Save instruction (2)',
    'Make this a standing instruction for Atlas', 'Make this a standing instruction for Atlas (2)', 'Make this a standing instruction for Atlas (3)']) assert.ok(page.has(name), name);
  await page.press('Retire Dates first');
  assert.deepEqual(book().retired.map((x) => x.id), [older.id], 'the older instruction holds the plain name');
  await page.press('Make this a standing instruction for Atlas');
  assert.ok(corrections()[0].instructionId && !corrections()[1].instructionId && !corrections()[2].instructionId, 'the oldest correction holds the plain name');

  page = await draw(academyPanel);
  assert.ok(page.has('Switch on Dates first') && page.has('Retire Dates first (2)') && !page.has('Retire Dates first'), 'retiring one instruction moved no name to another');
  assert.ok(!page.has('Make this a standing instruction for Atlas') && page.has('Make this a standing instruction for Atlas (2)') && page.has('Make this a standing instruction for Atlas (3)'),
    'a used correction left the other two their names');
  await page.press('Make this a standing instruction for Atlas (3)');
  assert.ok(corrections()[2].instructionId && !corrections()[1].instructionId);
  await page.press('Retire Dates first (2)');
  assert.deepEqual(book().retired.map((x) => x.id).sort(), [older.id, newer.id].sort());

  page = await draw(academyPanel);
  assert.ok(page.has('Switch on Dates first') && page.has('Switch on Dates first (2)'), 'two retired instructions of one title are told apart');
  await page.press('Switch on Dates first (2)');
  assert.deepEqual(book().retired.map((x) => x.id), [older.id]);
  assert.ok(book().instructions.some((x) => x.id === own.id));
});

test('in the Treasury a limit is named by its owner and its period, whatever other limits exist', async (t) => {
  const { api, draw } = stage(t, 'liminal-names-treasury-');
  const atlas = api.harnessAgentCreate({ name: 'Atlas', profession: 'Architect', provider: { kind: 'scripted' } });
  const limit = (scope, ownerId, period) => api.harnessTreasuryLimit({ scope, ownerId, period, tokens: 1000 });
  limit('organization', null, 'day'); const month = limit('organization', null, 'month'); limit('agent', atlas.id, 'day'); limit('agent', atlas.id, 'total');
  const kept = () => api.harnessTreasury().limits.map((l) => l.id);

  let page = await draw(treasuryPanel);
  for (const name of ['Remove limit for The organization, each day', 'Remove limit for The organization, each month', 'Save limit for agent: Atlas, each day', 'Tokens for agent: Atlas, in total']) assert.ok(page.has(name), name);
  assert.deepEqual(page.names.filter((n) => /\(\d+\)/.test(n)), [], 'no limit is numbered: owner and period already say which it is');
  await page.press('Remove limit for The organization, each month');
  assert.ok(!kept().includes(month.id) && kept().length === 3);
  page = await draw(treasuryPanel);
  assert.ok(page.has('Remove limit for The organization, each day') && !page.has('Remove limit for The organization, each month'));
});
