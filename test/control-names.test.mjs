import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { awaitPassedCheck } from './check-fixture.mjs';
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
const marked = (title, record) => title + ' (' + record.id.slice(0, 6) + ')';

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

test('a name is the title, with a mark of the record\'s own only where two share it, and never a reserved one', () => {
  const give = namer(['profile']);
  assert.deepEqual(['On time', 'on  TIME', 'On time (2)', 'profile', ' Profile '].map(give), ['On time', 'on TIME (2)', 'On time (2) (2)', 'profile (2)', 'Profile (3)']);
  const a = { id: 'aaaaaa-1', title: 'Safety' }, b = { id: 'bbbbbb-2', title: 'safety ' }, c = { id: 'cccccc-3', title: 'Doors' };
  const names = (list) => Object.fromEntries(nameAll(list));
  for (const list of [[a, b, c], [c, b, a]]) assert.deepEqual(names(list), { 'aaaaaa-1': 'Safety (aaaaaa)', 'bbbbbb-2': 'safety (bbbbbb)', 'cccccc-3': 'Doors' });
  // Removing one never gives the other the name it had.
  assert.deepEqual(names([b, c]), { 'bbbbbb-2': 'safety', 'cccccc-3': 'Doors' });
  assert.equal(nameAll([c], { reserved: ['doors'] }).get(c.id), 'Doors (cccccc)');
  // Ids that begin alike are written whole, and a title that reads like a marked name keeps it.
  assert.deepEqual([...nameAll([{ id: 'step-1', title: 'Go' }, { id: 'step-2', title: 'Go' }]).values()], ['Go (step-1)', 'Go (step-2)']);
  assert.equal(nameAll([a, b, { id: 'z', title: 'Safety (aaaaaa)' }]).get('z'), 'Safety (aaaaaa)');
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
  for (const name of [first, second, spaced, brand].map((r) => 'Archive ' + marked('On time', r))) assert.ok(page.has(name), name);
  for (const name of ['Edit profile', 'Edit ' + marked('profile', own), 'Save new kpi', 'Save ' + marked('new kpi', form)]) assert.ok(page.has(name), name);
  await page.press('Archive ' + marked('On time', first));
  assert.ok(!active().includes(first.id) && active().includes(second.id));

  page = await draw(hqPanel);
  assert.ok(page.has('Restore ' + marked('On time', first)) && page.has('Archive ' + marked('On time', second)) && !page.has('Archive ' + marked('On time', first)), 'archiving one record moved no name to another');
  await page.press('Archive ' + marked('On time', second));
  assert.ok(!active().includes(second.id) && active().includes(spaced.id) && active().includes(brand.id));
  await page.press('Archive ' + marked('On time', brand));
  assert.ok(!active().includes(brand.id));

  // A newer record with the same title has a mark of its own; the older ones keep theirs.
  const late = await add('objective', 'On time');
  page = await draw(hqPanel);
  for (const name of ['Restore ' + marked('On time', first), 'Restore ' + marked('On time', second), 'Archive ' + marked('On time', spaced), 'Restore ' + marked('On time', brand), 'Archive ' + marked('On time', late)]) assert.ok(page.has(name), name);
  await page.press('Archive ' + marked('On time', late));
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

  const [one, two, three] = corrections().map((c) => 'Make this a standing instruction for Atlas (' + String(c.reviewId).slice(0, 6) + ')');
  let page = await draw(academyPanel);
  for (const name of ['Retire ' + marked('Dates first', older), 'Retire ' + marked('Dates first', newer), 'Save instruction', 'Save ' + marked('instruction', own), one, two, three]) assert.ok(page.has(name), name);
  await page.press('Retire ' + marked('Dates first', older));
  assert.deepEqual(book().retired.map((x) => x.id), [older.id]);
  await page.press(one);
  assert.ok(corrections()[0].instructionId && !corrections()[1].instructionId && !corrections()[2].instructionId, 'each correction has its own name');

  page = await draw(academyPanel);
  assert.ok(page.has('Switch on ' + marked('Dates first', older)) && page.has('Retire ' + marked('Dates first', newer)) && !page.has('Retire ' + marked('Dates first', older)), 'retiring one instruction moved no name to another');
  assert.ok(!page.has(one) && page.has(two) && page.has(three), 'a used correction left the other two their names');
  await page.press(three);
  assert.ok(corrections()[2].instructionId && !corrections()[1].instructionId);
  await page.press('Retire ' + marked('Dates first', newer));
  assert.deepEqual(book().retired.map((x) => x.id).sort(), [older.id, newer.id].sort());

  page = await draw(academyPanel);
  await page.press('Switch on ' + marked('Dates first', newer));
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

// Every panel of the console, the world list and the programs of the room's PC: no two enabled
// controls on one of them are heard by the same name. Each is drawn by its own module over real
// records, several of each kind and alike in title wherever the app allows that. The page helpers are
// the only stand-ins, with the few readings only Electron can give (the server room, comfort and
// presence settings, the health check).

const require = createRequire(import.meta.url);
const { tempDir } = require('./tempdir.js');
const { Mall } = require('../src/core/shift.js');
const { Workflows } = require('../src/core/workflows.js');
const { WorkflowGraphs, DEMO } = require('../src/core/workflow-graph.js');
const { StaffDesk } = require('../src/core/staff.js');
const { Colony } = require('../src/core/colony.js');
const { CrewLife, crewActions } = require('../src/core/crew-life.js');
const { ColonyResearch } = require('../src/core/colony-research.js');
const { ColonyExpansion } = require('../src/core/colony-expansion.js');
const { Casebook, caseActions } = require('../src/core/casebook.js');
const { Ecosystem } = require('../src/core/ecosystem.js');
const { LayoutStore } = require('../src/core/layout.js');
const { CityStore } = require('../src/core/city-store.js');
const { HomeStore } = require('../src/core/home-store.js');
const { scoutApi } = require('../src/desktop/scout-api.js');
const { stationApi } = require('../src/desktop/station-api.js');
const { sealApi } = require('../src/desktop/seal-api.js');

// What a screen reader says for a control: aria-label, else the words of its label, else its own.
function spoken(el) {
  if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
  if (['BUTTON', 'SUMMARY', 'A'].includes(el.tagName)) return el.textContent;
  const id = el.getAttribute('id');
  const label = el.closest('label') ?? (id ? el.ownerDocument.querySelector('label[for="' + id + '"]') : null);
  if (!label) return el.getAttribute('placeholder') ?? el.getAttribute('title') ?? '';
  const copy = label.cloneNode(true);
  for (const inner of copy.querySelectorAll('input, select, textarea')) inner.remove();
  return copy.textContent;
}
function shared(root) {
  const seen = new Map();
  for (const el of root.querySelectorAll('button, summary, input, select, textarea, a[href], [role="button"]')) {
    if (el.hasAttribute('disabled') || el.getAttribute('type') === 'hidden' || el.closest('[hidden]')) continue;
    const name = heard(spoken(el));
    seen.set(name, (seen.get(name) ?? 0) + 1);
  }
  return [...seen].filter(([, n]) => n > 1).map(([name, n]) => (name || '(no name)') + ' x' + n);
}

const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };

const enrol = (harness, status, name = 'Pi', at = Date.now()) => {
  const id = randomUUID();
  harness.run("INSERT INTO workers(id,name,status,platform,capabilities,enrolled_at,revoked_at) VALUES(?,?,?,?,?,?,?)",
    id, name, status, '{}', JSON.stringify({ needs: [], models: [] }), at, status === 'revoked' ? at : null);
  return id;
};

// A world with several of everything, and the actions main.js would give the window over it.
async function world(t) {
  const root = tempDir('liminal-every-panel-');
  const mall = new Mall(path.join(root, 'mall'));
  const hub = new HarnessHub();
  const harnessRoot = path.join(root, 'world');
  fs.mkdirSync(harnessRoot);
  const api = hub.actions(() => ({ id: 'w', root: harnessRoot, paused: true }));
  const layout = new LayoutStore(mall.root);
  const staff = new StaffDesk(mall.root, {
    project: (id) => mall.summary().projects.find((p) => p.id === id),
    receipt: (n) => mall.receipt(n), receipts: (id) => mall.summary().receipts.filter((r) => r.project === id),
  });
  const eco = new Ecosystem(mall.root, { receiptFor: (n) => mall.receipt(n), projectFor: (id) => mall.project(id) });
  const colony = new Colony(mall.root);
  t.after(() => { hub.closeAll(); colony.close(); eco.close(); staff.close(); layout.close(); mall.close(); });

  const harness = hub.open('w', harnessRoot, { paused: true }).harness;
  const script = { kind: 'scripted', script: [{ say: 'Done.' }] };
  const agents = [];
  for (const name of ['Atlas', 'Bea']) { agents.push(api.harnessAgentCreate({ name, profession: 'Architect', provider: script })); await pause(); }
  const depts = [];
  for (const name of ['Design', 'Build']) depts.push(api.harnessDepartmentCreate({ name }));
  api.harnessAssign(agents[0].id, depts[0].id);
  const projects = [];
  for (const name of ['Launch', 'Harbor']) { projects.push(api.harnessProjectCreate({ name })); await pause(); }
  const projectId = projects[0].id;
  const tasks = [];
  for (let i = 0; i < 4; i++) { tasks.push(api.harnessTaskCreate({ projectId, agentId: agents[i % 2].id, title: 'Same title', goal: 'Do it.', priority: 'normal' })); await pause(); }
  // Two writes waiting, from agents that ask to write a file.
  const writers = [];
  for (const name of ['Cal', 'Dee']) {
    writers.push(api.harnessAgentCreate({ name, profession: 'Engineer', provider: { kind: 'scripted', script: [{ tool: 'write_file', args: { path: name + '.txt', content: 'x' } }, { say: 'ok' }] } }));
    await pause();
    api.harnessTaskCreate({ projectId, agentId: writers.at(-1).id, title: 'Write', goal: 'Write a file.' });
  }
  for (const lead of agents) { harness.hr.hire({ leadId: lead.id, name: 'Sub ' + lead.name, profession: 'Engineer' }, () => script); await pause(); }
  const dismissed = harness.hr.hire({ leadId: agents[0].id, name: 'Gone', profession: 'Engineer' }, () => script);
  api.harnessFire(api.harnessReviewFiring(dismissed.id));

  for (let i = 0; i < 2; i++) {
    api.harnessMemoryCreate({ scope: 'colony', title: 'Quiet hours', body: 'No building after midnight ' + i + '.' });
    api.harnessMemoryIngest({ scope: 'colony', ownerId: null, name: 'Rules ' + i, text: 'Keep the doors shut.' });
    api.harnessLibraryAdd({ scope: 'colony', ownerId: null, name: 'Handbook ' + i, kind: 'reference', text: 'Page ' + i });
    api.harnessAcademyAdd({ scope: 'colony', ownerId: null, kind: 'instruction', title: 'Dates first', body: 'Start with the date.' });
    api.harnessPersonnelReview(agents[0].id, { rating: 'corrected', note: 'Use metric units.' });
    api.harnessCampaignCreate({ projectId, name: 'Spring' });
    api.harnessPlanCreate({ projectId, title: 'Open the hall', objective: 'Open it.' });
    api.harnessCrmAdd({ name: 'Rivera', company: 'Acme' });
    api.harnessLedgerAdd({ kind: 'expense', amount: 500, currency: 'EUR', category: 'Paint' });
    api.harnessLedgerRecurringAdd({ kind: 'expense', amount: 500, currency: 'EUR', category: 'Rent', every: 'month' });
    api.harnessMemoryRetentionSet({ source: i ? 'agent' : 'task', scope: null, days: 30 });
    api.harnessWorkflowFromTemplate({ templateId: 'release-train', projectId, agentId: agents[0].id, name: 'Ship it ' + i });
    await pause();
  }
  api.harnessLedgerPrice({ provider: 'ollama', model: 'a', inputPerMillion: 1, outputPerMillion: 2, currency: 'EUR' });
  api.harnessLedgerPrice({ provider: 'ollama', model: 'b', inputPerMillion: 1, outputPerMillion: 2, currency: 'EUR' });
  api.harnessOrgFound({ name: 'Tidewater Works' });
  for (const kind of ['kpi', 'objective', 'policy']) for (let i = 0; i < 2; i++) api.harnessOrgRecordAdd({ kind, title: 'On time', data: kind === 'kpi' ? { target: 95, unit: '%' } : {} });
  for (const ownerId of [agents[0].id, agents[1].id]) api.harnessTreasuryLimit({ scope: 'agent', ownerId, period: 'day', tokens: 1000 });
  // Two runs of each workflow, so gates wait and the run list is long.
  const flows = api.harnessWorkflows();
  for (const w of flows) { api.harnessWorkflowSave(w.id, { enabled: true }); }
  for (const w of flows) {
    api.harnessWorkflowSave(w.id, { steps: [{ id: 'ok', kind: 'approval', title: 'Sign off', after: [], prompt: 'Go?', onFailure: 'stop' }, { id: 'ok-2', kind: 'approval', title: 'Sign off', after: [], prompt: 'Go?', onFailure: 'stop' }, { id: 'ok-3', kind: 'approval', title: 'Sign off', after: [], prompt: 'Go?', onFailure: 'stop' }] });
    api.harnessWorkflowRun(w.id, '');
  }
  harness.changed();
  // Each first run is finished and a second started, so a run list holds two.
  for (let gate; (gate = api.harnessState().automation.approvals[0]);) api.harnessWorkflowDecide(gate.runId, gate.step, 'denied');
  harness.changed();
  for (const w of flows) api.harnessWorkflowRun(w.id, '');
  harness.changed();
  // Let the writers reach their write.
  const runner = hub.worlds.get('w').runner;
  hub.resume('w');
  for (let i = 0; i < 200 && api.harnessState().approvals.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
  runner.concurrency = 0; // nothing more is dispatched, so the later tasks stay queued

  // Tasks that wait in the queue, repositories with checks and their runs, workers, plugins,
  // plan steps, campaign pieces, contact history and a memory with earlier versions.
  for (let i = 0; i < 2; i++) api.harnessTaskCreate({ projectId, agentId: agents[i].id, title: 'Same title', goal: 'Later.' });
  api.harnessRepoInit(projectId);
  for (const name of ['test', 'lint']) {
    const check = harness.dev.saveCheck(null, { projectId, name, program: 'node', args: ['--version'], timeoutSeconds: 60, ask: true });
    for (let i = 0; i < 2; i++) {
      const { id } = api.harnessCheckRun(check.id);
      await awaitPassedCheck(api, id);
    }
  }
  assert.equal(api.harnessState().tasks.filter((x) => x.status === 'queued' && x.goal === 'Later.').length, 2, 'two tasks wait in the queue');
  // A check with two runs still going, and two workers of one name, each both enrolled and revoked.
  const slow = harness.dev.saveCheck(null, { projectId, name: 'slow', program: 'node', args: ['-e', 'setTimeout(()=>{},60000)'], timeoutSeconds: 60, ask: true });
  for (let i = 0; i < 2; i++) api.harnessCheckRun(slow.id);
  await api.harnessWorkersListen({ port: 0 });
  harness.workers.enroll(); harness.workers.enroll();
  for (const status of ['active', 'active', 'revoked', 'revoked']) enrol(harness, status);
  for (const plan of api.harnessPlans()) {
    let p = api.harnessPlan(plan.id);
    for (let i = 0; i < 2; i++) p = api.harnessPlanStepAdd(p.id, { title: 'Survey', goal: 'Look.', agentId: agents[0].id }, p.revision);
  }
  for (const c of api.harnessCampaigns().campaigns) for (let i = 0; i < 2; i++) api.harnessPieceAdd(c.id, { kind: 'post', channel: 'web', title: 'News', body: 'Soon.' });
  for (const c of api.harnessCrm().contacts) for (let i = 0; i < 2; i++) api.harnessCrmLog(c.id, { kind: 'note', body: 'Called.' });
  const note = api.harnessMemoryCreate({ scope: 'colony', title: 'Changing', body: 'One.' });
  for (const body of ['Two.', 'Three.']) api.harnessMemoryUpdate(note.id, { title: 'Changing', body });

  // The older sample-storefront tools.
  const shops = [mall.claim('varied'), mall.claim('single')];
  const sample = shops[0].id;
  const receipts = [mall.run(sample, true), mall.run(sample, true)];
  const wf = new Workflows(mall), graphs = new WorkflowGraphs(mall);
  for (let i = 0; i < 2; i++) {
    wf.save({ name: 'Recipe', criterion: 'Check links.' });
    wf.note(sample, 'Note ' + i);
    const v = graphs.save({ definition: DEMO });
    const plan = graphs.preview(sample, v.id);
    graphs.start(sample, { version: v.id, sha: plan.sha, approved: true });
  }
  for (const r of receipts) wf.releaseDraft(sample, { notes: 'Fixed the guide.', receiptId: r.id, approved: true });
  wf.execute(sample, { id: 1, approved: true });
  wf.execute(sample, { id: 2, approved: true });
  for (const label of ['Sam', 'Jo']) staff.create(sample, { label, role: 'Reviewer' });
  const profiles = staff.summary(sample).profiles;
  for (const [i, p] of profiles.entries()) staff.assign(sample, { staff: p.id, title: 'Review change', scope: 'Read only', receipt: receipts[i].id });
  const colonyRead = () => colony.sync(sample, staff.summary(sample));
  for (const name of ['Reds', 'Blues']) colony.createFaction(sample, staff.summary(sample), { name, color: '#88c0a8', motto: '' });
  for (const version of ['sample:1.0.0', 'sample:1.1.0']) {
    const seen = eco.preview(version);
    eco.install(seen.manifest, seen.digest, seen.manifest.permissions);
  }
  // Two studios of one label, on two storefronts, each evaluated, enrolled and promoted.
  const studios = [];
  for (const shop of shops) {
    const studio = eco.createStudio('documentation-release', 'Handoff', shop.id);
    for (let i = 0; i < 2; i++) {
      const run = mall.run(shop.id, true);
      const done = run.status === 'awaiting_review' ? mall.run(shop.id, true, run.id, 'docs/orientation.md') : run;
      eco.linkReceipt(studio.id, done.id);
      if (i === 0) eco.evaluate(studio.id, done.id);
    }
    eco.enroll(studio.id, true);
    const { id } = eco.summary().studios.find((x) => x.id === studio.id).evaluations[0];
    eco.assess(studio.id, id, true);
    eco.promote(studio.id, id, true);
    studios.push(studio);
  }
  // Two more of the same label that share the first one's receipts and are not enrolled.
  const { receipt } = eco.summary().studios.find((x) => x.id === studios[0].id).links[0];
  for (const template of ['content-production', 'asset-handoff']) eco.linkReceipt(eco.createStudio(template, 'Handoff', shops[0].id).id, receipt);
  // A second pack with an earlier version, as the first has.
  for (const version of ['1.0.0', '1.1.0']) {
    const seen = eco.preview({ schema: 1, id: 'other-kit', version, name: eco.summary().packs[0].name, description: 'Notes.', permissions: ['notes:read'], assets: [{ path: 'a.txt', text: 'Note ' + version }] });
    eco.install(seen.manifest, seen.digest, seen.manifest.permissions);
  }
  const life = new CrewLife(colony.db), book = new Casebook(colony.db), research = new ColonyResearch(colony.db), expansion = new ColonyExpansion(colony.db);
  const city = new CityStore(layout);
  for (const id of ['transit', 'memory']) research.change({ id, action: 'run' });
  const scout = scoutApi();
  const crew = crewActions(harness, life);
  const kase = caseActions(harness, book, life);
  const stationWorld = () => { const w = hub.worlds.get('w'); return { id: 'w', root: harnessRoot, harness: w.harness, runner: w.runner }; };
  const station = stationApi({ world: stationWorld, notify() {} });
  const seal = sealApi({ world: stationWorld });
  for (const text of ['Read the notes', 'Read the notes']) { station.actions.stationQuestAdd({ title: text, kind: 'task' }); }

  const security = require('../src/desktop/security-api.js').securityApi({ world: stationWorld, log: require('../src/core/net-log.js').createNetLog({ dir: tempDir('names-log-') }), confirm: async () => false, electron: '1', raise() {}, platform: 'linux' });
  // Two backups of one second and one label, one of them opened, holding two projects of one name.
  const made = Date.UTC(2026, 11, 29, 10, 0, 0), files = ['world-20261229-100000-a.liminal', 'world-20261229-100000-b.liminal'];
  const found = { count: 1, names: ['a.txt'] }, held = (folder) => ({ folder, name: 'Garden', files: 1, bytes: 10, here: 'Garden', added: found, changed: found, gone: found, list: [{ path: 'a.txt', size: 1 }, { path: 'b.txt', size: 1 }] });
  const backups = {
    tmState: () => ({ note: 'n', filesNote: 'f', world: 'One', worldId: 'w', settings: { every: 'off', unsealed: 'open', limitGB: 20, second: 'disk', damaged: false }, history: [{ at: made, line: 'Made.' }], listDamaged: false,
      progress: null, remembered: true, safe: false, outside: null, list: files.map((file) => ({ file, made, label: 'Before', bytes: 10, sealed: true, pinned: false, checked: null })) }),
    tmLook: () => ({ made, world: 'One', counts: { projects: 2, agents: 1, tasks: 1, memories: 1, workflows: 2 }, will: [], projects: [held('one'), held('two')], notes: [], files: 2, bytes: 20 }),
    tmWorkflows: () => ['one', 'two'].map((id) => ({ id, name: 'Morning', project: 'Garden' })),
  };
  const local = {
    ...security.actions, ...backups, ...crew, ...kase, ...scout.actions,
    workflowSummary: (id) => wf.list(id), graphList: (id) => graphs.list(id), staffSummary: (id) => staff.summary(id),
    colonySummary: colonyRead, 'ecosystem.summary': () => eco.summary(),
    layoutState: () => layout.state(), cityState: () => city.state(), cityModels: () => [], cityPrefsGet: () => ({}),
    expansionChange: (input) => expansion.change(layout.state().seed, input),
    researchList: () => research.overview(),
    models: () => [{ name: 'qwen3:8b' }, { name: 'llama3:8b' }],
    crewChatLog: () => [],
    homeState: () => new HomeStore(layout).state(),
    displayGet: () => ({ prefs: require('../src/core/display.js').merge(require('../src/core/display.js').load(mall.root), {}), gpu: { drawing: true, byEnv: false, restart: false } }),
    cinematicGet: () => require('../src/core/cinematic.js').load(mall.root),
    presenceGet: () => new (require('../src/core/presence.js').Presence)(mall.root).view(),
    serverRoom: () => ({ measuredAt: 0, system: { platform: 'linux', arch: 'x64', cpus: 4, uptimeHours: 1, totalMB: 100, freeMB: 50, load: [0, 0, 0] }, app: { processes: [], memoryMB: 1 }, harness: null }),
    healthState: () => ({ history: [], repairs: { 'rebuild-search': 'x', 'clear-cache': 'y' },
      last: { at: 0, overall: 'bad', checks: [{ id: 'a', label: 'Databases', state: 'bad', line: 'x', repair: 'rebuild-search' }, { id: 'b', label: 'Caches', state: 'attention', line: 'y', repair: 'clear-cache' }] } }),
    ...station.actions, ...seal.actions, sealedList: () => [], caseBook: kase.caseBook,
  };
  return { api, local, mall, sample, hub, harness, projectId, agents };
}

const PANELS = {
  command: 'command-panel', automation: 'automation-panel', office: 'office-panel', workflows: 'workflow-panel', graphs: 'graph-panel', lab: 'lab-panel',
  approvals: 'approvals-panel', hq: 'hq-panel', planning: 'planning-panel', crm: 'crm-panel', campaigns: 'campaigns-panel', ledger: 'ledger-panel', treasury: 'treasury-panel',
  memory: 'memory-panel', library: 'library-panel', academy: 'academy-panel', research: 'research-panel', models: 'models-panel', hr: 'hr-panel', staff: 'staff-panel',
  crew: 'crew-panel', chat: 'chat-panel', station: 'station-panel', server: 'server-panel', market: 'market-panel', relay: 'relay-panel', scout: 'scout-panel',
  settings: 'settings-panel', maintenance: 'maintenance-panel', home: 'home/panel', city: 'city/panel', layout: 'layout-panel', ecosystem: 'ecosystem-panel',
  colony: 'colony-panel', case: 'case-panel', expansion: 'expansion-panel', desktop: 'desktop-panel', security: 'security-panel', timemachine: 'time-machine-panel',
};

async function screen(t, w) {
  keepGlobals(t, 'document', 'window');
  const { document, window } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.document = document; globalThis.window = window;
  // A browser's select with nothing marked shows its first option; linkedom's reads as nothing.
  const Select = document.createElement('select').constructor, own = Object.getOwnPropertyDescriptor(Select.prototype, 'value');
  Object.defineProperty(Select.prototype, 'value', { configurable: true, set: own.set, get() { return own.get.call(this) ?? this.querySelector('option')?.getAttribute('value') ?? ''; } });
  t.after(() => Object.defineProperty(Select.prototype, 'value', own));
  const node = (tag, value, attrs = {}) => {
    const el = document.createElement(tag);
    if (value != null) el.textContent = value;
    for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : String(v));
    return el;
  };
  const group = (...els) => { const d = node('div'); d.append(...els.filter(Boolean)); return d; };
  const calls = async (name, ...args) => {
    const fn = w.local[name] ?? w.api[name];
    assert.ok(fn, 'no reading for ' + name);
    return fn(...args);
  };
  const said = [];
  // The app's act runs what it is given at once. A panel that calls it while drawing does the work of a
  // button nobody pressed, again on every redraw, and leaves that button dead.
  let pressing = false, drawn = '';
  const early = new Set();
  const { weatherDesk } = await import('../src/ui/weather.mjs');
  const ctx = {
    call: calls, act: async (fn) => { if (pressing) await fn(); else early.add(drawn); }, say: (s) => said.push(s), open() {}, go() {}, paused: false,
    node, row: group, box: group, text: (s, muted) => node('p', s, { class: muted ? 'muted' : null }),
    button: (label, fn, primary = false, disabled = false) => { const b = node('button', label, { type: 'button', disabled }); b.addEventListener('click', () => fn()); return b; },
    projectId: w.sample, receipts: w.local.workflowSummary && w.mall.summary().receipts, crew: [{ id: 'm1', label: 'Sam', role: 'Reviewer' }, { id: 'm2', label: 'Jo', role: 'Reviewer' }],
    expansion: { side: 'N', station: 'archive' }, enterHome() {}, hasPanel: () => true, openApp() {}, finder() {}, goRoom() {},
    weather: weatherDesk(document, async () => ({ status: 'off', point: null, sample: null })), retro: null,
    previewCourt: () => true, resumeOrientation: async () => {}, endShift() {}, replayDeparture() {}, city: { active: () => false, open: async () => {}, close() {}, refresh: async () => {} },
  };
  const draw = async (id, label = id) => {
    drawn = label;
    const module = await import('../src/ui/' + PANELS[id] + '.mjs');
    const name = { workflows: 'workflowPanel', graphs: 'graphPanel', timemachine: 'timeMachinePanel' }[id] ?? id + 'Panel';
    assert.ok(module[name], id + ' has no ' + name);
    const holder = node('div');
    document.body.replaceChildren(holder);
    try { holder.append(await module[name](ctx)); } catch (error) { error.message = id + ': ' + error.message; throw error; }
    await settle();
    for (const p of shared(holder)) problems.push(label + ': ' + p);
    return holder;
  };
  const problems = [];
  // Presses the first enabled control of each selector, so what only shows once opened is drawn too.
  const press = async (holder, pattern) => {
    const b = [...holder.querySelectorAll('button')].find((x) => !x.hasAttribute('disabled') && pattern.test(x.getAttribute('aria-label') ?? x.textContent));
    assert.ok(b, 'no button ' + pattern);
    pressing = true;
    b.dispatchEvent(new window.Event('click'));
    await settle(); await pause();
    pressing = false;
  };
  return { document, window, node, ctx, calls, draw, press, problems, early };
}
const heardNames = (holder, pattern) => [...holder.querySelectorAll('button, summary, input, select, textarea')].map(spoken).filter((n) => pattern.test(n));

test('no two enabled controls on a panel are heard the same', async (t) => {
  const w = await world(t);
  const { document, window, node, ctx, calls, draw, press, problems, early } = await screen(t, w);
  for (const id of Object.keys(PANELS)) await draw(id);
  // The world list, and the programs of the room's PC: the chat with a write waiting, among them.
  const { mountWorlds } = await import('../src/ui/worlds-panel.mjs');
  const worlds = node('div');
  await mountWorlds(worlds, { list: async () => ({ activeId: 'a', worlds: [{ id: 'a', label: 'One', legacy: true }, { id: 'b', label: 'Two' }, { id: 'c', label: 'Three', archived: true }] }), archive() {}, restore() {} }).refresh();
  for (const p of shared(worlds)) problems.push('worlds: ' + p);
  // Records opened.
  for (const [id, opens] of [['command', [/^Select/, /^View/]], ['automation', [/^Open /, /^Details/, /^Sign off/]], ['lab', [/^Output/]], ['memory', [/^View/]], ['crm', [/^Open/]],
    ['campaigns', [/^Open/]], ['planning', [/^Open/]], ['library', [/^Read/]], ['market', [/^Review/]]]) {
    let holder = await draw(id);
    for (const pattern of opens) { await press(holder, pattern); holder = await draw(id, id + ' after ' + pattern); }
  }
  // The room's PC: every program open at once. The chat has two messages of the same words whose
  // writes wait, and two notes share a title.
  const { createPc } = await import('../src/ui/home/pc.mjs');
  const waiting = w.api.harnessState().approvals.slice(0, 2);
  assert.equal(waiting.length, 2);
  const writer = waiting[0].agentId;
  const room = node('div');
  document.body.replaceChildren(room);
  const note = { title: 'Lamps', text: 'x' };
  const state = { desk: { name: 'NIGHTDESK', paper: 'skyline', accent: 'amber', scan: true, picture: null, icons: {} }, pictures: [], notes: [{ id: 'n1', ...note }, { id: 'n2', ...note }, { id: 'n3', title: 'Notes', text: 'x' }] };
  const pc = createPc({
    doc: document, root: room, state: () => state, changed() {}, hang() {}, say() {}, open() {}, hasPanel: () => true, still: () => true, closed() {},
    data: () => ({ worldLabel: 'every panel', projectId: w.sample, crew: ctx.crew, paused: false }),
    call: async (name, ...args) => name === 'homeTalks' ? waiting.map((a) => ({ taskId: a.taskId, message: 'Write it.', sentAt: '2001-01-01T10:00:00Z' })) : calls(name, ...args),
  });
  t.after(() => pc.hide?.());
  pc.show('chat', writer);
  room.querySelector('.pc-boot')?.dispatchEvent(new window.Event('keydown'));
  for (let i = 0; i < 200 && !room.querySelector('.pc-log pre'); i++) await pause();
  assert.equal(room.querySelectorAll('.pc-log pre').length, 2, 'both writes are on screen');
  for (const id of ['notes', 'pad', 'hypernet', 'floor', 'control', 'station']) room.querySelector('[data-start="' + id + '"]').dispatchEvent(new window.Event('click'));
  await settle();
  for (const win of room.querySelectorAll('[data-app]')) for (const p of shared(win)) problems.push('room ' + win.getAttribute('data-app') + ': ' + p);
  assert.ok(room.querySelectorAll('.pc-icons button').length > 2, 'the desktop icons are drawn');
  assert.equal([...room.querySelectorAll('.pc-icons button')].filter((b) => spoken(b) === 'Notes').length, 1, 'a note called like a program leaves the program its name');
  for (const p of shared(room.querySelector('.pc-icons'))) problems.push('room desktop: ' + p);

  // A backup opened and looked into, with its workflows listed.
  let opened = await draw('timemachine', 'time machine');
  for (const pattern of [/^Open Tue Dec 29/, /^Look inside$/, /^Show its workflows$/]) { await press(opened, pattern); opened = await draw('timemachine', 'time machine after ' + pattern); }

  // The Plugin Store again with everything in its catalog installed.
  for (const c of w.api.harnessPlugins().catalog) w.api.harnessPluginInstall(c.catalogId, c.digest);
  await draw('market', 'market installed');
  const tally = require('../src/harness/plugins.js').readPackage(path.join(import.meta.dirname, '..', 'src', 'plugins', 'text-tally'));
  for (const [id, version] of [['text-tally', '1.1.0'], ['text-count', '1.0.0'], ['text-count', '1.1.0']]) {
    const manifest = { ...JSON.parse(tally.get('liminal-plugin.json')), id, version };
    const files = new Map(tally).set('liminal-plugin.json', Buffer.from(JSON.stringify(manifest)));
    w.harness.plugins.install(files, { digest: w.harness.plugins.preview(files).digest, source: 'folder' });
  }
  await draw('market', 'market twice');
  assert.deepEqual([...early], [], 'these pages ran an action while they were being drawn');
  assert.deepEqual([...new Set(problems)], []);
});

// The name a control had still belongs to the same record, or to none, after another record is gone.
test('an approval gate keeps its name when the one beside it is approved', async (t) => {
  const w = await world(t);
  const { draw, press } = await screen(t, w);
  const gates = (holder) => [...holder.querySelectorAll('[data-gate] button')].filter((b) => b.textContent === 'Approve').map((b) => [b.closest('[data-gate]').getAttribute('data-gate'), spoken(b)]);
  const holder = await draw('automation');
  const before = new Map(gates(holder)), [first] = before.keys();
  assert.match(before.get(first), /^Approve: Ship it \d · Sign off \(step ok(-\d)?\)$/);
  await press(holder, new RegExp('^' + before.get(first).replace(/[()]/g, '\\$&') + '$'));
  const after = new Map(gates(await draw('automation')));
  assert.equal(after.size, before.size - 1);
  for (const [gate, name] of after) assert.equal(name, before.get(gate), gate);
});

test('a check run keeps its name as newer runs push the oldest off the list', async (t) => {
  const w = await world(t);
  const { draw } = await screen(t, w);
  const check = w.harness.dev.saveCheck(null, { projectId: w.projectId, name: 'many', program: 'node', args: ['--version'], timeoutSeconds: 60, ask: true });
  const finish = () => w.harness.dev.startCheck(check.id).done;
  const names = async () => {
    const holder = await draw('lab'), listed = w.api.harnessLab(w.projectId).runs;
    assert.equal(listed.length, 15);
    const rows = [...holder.querySelectorAll('.lab-run-list li')];
    return new Map(listed.map((r, i) => [r.id, spoken(rows[i].querySelector('button'))]));
  };
  for (let i = 0; i < 18; i++) await finish();
  const before = await names();
  await finish();
  const after = await names();
  const kept = [...after.keys()].filter((id) => before.has(id));
  assert.equal(kept.length, 14);
  for (const id of kept) assert.equal(after.get(id), before.get(id));
});

test('each worker\'s controls are named after it, and keep the name when another is removed', async (t) => {
  const w = await world(t);
  const { draw, press } = await screen(t, w);
  const names = (holder) => new Map([...holder.querySelectorAll('[data-worker] button')].map((b) => [b.closest('[data-worker]').getAttribute('data-worker'), spoken(b)]));
  const holder = await draw('relay');
  const before = names(holder);
  assert.equal(before.size, 4);
  assert.equal(new Set(before.values()).size, 4);
  for (const [id, name] of before) assert.ok(name.endsWith('Pi (' + id.slice(0, 6) + ')'), name);
  await press(holder, /^Remove from the list/);
  const after = names(await draw('relay'));
  assert.equal(after.size, 3);
  for (const [id, name] of after) assert.equal(name, before.get(id));
  await press(await draw('relay'), /^Revoke…/);
  assert.match(heardNames(await draw('relay'), /^Revoke /)[0], /^Revoke Pi \([0-9a-f]{6}\)$/);
});

test('in the Ledger an identical entry or item never takes the name of the first', async (t) => {
  const w = await world(t), { draw, press } = await screen(t, w), { api } = w;
  const item = (memo) => api.harnessLedgerRecurringAdd({ kind: 'expense', amount: 900, currency: 'EUR', category: 'Rent', memo, every: 'month', nextDay: Date.UTC(2026, 10, 1) });
  const flats = [item('Flat A'), item('Flat B')], today = Math.floor(Date.now() / 864e5) * 864e5;
  const paint = api.harnessLedgerAdd({ kind: 'expense', amount: 500, currency: 'EUR', category: 'Paint', memo: 'one', day: today });
  const twin = api.harnessLedgerAdd({ kind: 'expense', amount: 500, currency: 'EUR', category: 'Paint', memo: 'two', day: today });
  const names = async (pattern) => heardNames(await draw('ledger'), pattern);
  const ends = await names(/^End /);
  for (const f of flats) assert.equal(ends.filter((n) => n.endsWith('(' + f.id.slice(0, 6) + ')')).length, 1);
  for (const e of [paint, twin]) assert.ok((await names(/^Remove .*Paint/)).some((n) => n.includes(e.id.slice(0, 6))));
  await press(await draw('ledger'), new RegExp('^Record .*' + flats[0].id.slice(0, 6)));
  assert.deepEqual((await names(/^End /)).sort(), ends.sort(), 'recording one rent left both their names');
});

test('a new quest is never heard as one that was taken down', async (t) => {
  const w = await world(t), { stationQuestAdd: add, stationQuestRemove: remove, stationState: state } = w.local;
  add({ title: 'Read the notes', kind: 'task' });
  const last = Math.max(...state().quests.map((q) => q.id));
  remove(last, 'Read the notes');
  add({ title: 'Read the notes', kind: 'task' });
  assert.ok(Math.max(...state().quests.map((q) => q.id)) > last);
});

test('two machines of one name are told apart where they are switched off', async (t) => {
  const w = await world(t), { draw } = await screen(t, w);
  const revoke = heardNames(await draw('security'), /^Revoke /);
  assert.equal(new Set(revoke).size, 2);
  for (const n of revoke) assert.match(n, /^Revoke Pi \([0-9a-f]{6}\)$/);
});

test('taking down a quest never gives its name to another of the same title', async (t) => {
  const w = await world(t);
  const { draw, press } = await screen(t, w);
  const holder = await draw('station');
  const [first, second] = heardNames(holder, /^Take down /).length ? heardNames(holder, /^Take down /) : [...holder.querySelectorAll('button')].map((b) => b.textContent).filter((n) => /^Take down /.test(n));
  assert.notEqual(first, second);
  await press(holder, new RegExp('^' + first.replace(/[()]/g, '\\$&') + '$'));
  const left = heardNames(await draw('station'), /^Take down /);
  assert.equal(left.length, 1);
  assert.notEqual(left[0], first);
});

test('an alert is named by what it says, not by its place in the list', async (t) => {
  const { securityPanel } = await import('../src/ui/security-panel.mjs');
  keepGlobals(t, 'document');
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.document = document;
  const node = (tag, value, attrs = {}) => { const el = document.createElement(tag); if (value != null) el.textContent = value; for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
  const group = (...els) => { const d = node('div'); d.append(...els.filter(Boolean)); return d; };
  const alert = (id, line) => ({ id, line, level: 'note', at: 0, open: { panel: 'relay' } });
  const draw = async (alerts) => heardNames(await securityPanel({ node, row: group, box: group, text: (s) => node('p', s), act() {}, say() {}, open() {},
    button: (label) => node('button', label), call: async () => ({ alerts, reach: [], projects: [], connections: null, sandbox: { available: false, why: 'x' }, electron: '1' }) }), /alert/);
  const two = [alert('a', 'A worker joined.'), alert('b', 'A key was found.')];
  assert.deepEqual(await draw(two), ['Dismiss alert: A worker joined.', 'Open the page for alert: A worker joined.', 'Dismiss alert: A key was found.', 'Open the page for alert: A key was found.']);
  assert.deepEqual(await draw(two.slice(1)), ['Dismiss alert: A key was found.', 'Open the page for alert: A key was found.']);
});
